import test from 'node:test'
import assert from 'node:assert/strict'
import { compareInventoryEntries, getItemSortValues, getLotSortValues } from '../src/lib/inventory-sort.js'

test('numeric inventory values, zero prices and missing values sort correctly in both directions', () => {
  const entries = [
    { name: 'Unknown', resaleValue: null },
    { name: 'Ten', resaleValue: 10 },
    { name: 'Zero', resaleValue: 0 },
    { name: 'Two', resaleValue: 2 },
  ]
  const sort = (direction) => [...entries].sort((a, b) => compareInventoryEntries(a, b, 'resale_value', direction)).map((entry) => entry.name)
  assert.deepEqual(sort('asc'), ['Zero', 'Two', 'Ten', 'Unknown'])
  assert.deepEqual(sort('desc'), ['Ten', 'Two', 'Zero', 'Unknown'])
})

test('item sort values follow actual resale, targets and realised ROI including losses', () => {
  const sold = getItemSortValues({ name: 'Sold', status: 'sold', purchase_price: 100, sale_price: 90, selling_fees: 10, target_sale_price: 150 })
  assert.equal(sold.resaleValue, 90)
  assert.equal(sold.roi, -20)
  const unsold = getItemSortValues({ name: 'Unsold', status: 'kept', purchase_price: 10, sale_price: null, target_sale_price: 20 })
  assert.equal(unsold.resaleValue, 20)
  assert.equal(unsold.roi, null)
})

test('lots use numeric costs, mixed resale totals, realised ROI and latest sale date', () => {
  const values = getLotSortValues({ name: 'Lot', purchase_price: '120' }, [
    { status: 'sold', purchase_price: 100, sale_price: 150, selling_fees: 10, sale_date: '2026-02-03' },
    { status: 'listed', purchase_price: 20, target_sale_price: 30 },
    { status: 'sold', purchase_price: 0, sale_price: 0, sale_date: '2026-03-02' },
  ])
  assert.equal(values.purchaseValue, 120)
  assert.equal(values.resaleValue, 180)
  assert.equal(values.roi, 40)
  assert.equal(values.saleDate, '2026-03-02')
  assert.equal(compareInventoryEntries(values, { name: 'Other', purchaseValue: 90 }, 'purchase_price', 'desc'), -1)
  assert.equal(compareInventoryEntries(values, { name: 'Undated', saleDate: null }, 'sale_date', 'asc'), -1)
})
