import test from 'node:test'
import assert from 'node:assert/strict'
import { getCashFlowEvents, getCashFlowBuckets, periodStart } from '../src/lib/cash-flow.js'

test('cash flow dates imports separately and includes cash VAT and seller fees once', () => {
  const { events, undated } = getCashFlowEvents([
    { id: 'a', lot_id: 'lot', purchase_price: 130, status: 'sold', sale_date: '2026-03-15', sale_price: 170, selling_fees: 12 },
  ], [{ id: 'lot', purchase_date: '2026-01-03' }], [
    { id: 's', shipment_date: '2026-02-02', forwarder_to_home: 30, vat_amount: 6, include_vat_in_cost: false },
  ], [{ item_id: 'a', shipment_id: 's', allocated_cost: 30 }])
  assert.deepEqual(undated, { incoming: 0, outgoing: 0 })
  const buckets = getCashFlowBuckets(events, 'month', '2026-03-01', 3)
  assert.deepEqual(buckets.map(({ incoming, outgoing }) => [incoming, outgoing]), [[0, 100], [0, 36], [170, 12]])
})

test('weekly buckets use Monday across year boundaries and include empty weeks', () => {
  assert.equal(periodStart('2027-01-03', 'week'), '2026-12-28')
  assert.equal(periodStart('2027-01-04', 'week'), '2027-01-04')
  const buckets = getCashFlowBuckets([
    { date: '2027-01-03', direction: 'incoming', cents: 1001 },
    { date: '2027-01-04', direction: 'outgoing', cents: 201 },
  ], 'week', '2027-01-11', 3)
  assert.deepEqual(buckets.map(({ incoming, outgoing }) => [incoming, outgoing]), [[10.01, 0], [0, 2.01], [0, 0]])
})

test('missing or invalid dates are reported without fabricating transaction dates', () => {
  const { events, undated } = getCashFlowEvents([
    { id: 'a', purchase_price: 10, created_at: '2026-02-01', purchase_date: '2026-02-30', status: 'sold', sale_price: 15, selling_fees: 2 },
  ], [], [], [])
  assert.deepEqual(events, [])
  assert.deepEqual(undated, { incoming: 1500, outgoing: 1200 })
})

test('split rows and cost-only allocations preserve timeline totals', () => {
  const { events } = getCashFlowEvents([
    { id: 'a', purchase_date: '2026-01-01', purchase_price: 7.01 },
    { id: 'b', purchase_date: '2026-01-01', purchase_price: 7 },
  ], [], [{ id: 's', shipment_date: '2026-01-15', forwarder_to_home: 4.01 }], [
    { item_id: 'a', shipment_id: 's', quantity: 0, allocated_cost: 2.01 },
    { item_id: 'b', shipment_id: 's', quantity: 1, allocated_cost: 2 },
  ])
  assert.equal(events.reduce((sum, event) => sum + event.cents, 0), 1401)
  assert.equal(getCashFlowBuckets(events, 'month', '2026-01-01', 1)[0].outgoing, 14.01)
})
