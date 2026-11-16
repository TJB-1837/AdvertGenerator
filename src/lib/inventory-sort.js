import { getItemRoi, getLotMetrics } from './workspace.js'

function resaleValue(item) {
  const value = item.status === 'sold' ? item.sale_price : item.target_sale_price
  return value == null || value === '' ? null : Number(value)
}

export function getItemSortValues(item) {
  return {
    name: item.name,
    purchaseDate: item.purchase_date || null,
    purchaseValue: Number(item.purchase_price || 0),
    resaleValue: resaleValue(item),
    roi: getItemRoi(item),
    saleDate: item.sale_date || null,
  }
}

export function getLotSortValues(lot, items) {
  const resaleValues = items.map(resaleValue).filter((value) => value !== null)
  const purchaseDates = items.map((item) => item.purchase_date).filter(Boolean).sort()
  const saleDates = items.map((item) => item.sale_date).filter(Boolean).sort()
  return {
    name: lot.name,
    purchaseDate: lot.purchase_date || purchaseDates[0] || null,
    purchaseValue: Number(lot.purchase_price ?? items.reduce((sum, item) => sum + Number(item.purchase_price || 0), 0)),
    resaleValue: resaleValues.length ? resaleValues.reduce((sum, value) => sum + value, 0) : resaleValue(lot),
    roi: getLotMetrics(items).roi,
    saleDate: lot.sale_date || saleDates.at(-1) || null,
  }
}

const sortFields = {
  name: 'name',
  purchase_price: 'purchaseValue',
  purchase_date: 'purchaseDate',
  resale_value: 'resaleValue',
  roi: 'roi',
  sale_date: 'saleDate',
}

export function compareInventoryEntries(first, second, sortBy, direction) {
  const field = sortFields[sortBy]
  const a = first[field]
  const b = second[field]
  const aMissing = a == null || a === ''
  const bMissing = b == null || b === ''
  if (aMissing !== bMissing) return aMissing ? 1 : -1
  if (a === b || (aMissing && bMissing)) return first.name.localeCompare(second.name)
  const comparison = typeof a === 'string' && field === 'name'
    ? a.localeCompare(b, undefined, { sensitivity: 'base' })
    : a < b ? -1 : 1
  return direction === 'asc' ? comparison : -comparison
}
