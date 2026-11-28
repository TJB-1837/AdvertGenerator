import test from 'node:test'
import assert from 'node:assert/strict'
import { toDuplicateItemDraft, toLotItemDraft, serverManagedItemFields } from '../src/lib/inventory-drafts.js'

const shippedLotItem = {
  id: 'item-1',
  user_id: 'user-1',
  lot_id: 'lot-1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
  name: 'Jordan 1',
  quantity: 2,
  base_purchase_price: 100,
  seller_to_forwarder_cost: 8,
  lot_shipping_cost: 6,
  inbound_cost: 25,
  purchase_price: 139,
  final_price: 139,
  platforms: ['Vinted'],
}

test('a duplicated item keeps its own costs but none of the original shipment or lot costs', () => {
  const copy = toDuplicateItemDraft(shippedLotItem)
  for (const field of serverManagedItemFields) assert.equal(field in copy, false, field)
  assert.equal(copy.name, 'Jordan 1 (copy)')
  assert.equal(copy.base_purchase_price, 100)
  assert.equal(copy.seller_to_forwarder_cost, 8)
  assert.deepEqual(copy.platforms, ['Vinted'])
})

test('a duplicated lot item carries editable fields only', () => {
  const draft = toLotItemDraft(shippedLotItem)
  assert.equal(draft.base_purchase_price, 100)
  for (const field of ['id', 'lot_id', 'user_id', 'inbound_cost', 'lot_shipping_cost', 'purchase_price']) {
    assert.equal(field in draft, false, field)
  }
})
