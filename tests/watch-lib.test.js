import test from 'node:test'
import assert from 'node:assert/strict'
import {
  convertToEur,
  describeWatchFilters,
  effectiveIntervalMinutes,
  timeAgo,
  toWatchInventoryDraft,
  toWatchSearchForm,
  validateWatchSearch,
} from '../src/lib/watch.js'

const form = { name: '', keywords: '  Halo   Mega ', excluded_words: 'Lot, for parts', min_price: '10,5', max_price: '150', condition: 'used', buying_option: 'fixed_price', check_interval_minutes: 3 }

test('a valid form becomes the row to save', () => {
  const { error, payload } = validateWatchSearch(form)
  assert.equal(error, '')
  assert.deepEqual(payload, {
    name: 'Halo Mega',
    keywords: 'Halo Mega',
    excluded_words: ['lot', 'for parts'],
    min_price: 10.5,
    max_price: 150,
    condition: 'used',
    buying_option: 'fixed_price',
    check_interval_minutes: 3,
    is_active: true,
    notify: true,
    title_must_match: true,
  })
  assert.equal(toWatchSearchForm({ ...payload, id: 'x' }).excluded_words, 'lot, for parts')
})

test('invalid forms explain what to fix', () => {
  assert.match(validateWatchSearch({ ...form, keywords: 'a' }).error, /keyword/)
  assert.match(validateWatchSearch({ ...form, keywords: 'x'.repeat(101) }).error, /100 characters/)
  assert.match(validateWatchSearch({ ...form, min_price: '200' }).error, /higher than the maximum/)
  assert.match(validateWatchSearch({ ...form, min_price: 'abc' }).error, /positive numbers/)
  assert.match(validateWatchSearch({ ...form, check_interval_minutes: 4 }).error, /how often/)
  assert.match(validateWatchSearch(form, { min_interval_minutes: 10 }).error, /every 10 minutes/)
})

test('filters are summarised for the search list', () => {
  assert.equal(describeWatchFilters({ min_price: 10, max_price: 150, condition: 'used', buying_option: 'auction' }), '$10.00 – $150.00 · Used · Auctions')
  assert.equal(describeWatchFilters({ min_price: null, max_price: 50, condition: 'any', buying_option: 'any' }), 'Up to $50.00')
  assert.equal(describeWatchFilters({ min_price: null, max_price: null, condition: 'any', buying_option: 'any' }), '')
})

test('the effective interval follows the shared budget', () => {
  assert.equal(effectiveIntervalMinutes(3, 1), 3)
  assert.equal(effectiveIntervalMinutes(3, 1.5), 5)
  assert.equal(effectiveIntervalMinutes(5, 0), 5)
})

test('dollar amounts convert to euros', () => {
  assert.equal(convertToEur(100, 'USD', { USD: 0.9234 }), 92.34)
  assert.equal(convertToEur(10, 'EUR', {}), 10)
  assert.equal(convertToEur(10, 'USD', {}), null)
  assert.equal(convertToEur(null, 'USD', { USD: 1 }), null)
})

test('adding a listing to the inventory prefills a converted draft', () => {
  const listing = { title: ' Halo Mega Bloks UNSC Pelican ', price: 100, shipping_cost: 20, currency: 'USD', condition: 'Used', item_url: 'https://www.ebay.com/itm/1' }
  const forwarder = toWatchInventoryDraft(listing, { isForwarder: true, rates: { USD: 0.9 }, today: '2026-12-06' })
  assert.equal(forwarder.name, 'Halo Mega Bloks UNSC Pelican')
  assert.equal(forwarder.base_purchase_price, 90)
  assert.equal(forwarder.seller_to_forwarder_cost, 18)
  assert.equal(forwarder.status, 'in_transit')
  assert.equal(forwarder.purchase_date, '2026-12-06')
  assert.match(forwarder.notes, /https:\/\/www\.ebay\.com\/itm\/1/)
  assert.match(forwarder.notes, /\$100\.00 \+ \$20\.00 shipping \(1 USD = 0\.9000 EUR\)/)

  const direct = toWatchInventoryDraft({ ...listing, shipping_cost: null }, { isForwarder: false, rates: { USD: 0.9 }, today: '2026-12-06' })
  assert.equal(direct.base_purchase_price, 90)
  assert.equal(direct.seller_to_forwarder_cost, 0)
  assert.match(direct.notes, /shipping not provided/)
  const shipped = toWatchInventoryDraft(listing, { isForwarder: false, rates: { USD: 0.9 }, today: '2026-12-06' })
  assert.equal(shipped.base_purchase_price, 108, 'without a forwarder, shipping is part of the purchase price')
})

test('relative times stay short', () => {
  const now = Date.parse('2026-12-06T10:00:00Z')
  assert.equal(timeAgo('2026-12-06T09:59:40Z', now), 'just now')
  assert.equal(timeAgo('2026-12-06T09:55:00Z', now), '5 min ago')
  assert.equal(timeAgo('2026-12-06T07:00:00Z', now), '3 h ago')
  assert.equal(timeAgo('2026-12-04T10:00:00Z', now), '2 days ago')
})
