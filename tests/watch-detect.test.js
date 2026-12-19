import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeLoadFactor,
  failureDelayMinutes,
  groupByFingerprint,
  nextCheckAfterFailure,
  nextCheckAfterSuccess,
  pagingPlan,
  planNotificationBatch,
  selectListings,
  statusForRun,
  toListing,
} from '../watch/detect.js'
import { findExcludedWord, parseExcludedWords, titleHasAllKeywords } from '../src/lib/watch.js'

const summary = (id, overrides = {}) => ({
  itemId: `v1|${id}|0`,
  title: `Halo Mega Bloks set ${id}`,
  price: { value: '25.00', currency: 'USD' },
  image: { imageUrl: `https://i.ebayimg.com/images/${id}.jpg` },
  itemWebUrl: `https://www.ebay.com/itm/${id}`,
  itemCreationDate: '2026-12-06T10:00:00.000Z',
  condition: 'Used',
  buyingOptions: ['FIXED_PRICE'],
  shippingOptions: [{ shippingCostType: 'FIXED', shippingCost: { value: '8.50', currency: 'USD' } }],
  ...overrides,
})

const search = { id: 's1', watch_since: '2026-12-06T09:00:00.000Z', excluded_words: ['lot', 'for parts'], baseline_at: '2026-12-06T09:01:00.000Z', check_interval_minutes: 3 }

test('an eBay summary maps to a listing row', () => {
  assert.deepEqual(toListing(summary('1')), {
    ebay_item_id: 'v1|1|0',
    title: 'Halo Mega Bloks set 1',
    price: 25,
    currency: 'USD',
    shipping_cost: 8.5,
    image_url: 'https://i.ebayimg.com/images/1.jpg',
    item_url: 'https://www.ebay.com/itm/1',
    condition: 'Used',
    buying_options: ['FIXED_PRICE'],
    listed_at: '2026-12-06T10:00:00.000Z',
    auction_end_at: null,
  })
})

test('auctions use the current bid and keep their end date', () => {
  const listing = toListing(summary('2', { buyingOptions: ['AUCTION'], price: undefined, currentBidPrice: { value: '12.00', currency: 'USD' }, itemEndDate: '2026-12-07T10:00:00.000Z', shippingOptions: [{ shippingCostType: 'CALCULATED' }] }))
  assert.equal(listing.price, 12)
  assert.equal(listing.shipping_cost, null, 'calculated shipping without an amount stays unknown')
  assert.equal(listing.auction_end_at, '2026-12-07T10:00:00.000Z')
})

test('excluded words match whole words, without case or accents', () => {
  assert.deepEqual(parseExcludedWords(' Lot, lot ;FOR  parts\nRéplica,, '), ['lot', 'for parts', 'réplica'])
  assert.equal(findExcludedWord('HALO MEGA - Big LOT of 20', ['lot']), 'lot')
  assert.equal(findExcludedWord('Halo Mega Bloks spartan pilot', ['lot']), null, '"pilot" contains "lot" but is another word')
  assert.equal(findExcludedWord('Halo Mega (for-parts) sealed', ['for parts']), 'for parts')
  assert.equal(findExcludedWord('Halo Mega replica', ['Réplica']), 'réplica')
  assert.equal(findExcludedWord('Halo Mega', []), null)
})

test('selection drops excluded titles, listings older than the search and duplicates', () => {
  const { rows, excluded, tooOld } = selectListings(
    [
      summary('1'),
      summary('1'),
      summary('2', { title: 'Halo Mega Bloks LOT x10' }),
      summary('3', { itemCreationDate: '2026-12-06T08:59:59.000Z' }),
      summary('4', { itemCreationDate: undefined }),
      summary('5', { itemWebUrl: undefined }),
    ],
    search,
  )
  assert.deepEqual(rows.map((row) => row.ebay_item_id), ['v1|1|0', 'v1|4|0'])
  assert.equal(excluded, 1)
  assert.equal(tooOld, 1)
})

test('every keyword must be in the title, unless the search turns it off', () => {
  // Real results returned by eBay for "Halo Mega": matches found in descriptions.
  const results = [
    summary('1', { title: 'Mega Bloks Halo Lot' }),
    summary('2', { title: 'Sterling 925 6ct Deep Orange Red Garnet Sunflower Pear Oval Cut Mega Star Sz7' }),
    summary('3', { title: 'PriPara PriPri Live Acrylic Ring Mega-nee' }),
    summary('4', { title: 'Mega Bloks Halo 97129 UNSC Pelican Gunship 1161 Pcs Lights & Sounds NEW Sealed' }),
    summary('5', { title: 'COOLANT COOLER THERMOSTAT CALORSTAT BY VERNET TH597380J A FOR JEEP' }),
    summary('6', { title: 'MEGABLOKS HALO-WARS Warthog' }),
  ]
  const strict = selectListings(results, { ...search, keywords: 'Halo Mega', excluded_words: [] })
  assert.deepEqual(strict.rows.map((row) => row.ebay_item_id), ['v1|1|0', 'v1|4|0', 'v1|6|0'])
  assert.equal(strict.offTopic, 3)
  const loose = selectListings(results, { ...search, keywords: 'Halo Mega', excluded_words: [], title_must_match: false })
  assert.equal(loose.rows.length, 6)

  assert.equal(titleHasAllKeywords('Mega Bloks Halo Lot', 'halo  mega'), true)
  assert.equal(titleHasAllKeywords('MegaBloks Halo', 'Mega Bloks'), true, 'spacing differences still match')
  assert.equal(titleHasAllKeywords('Halo Infinite poster', 'Halo Mega'), false)
})

test('the first check of a search is silent', () => {
  assert.equal(statusForRun({ baseline_at: null }), 'baseline')
  assert.equal(statusForRun(search), 'new')
})

test('identical searches share one group; paging starts at their oldest previous check', () => {
  const groups = groupByFingerprint([
    { id: 'a', fingerprint: 'x' },
    { id: 'b', fingerprint: 'y' },
    { id: 'c', fingerprint: 'x' },
  ])
  assert.deepEqual(groups.map((group) => group.map((entry) => entry.id)), [['a', 'c'], ['b']])
  assert.deepEqual(pagingPlan([{ baseline_at: null }], 3), { maxPages: 1, newerThan: null })
  assert.deepEqual(
    pagingPlan([{ baseline_at: 'x', last_checked_at: '2026-12-06T10:05:00Z' }, { baseline_at: 'x', last_checked_at: '2026-12-06T10:02:00Z' }, { baseline_at: null }], 3),
    { maxPages: 3, newerThan: '2026-12-06T10:02:00.000Z' },
  )
})

test('schedule: interval stretched by the load factor, exponential backoff capped at one hour', () => {
  const now = new Date('2026-12-06T10:00:00Z')
  assert.equal(computeLoadFactor(4000, 4500), 1)
  assert.equal(computeLoadFactor(9000, 4500), 2)
  assert.equal(computeLoadFactor(5000, 4500), 1.12)
  assert.equal(nextCheckAfterSuccess(search, { now, loadFactor: 1 }).toISOString(), '2026-12-06T10:03:00.000Z')
  assert.equal(nextCheckAfterSuccess(search, { now, loadFactor: 2 }).toISOString(), '2026-12-06T10:06:00.000Z')
  assert.equal(failureDelayMinutes(3, 1), 6)
  assert.equal(failureDelayMinutes(3, 3), 24)
  assert.equal(failureDelayMinutes(3, 10), 60)
  assert.deepEqual(nextCheckAfterFailure({ ...search, consecutive_failures: 1 }, { now }), { failures: 2, nextCheckAt: new Date('2026-12-06T10:12:00Z') })
})

test('a burst becomes the newest few alerts plus a summary', () => {
  const items = Array.from({ length: 7 }, (_, index) => ({ id: String(index), listed_at: `2026-12-06T10:0${index}:00Z` }))
  const { individual, overflow } = planNotificationBatch(items, 5)
  assert.deepEqual(individual.map((item) => item.id), ['6', '5', '4', '3', '2'])
  assert.deepEqual(overflow.map((item) => item.id), ['1', '0'])
})
