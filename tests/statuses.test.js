import test from 'node:test'
import assert from 'node:assert/strict'
import { daysSince, getItemAge, getStatusLabel, isStale, statusOrder } from '../src/lib/statuses.js'

const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)

test('statuses follow an item from purchase to sale, with readable labels', () => {
  assert.deepEqual(statusOrder, ['in_transit', 'in_stock', 'to_list', 'listed', 'sold', 'kept'])
  assert.equal(getStatusLabel('to_list'), 'To list')
  assert.equal(getStatusLabel('unknown_status'), 'unknown status')
})

test('item age counts days on hand, until the sale for sold items', () => {
  assert.equal(daysSince(daysAgo(10)), 10)
  assert.equal(daysSince(''), null)
  assert.equal(getItemAge({ status: 'listed', purchase_date: daysAgo(12) }), 12)
  assert.equal(getItemAge({ status: 'sold', purchase_date: daysAgo(30), sale_date: daysAgo(5) }), 25)
  assert.equal(getItemAge({ status: 'listed', created_at: `${daysAgo(3)}T10:00:00Z` }), 3)
  assert.equal(getItemAge({ status: 'listed' }), null)
})

test('stale stock is unsold stock held for 60 days or more', () => {
  assert.equal(isStale({ status: 'listed', purchase_date: daysAgo(60) }), true)
  assert.equal(isStale({ status: 'listed', purchase_date: daysAgo(59) }), false)
  assert.equal(isStale({ status: 'sold', purchase_date: daysAgo(200), sale_date: daysAgo(1) }), false)
  assert.equal(isStale({ status: 'kept', purchase_date: daysAgo(200) }), false)
})
