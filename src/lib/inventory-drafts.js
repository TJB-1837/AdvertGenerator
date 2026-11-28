// Cost totals and shipment shares are maintained by the database; the browser
// never sends them back, so a stale tab cannot overwrite them.
export const serverManagedItemFields = [
  'id',
  'user_id',
  'lot_id',
  'created_at',
  'updated_at',
  'inbound_cost',
  'lot_shipping_cost',
]

export function withoutFields(record, fields) {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !fields.includes(key)))
}

// A copy starts outside any lot and without shipment costs: those belong to the original.
export function toDuplicateItemDraft(item) {
  return { ...withoutFields(item, serverManagedItemFields), name: `${item.name} (copy)` }
}

export function toLotItemDraft(item) {
  return {
    name: item.name,
    quantity: item.quantity,
    status: item.status,
    item_type: item.item_type,
    condition: item.condition,
    platform: item.platform,
    platforms: item.platforms,
    purchase_date: item.purchase_date,
    base_purchase_price: item.base_purchase_price,
    seller_to_forwarder_cost: item.seller_to_forwarder_cost,
    target_sale_price: item.target_sale_price,
    sale_date: item.sale_date,
    sale_price: item.sale_price,
    selling_fees: item.selling_fees,
    template_id: item.template_id,
    notes: item.notes,
  }
}
