import { useEffect, useRef, useState } from 'react'
import {
  formatMoney,
  countUnits,
  formatDate,
  isItemInStock,
  getItemProfit,
  getItemRoi,
  getShipmentTotal,
  getItemPlatforms,
  getLotMetrics,
} from '../lib/workspace'
import { compareInventoryEntries, getItemSortValues, getLotSortValues } from '../lib/inventory-sort'
import { getItemAge, isStale, staleAfterDays, statusColor, statusOrder, getStatusLabel } from '../lib/statuses'
import { ActionMenu, EmptyState, StatusBadge, StatusSelect } from '../components/ui'
import { Icon } from '../components/Icon'

const sortOptions = [
  { value: 'purchase_date', label: 'Purchase date' },
  { value: 'name', label: 'Name' },
  { value: 'purchase_price', label: 'Cost' },
  { value: 'resale_value', label: 'Price (sold or target)' },
  { value: 'roi', label: 'ROI' },
  { value: 'sale_date', label: 'Sale date' },
]

const pct = (value) => (value === null || value === undefined ? '—' : `${value.toFixed(1)}%`)
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

function Money({ value, label, hint, tone }) {
  return (
    <span className="inv-money">
      <span className="money-label">{label}</span>
      <span className={tone}>{value}</span>
      {hint ? <small>{hint}</small> : null}
    </span>
  )
}

function ItemCells({ item, dateFormat }) {
  const sold = item.status === 'sold'
  const profit = getItemProfit(item)
  const age = getItemAge(item)
  const target = item.target_sale_price
  const expected = target === null || target === undefined || target === '' ? null : Number(target) - Number(item.purchase_price || 0)
  return (
    <>
      <td className="col-cost num">
        <Money label="Cost" value={formatMoney(item.purchase_price)} />
      </td>
      <td className="col-price num">
        {sold ? (
          <Money label="Sold" value={item.sale_price === null ? '—' : formatMoney(item.sale_price)} hint={item.sale_date ? formatDate(item.sale_date, dateFormat) : 'sold'} />
        ) : (
          <Money label="Target" value={expected === null ? '—' : formatMoney(target)} hint={expected === null ? 'no target' : 'target'} tone={expected === null ? 'muted' : undefined} />
        )}
      </td>
      <td className="col-profit num">
        {sold ? (
          <Money label="Profit" value={formatMoney(profit)} hint={`ROI ${pct(getItemRoi(item))}`} tone={(profit ?? 0) < 0 ? 'negative' : 'positive'} />
        ) : (
          <Money label="Expected" value={expected === null ? '—' : `≈ ${formatMoney(expected)}`} hint={expected === null ? '' : 'expected'} tone="muted" />
        )}
      </td>
      <td className="col-age num">
        <span className={isStale(item) ? 'inv-age inv-age--stale' : 'inv-age'} title={isStale(item) ? `Unsold for ${staleAfterDays}+ days` : undefined}>
          {age === null ? '—' : `${age} d`}
        </span>
      </td>
    </>
  )
}

function ItemRow({ item, templates, dateFormat, handlers, child = false }) {
  const template = templates.find((entry) => entry.id === item.template_id)
  // Listing copy matters until the item is sold or kept; afterwards it moves to the menu.
  const showGenerate = template && !['sold', 'kept'].includes(item.status)
  const meta = [item.item_type, item.condition, getItemPlatforms(item).join(', ')].filter(Boolean).join(' · ')
  return (
    <tr className={child ? 'inv-row inv-child' : 'inv-row'} onClick={() => handlers.onEdit(item)}>
      <td className="col-item">
        <div className="inv-item">
          {Number(item.quantity) > 1 ? <span className="inv-qty" title={`${item.quantity} units`}>×{item.quantity}</span> : null}
          <div className="inv-item__text">
            <button type="button" className="inv-item__name link-button" onClick={(event) => { event.stopPropagation(); handlers.onEdit(item) }}>
              {item.name}
            </button>
            <span className="inv-item__meta">{meta || 'No details yet'}</span>
          </div>
        </div>
      </td>
      <td className="col-status">
        <StatusSelect value={item.status} label={`Status of ${item.name}`} onChange={(status) => handlers.onStatusChange(item, status)} />
      </td>
      <ItemCells item={item} dateFormat={dateFormat} />
      <td className="col-actions" onClick={(event) => event.stopPropagation()}>
        <div className="inv-actions">
          {showGenerate ? (
            <button type="button" className="button button--ghost button--small button--generate" onClick={() => handlers.onGenerate(item, template)} title={`Generate a listing with “${template.name}”`}>
              <Icon name="sparkle" size={14} />
              <span>Generate</span>
            </button>
          ) : null}
          <ActionMenu
            label={`More actions for ${item.name}`}
            items={[
              { label: 'Edit', icon: 'edit', onClick: () => handlers.onEdit(item) },
              template && !showGenerate ? { label: 'Generate listing', icon: 'sparkle', onClick: () => handlers.onGenerate(item, template) } : null,
              item.status !== 'sold' ? { label: 'Mark as sold…', icon: 'tag', onClick: () => handlers.onMarkSold(item) } : null,
              { label: 'Duplicate', icon: 'duplicate', onClick: () => handlers.onDuplicate(item) },
              Number(item.quantity) > 1 ? { label: 'Split quantity…', icon: 'split', onClick: () => handlers.onSplit(item) } : null,
              child ? null : 'separator',
              child ? null : { label: 'Delete', icon: 'trash', tone: 'danger', onClick: () => handlers.onDelete(item) },
            ]}
          />
        </div>
      </td>
    </tr>
  )
}

function LotRows({ lot, items, visibleItems, templates, dateFormat, handlers, expanded, onToggle }) {
  const metrics = getLotMetrics(items)
  const template = templates.find((entry) => entry.id === lot.template_id)
  const cost = items.reduce((total, item) => total + Number(item.purchase_price || 0), 0)
  const target = items.reduce((total, item) => total + Number(item.target_sale_price || 0), 0)
  const soldProfit = items.reduce((total, item) => total + (getItemProfit(item) || 0), 0)
  const age = getItemAge({ purchase_date: lot.purchase_date || items.map((item) => item.purchase_date).filter(Boolean).sort()[0], created_at: lot.created_at })
  const soldShare = metrics.itemCount ? (metrics.soldCount / metrics.itemCount) * 100 : 0
  const toggleId = `lot-${lot.id}`
  return (
    <tbody className="inv-lot">
      <tr className="inv-row" onClick={onToggle}>
        <td className="col-item">
          <div className="inv-item">
            <button type="button" className="inv-lot__toggle" aria-expanded={expanded} aria-controls={toggleId} aria-label={`${expanded ? 'Collapse' : 'Expand'} ${lot.name}`} onClick={(event) => { event.stopPropagation(); onToggle() }}>
              <Icon name="chevron" />
            </button>
            <div className="inv-item__text">
              <span className="inv-item__name">
                <span className="lot-tag">Lot</span> {lot.name}
              </span>
              <span className="progress" title={`${metrics.soldCount} of ${metrics.itemCount} units sold`}>
                {plural(metrics.itemCount, 'unit')} · {metrics.soldCount} sold
                <span className="progress__bar"><i style={{ width: `${soldShare}%` }} /></span>
              </span>
            </div>
          </div>
        </td>
        <td className="col-status">
          <StatusBadge status={lot.status} />
        </td>
        <td className="col-cost num">
          <Money label="Cost" value={formatMoney(lot.purchase_price ?? cost)} />
        </td>
        <td className="col-price num">
          {metrics.soldValue ? (
            <Money label="Sold" value={formatMoney(metrics.soldValue)} hint={target ? `${formatMoney(target)} target` : 'sold so far'} />
          ) : (
            <Money label="Target" value={target ? formatMoney(target) : '—'} hint={target ? 'target' : 'no target'} tone={target ? undefined : 'muted'} />
          )}
        </td>
        <td className="col-profit num">
          {metrics.soldCount ? (
            <Money label="Profit" value={formatMoney(soldProfit)} hint={`ROI ${pct(metrics.roi)}`} tone={soldProfit < 0 ? 'negative' : 'positive'} />
          ) : (
            <Money label="Profit" value="—" tone="muted" />
          )}
        </td>
        <td className="col-age num">
          <span className="inv-age">{age === null ? '—' : `${age} d`}</span>
        </td>
        <td className="col-actions" onClick={(event) => event.stopPropagation()}>
          <div className="inv-actions">
            {template ? (
              <button type="button" className="button button--ghost button--small button--generate" onClick={() => handlers.onGenerateLot(lot, items, template)} title={`Generate a listing for the whole lot with “${template.name}”`}>
                <Icon name="sparkle" size={14} />
                <span>Generate</span>
              </button>
            ) : null}
            <ActionMenu
              label={`More actions for ${lot.name}`}
              items={[
                { label: 'Edit lot', icon: 'edit', onClick: () => handlers.onEditLot(lot) },
                { label: 'Duplicate lot', icon: 'duplicate', onClick: () => handlers.onDuplicateLot(lot, items) },
                'separator',
                { label: 'Delete lot', icon: 'trash', tone: 'danger', onClick: () => handlers.onDeleteLot(lot) },
              ]}
            />
          </div>
        </td>
      </tr>
      {expanded && lot.notes ? (
        <tr className="lot-notes" id={toggleId}>
          <td colSpan={7}>{lot.notes}</td>
        </tr>
      ) : null}
      {expanded
        ? visibleItems.map((item) => (
            <ItemRow key={item.id} item={item} templates={templates} dateFormat={dateFormat} handlers={handlers} child />
          ))
        : null}
    </tbody>
  )
}

export function InventoryPage({
  items,
  lots,
  templates,
  shipments,
  allocations,
  dateFormat,
  filter = 'all',
  onFilterChange,
  onCreate,
  onCreateLot,
  onCreateShipment,
  onDeleteShipment,
  ...handlers
}) {
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState('purchase_date')
  const [sortDirection, setSortDirection] = useState('desc')
  const [expandedLots, setExpandedLots] = useState({})
  const searchRef = useRef(null)

  // "/" jumps to the search field, like most productivity tools.
  useEffect(() => {
    const onKeyDown = (event) => {
      const target = event.target
      if (event.key !== '/' || event.ctrlKey || event.metaKey) return
      if (target.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      event.preventDefault()
      searchRef.current?.focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const stockItems = items.filter(isItemInStock)
  const soldItems = items.filter((item) => item.status === 'sold')
  const stockCost = stockItems.reduce((total, item) => total + Number(item.purchase_price || 0), 0)
  const targetValue = stockItems.reduce((total, item) => total + Number(item.target_sale_price || 0), 0)
  const realisedSales = soldItems.reduce((total, item) => total + Number(item.sale_price || 0), 0)
  const realisedProfit = soldItems.reduce((total, item) => total + (getItemProfit(item) || 0), 0)
  const soldCost = soldItems.reduce((total, item) => total + Number(item.purchase_price || 0), 0)
  const realisedRoi = soldCost > 0 ? (realisedProfit / soldCost) * 100 : null
  const inTransit = countUnits(items.filter((item) => item.status === 'in_transit'))

  const normalizedQuery = query.trim().toLowerCase()
  const matchesFilter = (item) => filter === 'all' || (filter === 'stale' ? isStale(item) : item.status === filter)
  const matchesQuery = (item) =>
    !normalizedQuery ||
    `${item.name} ${item.item_type ?? ''} ${item.condition ?? ''} ${item.notes ?? ''} ${getItemPlatforms(item).join(' ')}`
      .toLowerCase()
      .includes(normalizedQuery)
  const matchesItem = (item) => matchesFilter(item) && matchesQuery(item)

  const compareEntries = (first, second) => compareInventoryEntries(first, second, sortBy, sortDirection)
  const lotEntries = lots
    .map((lot) => {
      const lotItems = items.filter((item) => item.lot_id === lot.id)
      const lotNameMatches = normalizedQuery && `${lot.name} ${lot.notes ?? ''}`.toLowerCase().includes(normalizedQuery)
      const visibleItems = lotItems
        .filter((item) => matchesFilter(item) && (lotNameMatches || matchesQuery(item)))
        .sort((a, b) => compareEntries(getItemSortValues(a), getItemSortValues(b)))
      const visible = filter === 'all' && !normalizedQuery ? true : visibleItems.length > 0
      return { type: 'lot', key: lot.id, lot, items: lotItems, visibleItems, visible, ...getLotSortValues(lot, lotItems) }
    })
    .filter((entry) => entry.visible)
  const itemEntries = items
    .filter((item) => !item.lot_id && matchesItem(item))
    .map((item) => ({ type: 'item', key: item.id, item, ...getItemSortValues(item) }))
  const entries = [...lotEntries, ...itemEntries].sort(compareEntries)
  const narrowed = filter !== 'all' || Boolean(normalizedQuery)
  const visibleUnits = countUnits([...itemEntries.map((entry) => entry.item), ...lotEntries.flatMap((entry) => entry.visibleItems)])

  const counts = Object.fromEntries(statusOrder.map((status) => [status, countUnits(items.filter((item) => item.status === status))]))
  const staleCount = countUnits(items.filter(isStale))
  const filters = [
    { id: 'all', label: 'All', count: countUnits(items) },
    ...statusOrder.map((status) => ({ id: status, label: getStatusLabel(status), count: counts[status], color: statusColor(status) })),
    ...(staleCount ? [{ id: 'stale', label: `Unsold ${staleAfterDays}+ days`, count: staleCount, color: 'var(--warning)' }] : []),
  ]

  const sortHeader = (key, label, className = '') => {
    const active = sortBy === key
    return (
      <th className={className} aria-sort={active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button
          type="button"
          className="th-sort"
          onClick={() => {
            if (active) setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'))
            else {
              setSortBy(key)
              setSortDirection(key === 'name' ? 'asc' : 'desc')
            }
          }}
        >
          {label}
          {active ? <Icon name={sortDirection === 'asc' ? 'arrowUp' : 'arrowDown'} size={12} /> : null}
        </button>
      </th>
    )
  }

  return (
    <section>
      <div className="ws-page-head">
        <div>
          <h1>Inventory</h1>
          <p>Every item from purchase to sale. Click a row to edit it, or change its status in place.</p>
        </div>
        <div className="ws-page-head__actions">
          <button type="button" className="button button--ghost" onClick={onCreateShipment}>
            <Icon name="truck" />
            Import shipment
          </button>
          <button type="button" className="button button--ghost" onClick={onCreateLot}>
            <Icon name="inventory" />
            Add lot
          </button>
          <button type="button" className="button button--primary" onClick={onCreate}>
            <Icon name="plus" />
            Add item
          </button>
        </div>
      </div>

      <div className="stats" aria-label="Inventory summary">
        <div className="stat">
          <span>In stock</span>
          <strong>{countUnits(stockItems)}</strong>
          <small>{inTransit ? `+ ${inTransit} in transit` : `${countUnits(items)} recorded overall`}</small>
        </div>
        <div className="stat">
          <span>Stock at cost</span>
          <strong>{formatMoney(stockCost)}</strong>
          <small>What your current stock cost you</small>
        </div>
        <div className="stat">
          <span>Expected revenue</span>
          <strong>{formatMoney(targetValue)}</strong>
          <small>Target prices of current stock</small>
        </div>
        <div className="stat">
          <span>Sales</span>
          <strong>{formatMoney(realisedSales)}</strong>
          <small>{plural(countUnits(soldItems), 'unit')} sold</small>
        </div>
        <div className="stat">
          <span>Profit</span>
          <strong className={realisedProfit < 0 ? 'negative' : undefined}>{formatMoney(realisedProfit)}</strong>
          <small>ROI {pct(realisedRoi)}</small>
        </div>
      </div>

      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Filter by status">
          {filters.map((entry) => (
            <button key={entry.id} type="button" aria-pressed={filter === entry.id} onClick={() => onFilterChange(entry.id)}>
              {entry.color ? <i style={{ background: entry.color }} aria-hidden="true" /> : null}
              {entry.label}
              <small>{entry.count}</small>
            </button>
          ))}
        </div>
        <div className="toolbar__end">
          <label className="search">
            <Icon name="search" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search items, lots, notes…"
              aria-label="Search inventory"
            />
            <kbd>/</kbd>
          </label>
          <div className="sort-control">
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort by">
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  Sort: {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="icon-button"
              onClick={() => setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'))}
              aria-label={sortDirection === 'asc' ? 'Sorted ascending, switch to descending' : 'Sorted descending, switch to ascending'}
              title={sortDirection === 'asc' ? 'Ascending' : 'Descending'}
            >
              <Icon name={sortDirection === 'asc' ? 'arrowUp' : 'arrowDown'} />
            </button>
          </div>
        </div>
      </div>

      {entries.length > 0 ? (
        <div className="table-card">
          <table className="inv-table">
            <thead>
              <tr>
                {sortHeader('name', 'Item', 'col-item')}
                <th className="col-status">Status</th>
                {sortHeader('purchase_price', 'Cost', 'num col-cost')}
                {sortHeader('resale_value', 'Price', 'num col-price')}
                {sortHeader('roi', 'Profit', 'num col-profit')}
                {sortHeader('purchase_date', 'Age', 'num col-age')}
                <th className="col-actions">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            {entries.map((entry) =>
              entry.type === 'lot' ? (
                <LotRows
                  key={entry.key}
                  lot={entry.lot}
                  items={entry.items}
                  visibleItems={entry.visibleItems}
                  templates={templates}
                  dateFormat={dateFormat}
                  handlers={handlers}
                  expanded={expandedLots[entry.key] ?? narrowed}
                  onToggle={() => setExpandedLots((current) => ({ ...current, [entry.key]: !(current[entry.key] ?? narrowed) }))}
                />
              ) : (
                <tbody key={entry.key}>
                  <ItemRow item={entry.item} templates={templates} dateFormat={dateFormat} handlers={handlers} />
                </tbody>
              ),
            )}
          </table>
          <div className="inv-footer">
            <span>
              {narrowed ? `${plural(visibleUnits, 'unit')} shown of ${countUnits(items)}` : `${plural(countUnits(items), 'unit')} · ${plural(lots.length, 'lot')}`}
            </span>
            {narrowed ? (
              <button type="button" className="button button--text button--small" onClick={() => { setQuery(''); onFilterChange('all') }}>
                Clear filters
              </button>
            ) : null}
          </div>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="Your inventory is empty"
          action={
            <button type="button" className="button button--primary" onClick={onCreate}>
              <Icon name="plus" />
              Add your first item
            </button>
          }
        >
          Add what you buy to follow its cost, listing status and profit until it sells.
        </EmptyState>
      ) : (
        <EmptyState
          icon="search"
          title="Nothing matches this view"
          action={
            <button type="button" className="button button--ghost" onClick={() => { setQuery(''); onFilterChange('all') }}>
              Clear filters
            </button>
          }
        >
          Try another status or search term.
        </EmptyState>
      )}

      {shipments.length > 0 ? (
        <details className="card shipments">
          <summary>
            <Icon name="chevron" />
            <Icon name="truck" />
            <strong>Import shipments</strong>
            <small>{shipments.length} recorded</small>
          </summary>
          {shipments.map((shipment) => (
            <div className="shipment-row" key={shipment.id}>
              <div>
                <strong>{shipment.name}</strong>
                <small>
                  {formatDate(shipment.shipment_date, dateFormat)} ·{' '}
                  {plural(allocations.filter((allocation) => allocation.shipment_id === shipment.id).length, 'item line')}
                </small>
              </div>
              <span className="num">{formatMoney(getShipmentTotal(shipment))}</span>
              <ActionMenu
                label={`More actions for ${shipment.name}`}
                items={[{ label: 'Delete shipment', icon: 'trash', tone: 'danger', onClick: () => onDeleteShipment(shipment.id) }]}
              />
            </div>
          ))}
        </details>
      ) : null}
    </section>
  )
}
