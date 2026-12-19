// Pure detection rules: which eBay results are worth recording, when to check next,
// and how notifications are batched. No I/O here, so every rule is unit tested.
import { effectiveIntervalMinutes, findExcludedWord, titleHasAllKeywords } from '../src/lib/watch.js'

const minute = 60_000
export const maxFailureDelayMinutes = 60

const amount = (value) => {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : null
}

// One eBay item summary -> one watch_items row.
export function toListing(summary) {
  const buyingOptions = Array.isArray(summary.buyingOptions) ? summary.buyingOptions : []
  const auction = buyingOptions.includes('AUCTION')
  // Auctions report the current bid; fixed-price listings their price.
  const price = (auction && summary.currentBidPrice) || summary.price || summary.currentBidPrice || null
  const shipping = (summary.shippingOptions ?? []).find((option) => option?.shippingCost?.value !== undefined)
  return {
    ebay_item_id: String(summary.itemId ?? ''),
    title: String(summary.title ?? '').trim(),
    price: amount(price?.value),
    currency: price?.currency ?? null,
    shipping_cost: amount(shipping?.shippingCost?.value),
    image_url: summary.image?.imageUrl ?? summary.thumbnailImages?.[0]?.imageUrl ?? null,
    item_url: summary.itemWebUrl ?? null,
    condition: summary.condition ?? null,
    buying_options: buyingOptions,
    listed_at: summary.itemCreationDate ?? null,
    auction_end_at: auction ? summary.itemEndDate ?? null : null,
  }
}

/**
 * Keeps the results that belong to this search: valid, with every keyword in the
 * title (unless the search turned that off), not matching an excluded word, and not
 * created before the search started watching (watch_since).
 */
export function selectListings(summaries, search) {
  const since = search.watch_since ? new Date(search.watch_since).getTime() : null
  const seen = new Set()
  const rows = []
  let excluded = 0
  let offTopic = 0
  let tooOld = 0
  for (const summary of summaries) {
    const listing = toListing(summary)
    if (!listing.ebay_item_id || !listing.title || !listing.item_url || seen.has(listing.ebay_item_id)) continue
    seen.add(listing.ebay_item_id)
    if (search.title_must_match !== false && !titleHasAllKeywords(listing.title, search.keywords)) {
      offTopic += 1
      continue
    }
    if (findExcludedWord(listing.title, search.excluded_words)) {
      excluded += 1
      continue
    }
    if (since !== null && listing.listed_at && new Date(listing.listed_at).getTime() < since) {
      tooOld += 1
      continue
    }
    rows.push(listing)
  }
  return { rows, excluded, offTopic, tooOld }
}

// The first check of a search records what already exists without notifying.
export function statusForRun(search) {
  return search.baseline_at ? 'new' : 'baseline'
}

export function computeLoadFactor(plannedDailyCalls, dailyBudget) {
  const planned = Number(plannedDailyCalls) || 0
  if (!dailyBudget || planned <= dailyBudget) return 1
  return Math.ceil((planned / dailyBudget) * 100) / 100
}

export function nextCheckAfterSuccess(search, { now, loadFactor = 1 }) {
  return new Date(now.getTime() + effectiveIntervalMinutes(search.check_interval_minutes, loadFactor) * minute)
}

// Exponential backoff per search: 2x, 4x, 8x the interval... capped at one hour.
export function failureDelayMinutes(intervalMinutes, consecutiveFailures) {
  const failures = Math.max(1, consecutiveFailures)
  return Math.min(maxFailureDelayMinutes, Number(intervalMinutes) * 2 ** failures)
}

export function nextCheckAfterFailure(search, { now, loadFactor = 1 }) {
  const failures = (search.consecutive_failures ?? 0) + 1
  const delay = Math.max(failureDelayMinutes(search.check_interval_minutes, failures), effectiveIntervalMinutes(search.check_interval_minutes, loadFactor))
  return { failures, nextCheckAt: new Date(now.getTime() + delay * minute) }
}

export function groupByFingerprint(searches) {
  const groups = new Map()
  for (const search of searches) {
    const key = search.fingerprint || search.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(search)
  }
  return [...groups.values()]
}

// Extra result pages are only worth reading for searches already past their first
// check, back to the oldest of their previous checks.
export function pagingPlan(group, maxPages) {
  const started = group.filter((search) => search.baseline_at)
  if (!started.length) return { maxPages: 1, newerThan: null }
  const times = started.map((search) => new Date(search.last_checked_at || search.watch_since).getTime())
  return { maxPages, newerThan: new Date(Math.min(...times)).toISOString() }
}

// A burst of listings becomes a few individual alerts plus one summary.
export function planNotificationBatch(listings, maxIndividual = 5) {
  const ordered = [...listings].sort((a, b) => String(b.listed_at ?? b.first_seen_at).localeCompare(String(a.listed_at ?? a.first_seen_at)))
  return { individual: ordered.slice(0, maxIndividual), overflow: ordered.slice(maxIndividual) }
}
