import { getShipmentTotal } from './workspace.js'

function dateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null
}

export function getCashFlowEvents(items, lots, shipments, allocations) {
  const lotDates = new Map(lots.map((lot) => [lot.id, lot.purchase_date]))
  const shipmentIds = new Set(shipments.map((shipment) => shipment.id))
  const allocated = new Map()
  for (const allocation of allocations) {
    if (!shipmentIds.has(allocation.shipment_id)) continue
    allocated.set(allocation.item_id, (allocated.get(allocation.item_id) || 0) + Math.round(Number(allocation.allocated_cost) * 100))
  }
  const events = []
  const undated = { incoming: 0, outgoing: 0 }
  function add(date, direction, cents) {
    if (cents <= 0) return
    const key = dateKey(date)
    if (key) events.push({ date: key, direction, cents })
    else undated[direction] += cents
  }
  for (const item of items) {
    // Item cost already contains allocated imports. Record those at shipment date.
    const acquisition = Math.round(Number(item.purchase_price || 0) * 100) - (allocated.get(item.id) || 0)
    add(item.purchase_date || lotDates.get(item.lot_id), 'outgoing', Math.max(0, acquisition))
    if (item.status === 'sold') {
      add(item.sale_date, 'incoming', Math.round(Number(item.sale_price || 0) * 100))
      add(item.sale_date, 'outgoing', Math.round(Number(item.selling_fees || 0) * 100))
    }
  }
  for (const shipment of shipments) {
    // Cash paid includes VAT even when excluded from inventory valuation.
    add(shipment.shipment_date, 'outgoing', Math.round(getShipmentTotal({ ...shipment, include_vat_in_cost: true }) * 100))
  }
  return { events, undated }
}

export function periodStart(date, interval) {
  const result = new Date(`${date.slice(0, 10)}T00:00:00Z`)
  if (interval === 'month') result.setUTCDate(1)
  else result.setUTCDate(result.getUTCDate() - (result.getUTCDay() + 6) % 7)
  return result.toISOString().slice(0, 10)
}

export function shiftPeriod(date, interval, count) {
  const result = new Date(`${date}T00:00:00Z`)
  if (interval === 'month') result.setUTCMonth(result.getUTCMonth() + count)
  else result.setUTCDate(result.getUTCDate() + count * 7)
  return result.toISOString().slice(0, 10)
}

export function getCashFlowBuckets(events, interval, end, count = 12) {
  const buckets = Array.from({ length: count }, (_, index) => ({
    date: shiftPeriod(periodStart(end, interval), interval, index - count + 1),
    incoming: 0,
    outgoing: 0,
  }))
  const byDate = new Map(buckets.map((bucket) => [bucket.date, bucket]))
  for (const event of events) {
    const bucket = byDate.get(periodStart(event.date, interval))
    if (bucket) bucket[event.direction] += event.cents
  }
  return buckets.map((bucket) => ({ ...bucket, incoming: bucket.incoming / 100, outgoing: bucket.outgoing / 100 }))
}
