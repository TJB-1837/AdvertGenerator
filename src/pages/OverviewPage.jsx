import { CashFlowChart } from '../components/CashFlowChart'
import { Icon } from '../components/Icon'
import '../styles/workspace.css'
import './OverviewCharts.css'
import {
  formatMoney,
  formatDate,
  countUnits,
  isItemInStock,
  getItemProfit,
  getItemRoi,
  getItemPlatforms,
} from '../lib/workspace'
import { getItemAge, getStatusLabel, isStale, staleAfterDays, statusColor, statusOrder } from '../lib/statuses'

const pct = (value) => (value === null ? '—' : `${value.toFixed(1)}%`)
const sum = (items, read) => items.reduce((total, item) => total + (Number(read(item)) || 0), 0)

function ComparisonBarChart({ invested, recovered, potential, items }) {
  const futureRevenue = recovered + potential
  const maximum = Math.max(invested, futureRevenue, 1)
  const arrivedValue = sum(items.filter((item) => item.status !== 'in_transit'), (item) => item.purchase_price)
  const segments = ['kept', 'sold', 'listed', 'to_list', 'in_stock', 'in_transit'].map((status) => ({
    status,
    value: sum(items.filter((item) => item.status === status), (item) => item.purchase_price),
  }))
  const share = (value) => (invested > 0 ? ((value / invested) * 100).toFixed(1) : '0.0')
  return (
    <div
      className="comparison-chart"
      role="img"
      aria-label={`Money spent ${formatMoney(invested)}, already arrived ${formatMoney(arrivedValue)}, realised revenue ${formatMoney(recovered)}, and potential resale value ${formatMoney(potential)}`}
    >
      <div className="comparison-chart__row">
        <div className="comparison-chart__label">
          <span>Money spent</span>
          <strong>{formatMoney(invested)}</strong>
        </div>
        <div className="comparison-chart__spent">
          <div className="comparison-chart__track">
            {segments.map(({ status, value }) => (
              <i
                className="comparison-chart__segment"
                key={status}
                style={{ width: `${invested > 0 ? (value / maximum) * 100 : 0}%`, background: statusColor(status) }}
                title={`${getStatusLabel(status)}: ${formatMoney(value)} (${share(value)}%)`}
              />
            ))}
          </div>
          {invested > 0 ? (
            <>
              <i className="comparison-chart__arrival-tick" style={{ left: `${(arrivedValue / maximum) * 100}%` }} aria-hidden="true" />
              <span
                className="comparison-chart__arrival-value"
                style={{ left: `clamp(78px, ${(arrivedValue / maximum) * 100}%, calc(100% - 78px))` }}
                aria-hidden="true"
              >
                Arrived {formatMoney(arrivedValue)}
              </span>
            </>
          ) : null}
        </div>
        <div className="comparison-chart__legend">
          {segments
            .filter(({ value }) => value > 0)
            .map(({ status, value }) => (
              <span key={status}>
                <i style={{ background: statusColor(status) }} aria-hidden="true" />
                {getStatusLabel(status)} {formatMoney(value)} · {share(value)}%
              </span>
            ))}
        </div>
      </div>
      <div className="comparison-chart__row">
        <div className="comparison-chart__label">
          <span>Revenue realised + resale potential</span>
          <strong>{formatMoney(futureRevenue)}</strong>
        </div>
        <div className="comparison-chart__track">
          <i className="comparison-chart__segment comparison-chart__segment--recovered" style={{ width: `${(recovered / maximum) * 100}%` }} />
          <i className="comparison-chart__segment comparison-chart__segment--potential" style={{ width: `${(potential / maximum) * 100}%` }} />
        </div>
        <div className="comparison-chart__legend">
          <span>
            <i className="comparison-chart__segment--recovered" aria-hidden="true" />
            Realised {formatMoney(recovered)}
          </span>
          <span>
            <i className="comparison-chart__segment--potential" aria-hidden="true" />
            Potential {formatMoney(potential)}
          </span>
        </div>
      </div>
    </div>
  )
}

function InventoryValueChart({ items }) {
  const categories = [
    { key: 'resale', label: 'To resell', color: statusColor('in_stock'), value: 0 },
    { key: 'sold', label: 'Sold', color: statusColor('sold'), value: 0 },
    { key: 'kept', label: 'Kept', color: statusColor('kept'), value: 0 },
  ]
  for (const item of items) {
    const category = item.status === 'kept' ? 2 : item.status === 'sold' ? 1 : 0
    categories[category].value += Math.max(0, Number(item.purchase_price) || 0)
  }
  const total = categories.reduce((result, category) => result + category.value, 0)
  const circumference = 2 * Math.PI * 64
  let offset = 0

  return (
    <div className="inventory-value-chart">
      <div className="inventory-value-chart__visual">
        <svg
          viewBox="0 0 180 180"
          role="img"
          aria-label={total > 0 ? categories.map((category) => `${category.label}: ${formatMoney(category.value)}`).join(', ') : 'No purchase value recorded yet'}
        >
          <circle cx="90" cy="90" r="64" fill="none" style={{ stroke: 'var(--sunken)' }} strokeWidth="26" />
          {total > 0
            ? categories.map((category) => {
                const length = (category.value / total) * circumference
                const start = offset
                offset += length
                return category.value > 0 ? (
                  <circle
                    key={category.key}
                    cx="90"
                    cy="90"
                    r="64"
                    fill="none"
                    style={{ stroke: category.color }}
                    strokeWidth="26"
                    strokeDasharray={`${length} ${circumference}`}
                    strokeDashoffset={-start}
                    transform="rotate(-90 90 90)"
                  />
                ) : null
              })
            : null}
        </svg>
        <div className="inventory-value-chart__total" aria-hidden="true">
          <span>Invested</span>
          <strong>{formatMoney(total)}</strong>
        </div>
      </div>
      <div className="inventory-value-chart__legend">
        {categories.map((category) => (
          <div className="inventory-value-chart__entry" key={category.key}>
            <span>
              <i style={{ background: category.color }} aria-hidden="true" />
              {category.label}
            </span>
            <strong>{formatMoney(category.value)}</strong>
            <small>{total > 0 ? ((category.value / total) * 100).toFixed(1) : '0.0'}%</small>
          </div>
        ))}
        <p className="inventory-value-chart__note">Purchase costs including fees. “To resell” includes items in transit.</p>
      </div>
    </div>
  )
}

export function OverviewPage({ items, lots = [], shipments = [], allocations = [], dateFormat, onOpenInventory = () => {}, onCreate }) {
  const soldItems = items.filter((item) => item.status === 'sold')
  const stockItems = items.filter(isItemInStock)
  const investedValue = sum(items, (item) => item.purchase_price)
  const stockCost = sum(stockItems, (item) => item.purchase_price)
  const stockValue = sum(stockItems, (item) => item.target_sale_price)
  const realisedSales = sum(soldItems, (item) => item.sale_price)
  const realisedProfit = soldItems.reduce((total, item) => total + (getItemProfit(item) || 0), 0)
  const soldCost = sum(soldItems, (item) => item.purchase_price)
  const roi = soldCost > 0 ? (realisedProfit / soldCost) * 100 : null
  const sellAges = soldItems.map(getItemAge).filter((age) => age !== null)
  const averageDaysToSell = sellAges.length ? Math.round(sellAges.reduce((a, b) => a + b, 0) / sellAges.length) : null
  const unitsWith = (status) => countUnits(items.filter((item) => item.status === status))
  const staleUnits = countUnits(items.filter(isStale))

  const todos = [
    { filter: 'to_list', count: unitsWith('to_list'), text: 'ready to photograph and list' },
    { filter: 'in_stock', count: unitsWith('in_stock'), text: 'arrived, not prepared yet' },
    { filter: 'in_transit', count: unitsWith('in_transit'), text: 'on the way to you' },
    { filter: 'stale', count: staleUnits, text: `unsold for ${staleAfterDays}+ days — worth a price check`, color: 'var(--warning)' },
    { filter: 'listed', count: unitsWith('listed'), text: 'listed, waiting for a buyer' },
  ]

  const statusStats = statusOrder.map((status) => ({ status, value: unitsWith(status) }))
  const statusMax = Math.max(...statusStats.map((entry) => entry.value), 1)

  const platformStats = Array.from(new Set(items.flatMap(getItemPlatforms)))
    .map((platform) => {
      const platformItems = items.filter((item) => getItemPlatforms(item).includes(platform))
      const platformSold = platformItems.filter((item) => item.status === 'sold')
      return {
        platform,
        listed: countUnits(platformItems.filter((item) => item.status === 'listed')),
        sold: countUnits(platformSold),
        sales: sum(platformSold, (item) => item.sale_price),
        profit: platformSold.reduce((total, item) => total + (getItemProfit(item) || 0), 0),
      }
    })
    .sort((a, b) => b.sales - a.sales)

  const recentSales = [...soldItems]
    .sort((a, b) => String(b.sale_date || b.updated_at || '').localeCompare(String(a.sale_date || a.updated_at || '')))
    .slice(0, 6)

  return (
    <section className="overview-page">
      <div className="ws-page-head">
        <div>
          <h1>Overview</h1>
          <p>Where your stock and sales stand today, and what to do next.</p>
        </div>
        {onCreate ? (
          <div className="ws-page-head__actions">
            <button type="button" className="button button--primary" onClick={onCreate}>
              <Icon name="plus" />
              Add item
            </button>
          </div>
        ) : null}
      </div>

      <div className="stats" aria-label="Key figures">
        <div className="stat">
          <span>In stock</span>
          <strong>{countUnits(stockItems)}</strong>
          <small>{formatMoney(stockCost)} at cost</small>
        </div>
        <div className="stat">
          <span>Expected revenue</span>
          <strong>{formatMoney(stockValue)}</strong>
          <small>Target prices of current stock</small>
        </div>
        <div className="stat">
          <span>Sales</span>
          <strong>{formatMoney(realisedSales)}</strong>
          <small>{countUnits(soldItems)} sold</small>
        </div>
        <div className="stat">
          <span>Profit</span>
          <strong className={realisedProfit < 0 ? 'negative' : undefined}>{formatMoney(realisedProfit)}</strong>
          <small>ROI {pct(roi)}</small>
        </div>
        <div className="stat">
          <span>Avg. time to sell</span>
          <strong>{averageDaysToSell === null ? '—' : `${averageDaysToSell} d`}</strong>
          <small>From purchase to sale</small>
        </div>
      </div>

      <div className="overview-grid">
        <section className="card col-5" aria-labelledby="todo-title">
          <div className="card__head">
            <h2 id="todo-title">Next actions</h2>
          </div>
          <div className="card__body">
            <ul className="todo-list">
              {todos.map((todo) => (
                <li key={todo.filter}>
                  <button
                    type="button"
                    disabled={!todo.count}
                    style={{ '--tone': todo.color ?? statusColor(todo.filter) }}
                    onClick={() => onOpenInventory(todo.filter)}
                  >
                    <b>{todo.count}</b>
                    <span>{todo.text}</span>
                    {todo.count ? <Icon name="chevron" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="card col-7" aria-labelledby="status-title">
          <div className="card__head">
            <h2 id="status-title">Stock by status</h2>
            <span>{countUnits(items)} units</span>
          </div>
          <div className="card__body bar-list">
            {statusStats.map((entry) => (
              <div className="bar-list__row" key={entry.status}>
                <span>
                  <i style={{ background: statusColor(entry.status) }} aria-hidden="true" />
                  {getStatusLabel(entry.status)}
                </span>
                <span className="bar-list__track">
                  <i style={{ width: `${(entry.value / statusMax) * 100}%`, background: statusColor(entry.status) }} />
                </span>
                <strong>{entry.value}</strong>
              </div>
            ))}
          </div>
        </section>

        <section className="card col-7 chart-card" aria-labelledby="money-title">
          <div className="card__head">
            <h2 id="money-title">Money spent vs recovered</h2>
          </div>
          <div className="card__body">
            <ComparisonBarChart invested={investedValue} recovered={realisedSales} potential={stockValue} items={items} />
          </div>
        </section>

        <section className="card col-5 chart-card" aria-labelledby="capital-title">
          <div className="card__head">
            <h2 id="capital-title">Where your money is</h2>
          </div>
          <div className="card__body">
            <InventoryValueChart items={items} />
          </div>
        </section>
      </div>

      <CashFlowChart items={items} lots={lots} shipments={shipments} allocations={allocations} />

      <div className="overview-grid">
        <section className="card col-5" aria-labelledby="platform-title">
          <div className="card__head">
            <h2 id="platform-title">Sales by platform</h2>
          </div>
          <div className="card__body">
            {platformStats.length > 0 ? (
              <table className="platform-table">
                <thead>
                  <tr>
                    <th>Platform</th>
                    <th className="num">Listed</th>
                    <th className="num">Sold</th>
                    <th className="num">Sales</th>
                  </tr>
                </thead>
                <tbody>
                  {platformStats.map((entry) => (
                    <tr key={entry.platform}>
                      <td>
                        <strong>{entry.platform}</strong>
                      </td>
                      <td className="num">{entry.listed}</td>
                      <td className="num">{entry.sold}</td>
                      <td className="num">{formatMoney(entry.sales)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="overview-empty">Add platforms to your items to compare marketplaces.</p>
            )}
          </div>
        </section>

        <section className="card col-7" aria-labelledby="sales-title">
          <div className="card__head">
            <h2 id="sales-title">Latest sales</h2>
            {recentSales.length ? (
              <button type="button" className="button button--text button--small" onClick={() => onOpenInventory('sold')}>
                All sales
              </button>
            ) : null}
          </div>
          <div className="card__body">
            {recentSales.length > 0 ? (
              <table className="sales-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Date</th>
                    <th className="num">Price</th>
                    <th className="num">Profit</th>
                    <th className="num">ROI</th>
                  </tr>
                </thead>
                <tbody>
                  {recentSales.map((item) => {
                    const profit = getItemProfit(item) || 0
                    return (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.name}</strong>
                        </td>
                        <td className="muted">{item.sale_date ? formatDate(item.sale_date, dateFormat) : '—'}</td>
                        <td className="num">{formatMoney(item.sale_price)}</td>
                        <td className={`num ${profit < 0 ? 'negative' : 'positive'}`}>{formatMoney(profit)}</td>
                        <td className="num">{pct(getItemRoi(item))}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ) : (
              <p className="overview-empty">Your sales will appear here once an item is marked as sold.</p>
            )}
          </div>
        </section>
      </div>
    </section>
  )
}
