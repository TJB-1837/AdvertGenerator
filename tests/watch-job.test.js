import test from 'node:test'
import assert from 'node:assert/strict'
import { runWatchCycle, notifyPending } from '../watch/job.js'
import { EbayApiError, EbayRateLimitError } from '../watch/ebay.js'
import { readWatchConfig } from '../watch/config.js'

const config = readWatchConfig({ EBAY_DAILY_CALL_BUDGET: '100' })
const silent = { info() {}, warn() {}, error() {} }
const clock = () => new Date('2026-12-06T10:00:00Z')

const makeSearch = (id, overrides = {}) => ({
  id,
  user_id: `user-${id}`,
  name: `Search ${id}`,
  keywords: `keywords ${id}`,
  excluded_words: [],
  check_interval_minutes: 3,
  watch_since: '2026-12-06T09:00:00Z',
  baseline_at: '2026-12-06T09:01:00Z',
  last_checked_at: '2026-12-06T09:57:00Z',
  consecutive_failures: 0,
  fingerprint: id,
  delivery: { country: 'US', postal_code: '19720', is_forwarder: true },
  ...overrides,
})

const summary = (id) => ({ itemId: id, title: `Listing ${id}`, price: { value: '10', currency: 'USD' }, itemWebUrl: `https://www.ebay.com/itm/${id}`, itemCreationDate: '2026-12-06T09:59:00Z', buyingOptions: ['FIXED_PRICE'] })

// In-memory repository with the same contract as watch/repository.js.
function fakeRepo({ searches = [], state = {}, usage = 0, planned = 10, failInsertFor = [] } = {}) {
  const items = []
  const repo = {
    items,
    completed: [],
    failed: [],
    released: [],
    blockedUntil: null,
    finished: { handled: [], failed: [] },
    calls: usage,
    getApiState: async () => ({ blocked_until: null, load_factor: 1, ...state }),
    getUsageToday: async () => repo.calls,
    plannedDailyCalls: async () => planned,
    saveLoadFactor: async (value) => (repo.loadFactor = value),
    claimDueSearches: async () => searches,
    recordCalls: async (count) => (repo.calls += count),
    insertItems: async (search, status, rows) => {
      if (failInsertFor.includes(search.id)) throw new Error('database unavailable')
      const inserted = []
      for (const row of rows) {
        if (items.some((item) => item.search_id === search.id && item.ebay_item_id === row.ebay_item_id)) continue
        const item = { ...row, id: `${search.id}:${row.ebay_item_id}`, search_id: search.id, user_id: search.user_id, status, notified_at: status === 'baseline' ? 'now' : null, first_seen_at: clock().toISOString(), search: { id: search.id, name: search.name, notify: search.notify ?? true } }
        items.push(item)
        inserted.push(item)
      }
      return inserted
    },
    completeSearch: async (search, result) => repo.completed.push({ id: search.id, ...result }),
    failSearch: async (search, result) => repo.failed.push({ id: search.id, ...result }),
    releaseSearches: async (ids, at) => repo.released.push({ ids, at }),
    setBlockedUntil: async (date) => (repo.blockedUntil = date),
    pendingNotifications: async () => items.filter((item) => item.status === 'new' && !item.notified_at),
    getRecipients: async (userIds) => new Map(userIds.map((userId) => [userId, { userId, settings: { telegram_enabled: true, telegram_chat_id: '1' }, pushSubscriptions: [] }])),
    finishNotifications: async (handled, failed) => {
      repo.finished.handled.push(...handled)
      repo.finished.failed.push(...failed)
      for (const item of items) if (handled.includes(item.id)) item.notified_at = 'now'
    },
  }
  return repo
}

function fakeEbay(script) {
  const queries = []
  return {
    queries,
    searchNewest: async (search, delivery, { onApiCall, maxPages, newerThan }) => {
      queries.push({ id: search.id, delivery, maxPages, newerThan })
      await onApiCall()
      const answer = script[search.id]
      if (answer instanceof Error) throw answer
      return { items: answer ?? [], pages: 1 }
    },
  }
}

function fakeNotifier({ ok = true } = {}) {
  const sent = []
  return { id: 'telegram', sent, isEnabled: (recipient) => Boolean(recipient.settings?.telegram_enabled), send: async (recipient, message) => (sent.push({ recipient, message }), ok ? { ok: true } : { ok: false, error: 'down' }) }
}

test('one failing search never blocks the others', async () => {
  const repo = fakeRepo({ searches: [makeSearch('a'), makeSearch('b'), makeSearch('c')] })
  const ebay = fakeEbay({ a: [summary('1')], b: new EbayApiError('eBay search failed (500)', { status: 500 }), c: [summary('2')] })
  const result = await runWatchCycle({ repo, ebay, config, now: clock, log: silent })

  assert.equal(result.checked, 2)
  assert.equal(result.failed, 1)
  assert.deepEqual(repo.completed.map((entry) => entry.id).sort(), ['a', 'c'])
  assert.equal(repo.failed[0].id, 'b')
  assert.equal(repo.failed[0].failures, 1)
  assert.equal(repo.failed[0].nextCheckAt.toISOString(), '2026-12-06T10:06:00.000Z', 'first failure waits twice the interval')
  assert.match(repo.failed[0].error, /500/)
})

test('a database error on one search is recorded as that search failure only', async () => {
  const repo = fakeRepo({ searches: [makeSearch('a'), makeSearch('b')], failInsertFor: ['a'] })
  const result = await runWatchCycle({ repo, ebay: fakeEbay({ a: [summary('1')], b: [summary('2')] }), config, now: clock, log: silent })
  assert.equal(result.failed, 1)
  assert.equal(result.checked, 1)
  assert.match(repo.failed[0].error, /database unavailable/)
})

test('first check is silent, later checks notify only listings never seen', async () => {
  const fresh = makeSearch('a', { baseline_at: null })
  const repo = fakeRepo({ searches: [fresh] })
  const notifier = fakeNotifier()
  const first = await runWatchCycle({ repo, ebay: fakeEbay({ a: [summary('1'), summary('2')] }), notifiers: [notifier], config, now: clock, log: silent })
  assert.equal(first.newListings, 0)
  assert.ok(repo.completed[0].baselineAt, 'the baseline is recorded')
  assert.equal(notifier.sent.length, 0)

  const later = makeSearch('a', { baseline_at: '2026-12-06T10:00:00Z' })
  const repo2 = Object.assign(fakeRepo({ searches: [later] }), {})
  repo2.items.push(...repo.items)
  const second = await runWatchCycle({ repo: repo2, ebay: fakeEbay({ a: [summary('3'), summary('2'), summary('1')] }), notifiers: [notifier], config, now: clock, log: silent })
  assert.equal(second.newListings, 1)
  assert.equal(notifier.sent.length, 1)
  assert.deepEqual(notifier.sent[0].message.listings.map((listing) => listing.ebay_item_id), ['3'])
  assert.deepEqual(repo2.finished.handled, ['a:3'])
})

test('identical searches from two sellers cost one eBay call and both get their listings', async () => {
  const repo = fakeRepo({ searches: [makeSearch('a', { fingerprint: 'same' }), makeSearch('b', { fingerprint: 'same', excluded_words: ['listing 2'] })] })
  const ebay = fakeEbay({ a: [summary('1'), summary('2')] })
  const result = await runWatchCycle({ repo, ebay, config, now: clock, log: silent })
  assert.equal(ebay.queries.length, 1)
  assert.equal(result.apiCalls, 1)
  assert.deepEqual(repo.items.filter((item) => item.search_id === 'a').map((item) => item.ebay_item_id), ['1', '2'])
  assert.deepEqual(repo.items.filter((item) => item.search_id === 'b').map((item) => item.ebay_item_id), ['1'], 'each search keeps its own excluded words')
  assert.deepEqual(ebay.queries[0].delivery, { country: 'US', postal_code: '19720', is_forwarder: true })
})

test('a 429 pauses every call and puts unprocessed searches back after the pause', async () => {
  const repo = fakeRepo({ searches: [makeSearch('a'), makeSearch('b'), makeSearch('c')] })
  const ebay = fakeEbay({ a: new EbayRateLimitError(600), b: [summary('1')], c: [summary('2')] })
  const result = await runWatchCycle({ repo, ebay, config: { ...config, job: { ...config.job, concurrency: 1 } }, now: clock, log: silent })
  assert.equal(repo.blockedUntil.toISOString(), '2026-12-06T10:10:00.000Z')
  assert.equal(result.failed, 0, 'a rate limit is not the search fault')
  assert.deepEqual(repo.released, [{ ids: ['a', 'b', 'c'], at: new Date('2026-12-06T10:10:00Z') }])
  assert.equal(ebay.queries.length, 1)
})

test('while paused or over budget, eBay is not called but notifications still go out', async () => {
  const blocked = fakeRepo({ searches: [makeSearch('a')], state: { blocked_until: '2026-12-06T10:05:00Z' } })
  blocked.items.push({ id: 'x', search_id: 'a', user_id: 'user-a', status: 'new', notified_at: null, title: 'Listing', search: { name: 'Halo', notify: true } })
  const notifier = fakeNotifier()
  const ebay = fakeEbay({})
  const result = await runWatchCycle({ repo: blocked, ebay, notifiers: [notifier], config, now: clock, log: silent })
  assert.match(result.skipped, /rate limited/)
  assert.equal(ebay.queries.length, 0)
  assert.equal(notifier.sent.length, 1)

  const spent = fakeRepo({ searches: [makeSearch('a')], usage: 100 })
  assert.match((await runWatchCycle({ repo: spent, ebay, config, now: clock, log: silent })).skipped, /budget/)
  assert.equal(ebay.queries.length, 0)
})

test('the daily budget stops mid-run and releases the remaining searches', async () => {
  const repo = fakeRepo({ searches: [makeSearch('a'), makeSearch('b')], usage: 99 })
  const result = await runWatchCycle({ repo, ebay: fakeEbay({ a: [], b: [] }), config: { ...config, job: { ...config.job, concurrency: 1 } }, now: clock, log: silent })
  assert.equal(result.checked, 1)
  assert.match(result.skipped, /budget/)
  assert.deepEqual(repo.released[0].ids, ['b'])
})

test('too many planned calls stretch intervals with a load factor', async () => {
  const repo = fakeRepo({ searches: [makeSearch('a')], planned: 300 })
  await runWatchCycle({ repo, ebay: fakeEbay({ a: [] }), config, now: clock, log: silent })
  assert.equal(repo.loadFactor, 3)
  assert.equal(repo.completed[0].nextCheckAt.toISOString(), '2026-12-06T10:09:00.000Z')
})

test('notifications: muted searches are skipped, failures retried, bursts summarised', async () => {
  const pending = [
    ...Array.from({ length: 7 }, (_, index) => ({ id: `n${index}`, search_id: 's1', user_id: 'u1', listed_at: `2026-12-06T09:5${index}:00Z`, search: { name: 'Halo', notify: true } })),
    { id: 'm1', search_id: 's2', user_id: 'u1', search: { name: 'Muted', notify: false } },
    { id: 'o1', search_id: 's3', user_id: 'u2', search: { name: 'Off', notify: true } },
  ]
  const repo = fakeRepo()
  repo.pendingNotifications = async () => pending
  repo.getRecipients = async () =>
    new Map([
      ['u1', { userId: 'u1', settings: { telegram_enabled: true, telegram_chat_id: '1' }, pushSubscriptions: [] }],
      ['u2', { userId: 'u2', settings: { telegram_enabled: false }, pushSubscriptions: [] }],
    ])
  const notifier = fakeNotifier()
  await notifyPending({ repo, notifiers: [notifier], config, now: clock, log: silent })
  assert.equal(notifier.sent.length, 1)
  assert.equal(notifier.sent[0].message.listings.length, 5)
  assert.equal(notifier.sent[0].message.overflowCount, 2)
  assert.deepEqual(repo.finished.handled.sort(), ['m1', 'n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'o1'])

  const failing = fakeNotifier({ ok: false })
  const repo2 = fakeRepo()
  repo2.pendingNotifications = async () => pending.slice(0, 1)
  await notifyPending({ repo: repo2, notifiers: [failing], config, now: clock, log: silent })
  assert.deepEqual(repo2.finished.failed, ['n0'], 'failed deliveries are retried on the next run')
})

test('a broken notifier does not break the run', async () => {
  const repo = fakeRepo()
  repo.items.push({ id: 'x', search_id: 'a', user_id: 'u', status: 'new', notified_at: null, search: { name: 'Halo', notify: true } })
  const throwing = { id: 'push', isEnabled: () => true, send: async () => { throw new Error('boom') } }
  const working = fakeNotifier()
  await runWatchCycle({ repo, ebay: fakeEbay({}), notifiers: [throwing, working], config, now: clock, log: silent })
  assert.equal(working.sent.length, 1)
  assert.deepEqual(repo.finished.handled, ['x'], 'one working channel is enough')
})
