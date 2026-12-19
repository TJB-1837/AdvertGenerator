// One run of the eBay Watch job (called every minute by Supabase pg_cron):
//   1. detection: claim due searches, query eBay once per group of identical
//      searches, record listings never seen before;
//   2. notification: send what was detected and not notified yet.
// A failing search never stops the others; an eBay rate limit pauses every call.
import { EbayRateLimitError } from './ebay.js'
import {
  computeLoadFactor,
  groupByFingerprint,
  nextCheckAfterFailure,
  nextCheckAfterSuccess,
  pagingPlan,
  planNotificationBatch,
  selectListings,
  statusForRun,
} from './detect.js'
import { safeSend } from './notifiers/index.js'

class BudgetExhaustedError extends Error {}

async function runPool(entries, concurrency, worker) {
  const queue = [...entries]
  const runners = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length) await worker(queue.shift())
  })
  await Promise.all(runners)
}

const shortError = (error) => String(error?.message || error).slice(0, 300)

export async function runWatchCycle({ repo, ebay, notifiers = [], config, now = () => new Date(), log = console }) {
  const startedAt = Date.now()
  const job = config.job
  const budget = config.ebay.dailyBudget
  const summary = { claimed: 0, checked: 0, failed: 0, released: 0, newListings: 0, apiCalls: 0, notified: 0, notifyFailed: 0, skipped: null }
  const timeLeft = () => job.timeBudgetMs - (Date.now() - startedAt)

  /* ---------- 1. Detection ---------- */
  try {
    const state = await repo.getApiState()
    const usage = await repo.getUsageToday(now())
    if (state.blocked_until && new Date(state.blocked_until) > now()) {
      summary.skipped = `rate limited until ${state.blocked_until}`
    } else if (usage >= budget) {
      summary.skipped = `daily eBay budget reached (${usage}/${budget})`
    } else {
      const loadFactor = computeLoadFactor(await repo.plannedDailyCalls(), budget)
      if (loadFactor !== state.load_factor) {
        await repo.saveLoadFactor(loadFactor)
        log.warn(`[watch] load factor ${loadFactor}: searches are checked less often to stay within ${budget} calls/day`)
      }
      const searches = await repo.claimDueSearches(job.claimLimit, job.leaseSeconds)
      summary.claimed = searches.length
      let callsToday = usage
      let stop = null
      const done = new Set()

      const onApiCall = async () => {
        if (callsToday >= budget) throw new BudgetExhaustedError(`daily eBay budget reached (${callsToday}/${budget})`)
        callsToday = Number(await repo.recordCalls(1)) || callsToday + 1
        summary.apiCalls += 1
      }

      const failSearch = async (search, error) => {
        done.add(search.id)
        summary.failed += 1
        const { failures, nextCheckAt } = nextCheckAfterFailure(search, { now: now(), loadFactor })
        log.error(`[watch] search=${search.id} failed (${failures} in a row), next check ${nextCheckAt.toISOString()}: ${shortError(error)}`)
        await repo.failSearch(search, { error: shortError(error), failures, nextCheckAt }).catch((saveError) => {
          log.error(`[watch] search=${search.id} could not save its failure: ${shortError(saveError)}`)
        })
      }

      const processGroup = async (group) => {
        if (stop || timeLeft() <= 0) return
        const lead = group[0]
        const started = Date.now()
        let result
        try {
          result = await ebay.searchNewest(lead, lead.delivery, { ...pagingPlan(group, job.maxPages), onApiCall })
        } catch (error) {
          if (error instanceof EbayRateLimitError || error instanceof BudgetExhaustedError) {
            stop = error
            return
          }
          for (const search of group) await failSearch(search, error)
          return
        }
        for (const search of group) {
          try {
            const status = statusForRun(search)
            const { rows, excluded, offTopic, tooOld } = selectListings(result.items, search)
            const inserted = rows.length ? await repo.insertItems(search, status, rows) : []
            const checkedAt = now()
            await repo.completeSearch(search, {
              baselineAt: search.baseline_at ? null : checkedAt,
              lastCheckedAt: checkedAt,
              nextCheckAt: nextCheckAfterSuccess(search, { now: checkedAt, loadFactor }),
            })
            done.add(search.id)
            summary.checked += 1
            if (status === 'new') summary.newListings += inserted.length
            log.info(
              `[watch] search=${search.id} ${status === 'baseline' ? 'first check (silent)' : 'checked'} results=${result.items.length} pages=${result.pages} kept=${rows.length} off_topic=${offTopic} excluded=${excluded} too_old=${tooOld} ${status === 'baseline' ? 'recorded' : 'new'}=${inserted.length} ms=${Date.now() - started}`,
            )
          } catch (error) {
            await failSearch(search, error)
          }
        }
      }

      await runPool(groupByFingerprint(searches), job.concurrency, processGroup)

      if (stop instanceof EbayRateLimitError) {
        const until = new Date(now().getTime() + stop.retryAfterSeconds * 1000)
        await repo.setBlockedUntil(until)
        summary.skipped = `rate limited until ${until.toISOString()}`
        log.error(`[watch] eBay answered 429: every search paused until ${until.toISOString()}`)
      } else if (stop) {
        summary.skipped = stop.message
        log.warn(`[watch] ${stop.message}: remaining searches wait for tomorrow's quota`)
      }
      // Searches not reached (time budget or pause) go back in the queue right away
      // instead of waiting for their lease to expire.
      const pending = searches.filter((search) => !done.has(search.id)).map((search) => search.id)
      if (pending.length) {
        const at = stop instanceof EbayRateLimitError ? new Date(now().getTime() + stop.retryAfterSeconds * 1000) : now()
        await repo.releaseSearches(pending, at)
        summary.released = pending.length
      }
    }
  } catch (error) {
    // Database outage or similar: log, and still try to deliver pending notifications.
    log.error(`[watch] detection step failed: ${shortError(error)}`)
    summary.skipped = summary.skipped || `detection error: ${shortError(error)}`
  }

  /* ---------- 2. Notification ---------- */
  try {
    await notifyPending({ repo, notifiers, config, now, log, summary })
  } catch (error) {
    log.error(`[watch] notification step failed: ${shortError(error)}`)
  }

  summary.ms = Date.now() - startedAt
  log.info(`[watch] run ${JSON.stringify(summary)}`)
  return summary
}

export async function notifyPending({ repo, notifiers, config, now = () => new Date(), log = console, summary = {} }) {
  const job = config.job
  const pending = await repo.pendingNotifications({
    limit: 200,
    maxAttempts: job.maxNotifyAttempts,
    // Older than a day, an alert is noise: the listing stays visible in the feed.
    since: new Date(now().getTime() - 24 * 3600 * 1000),
  })
  if (!pending.length) return
  const recipients = await repo.getRecipients([...new Set(pending.map((item) => item.user_id))])
  const handled = []
  const failed = []

  const bySearch = new Map()
  for (const item of pending) {
    if (!bySearch.has(item.search_id)) bySearch.set(item.search_id, [])
    bySearch.get(item.search_id).push(item)
  }

  for (const items of bySearch.values()) {
    const ids = items.map((item) => item.id)
    const search = items[0].search
    const recipient = recipients.get(items[0].user_id) ?? { userId: items[0].user_id, settings: null, pushSubscriptions: [] }
    const channels = notifiers.filter((notifier) => notifier.isEnabled(recipient))
    // Muted search or no channel turned on: nothing to send, the feed shows them.
    if (!search?.notify || !channels.length) {
      handled.push(...ids)
      continue
    }
    const { individual, overflow } = planNotificationBatch(items, job.maxNotificationsPerSearch)
    const message = { type: 'listings', searchName: search.name, listings: individual, overflowCount: overflow.length }
    const results = await Promise.all(channels.map((notifier) => safeSend(notifier, recipient, message, log)))
    const delivered = results.some((result) => result.ok)
    ;(delivered ? handled : failed).push(...ids)
    summary.notified = (summary.notified ?? 0) + (delivered ? ids.length : 0)
    summary.notifyFailed = (summary.notifyFailed ?? 0) + (delivered ? 0 : ids.length)
    log.info(
      `[watch] search=${items[0].search_id} user=${recipient.userId} listings=${ids.length} ${channels.map((notifier, index) => `${notifier.id}=${results[index].ok ? 'ok' : 'failed'}`).join(' ')}`,
    )
  }
  await repo.finishNotifications(handled, failed)
}
