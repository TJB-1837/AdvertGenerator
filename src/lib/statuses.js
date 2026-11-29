// One place for inventory statuses: order follows an item's life, from purchase to sale.
export const statusOrder = ['in_transit', 'in_stock', 'to_list', 'listed', 'sold', 'kept']

export const statusLabels = {
  in_transit: 'In transit',
  in_stock: 'In stock',
  to_list: 'To list',
  listed: 'Listed',
  sold: 'Sold',
  kept: 'Kept',
}

export const statusHints = {
  in_transit: 'Bought, not arrived yet',
  in_stock: 'Arrived, not prepared yet',
  to_list: 'Ready to photograph and list',
  listed: 'Online on a marketplace',
  sold: 'Sale recorded',
  kept: 'Kept for yourself',
}

export function getStatusLabel(status) {
  return statusLabels[status] ?? String(status ?? '').replaceAll('_', ' ')
}

// CSS custom property holding the status colour, shared by badges and charts.
export function statusColor(status) {
  return `var(--status-${String(status).replace('_', '-')})`
}

export function todayIso() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export function daysSince(date) {
  if (!date) return null
  const start = new Date(`${String(date).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(start.getTime())) return null
  return Math.max(0, Math.floor((Date.now() - start.getTime()) / 86400000))
}

// Days on hand: until the sale for sold items, until today otherwise.
export function getItemAge(item) {
  const start = item.purchase_date || item.created_at
  if (!start) return null
  if (item.status === 'sold' && item.sale_date) {
    const days = daysSince(start) - daysSince(item.sale_date)
    return Number.isFinite(days) ? Math.max(0, days) : null
  }
  return daysSince(start)
}

export const staleAfterDays = 60
export const isStale = (item) =>
  ['in_stock', 'to_list', 'listed'].includes(item.status) && (getItemAge(item) ?? 0) >= staleAfterDays
