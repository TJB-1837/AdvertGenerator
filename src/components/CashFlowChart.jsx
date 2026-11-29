import { useState } from 'react'
import { formatMoney } from '../lib/workspace'
import { getCashFlowEvents, getCashFlowBuckets, periodStart, shiftPeriod } from '../lib/cash-flow'

function label(date, interval) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', month: 'short', ...(interval === 'month' ? { year: '2-digit' } : { day: 'numeric' }),
  }).format(new Date(`${date}T00:00:00Z`))
}

export function CashFlowChart({ items, lots, shipments, allocations }) {
  const [interval, setInterval] = useState('week')
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState(null)
  const { events, undated } = getCashFlowEvents(items, lots, shipments, allocations)
  const today = new Date().toISOString().slice(0, 10)
  const latest = events.reduce((date, event) => event.date > date ? event.date : date, today)
  const earliest = events.reduce((date, event) => event.date < date ? event.date : date, latest)
  const end = shiftPeriod(periodStart(latest, interval), interval, offset * 12)
  const buckets = getCashFlowBuckets(events, interval, end)
  const incoming = buckets.reduce((sum, bucket) => sum + bucket.incoming, 0)
  const outgoing = buckets.reduce((sum, bucket) => sum + bucket.outgoing, 0)
  const maximum = Math.max(...buckets.flatMap((bucket) => [bucket.incoming, bucket.outgoing]), 1)
  const ceiling = Math.ceil(maximum / (10 ** Math.floor(Math.log10(maximum)))) * (10 ** Math.floor(Math.log10(maximum)))
  const focused = buckets.find((bucket) => bucket.date === selected)
  const start = buckets[0].date
  const width = 960
  const left = 105
  const top = 24
  const height = 208
  const step = (width - left - 18) / buckets.length

  function navigate(change) {
    setOffset((current) => current + change)
    setSelected(null)
  }

  return <section className="overview-section cash-flow-section" aria-labelledby="cash-flow-title">
    <div className="cash-flow-heading">
      <h2 id="cash-flow-title">Cash flow</h2>
      <div className="cash-flow-legend"><span><i className="cash-flow-in" />Money in</span><span><i className="cash-flow-out" />Money out</span></div>
      <label className="cash-flow-interval">Group by
        <select aria-label="Cash flow interval" value={interval} onChange={(event) => {
          setInterval(event.target.value)
          setOffset(0)
          setSelected(null)
        }}><option value="week">Weekly</option><option value="month">Monthly</option></select>
      </label>
    </div>
    <div className="cash-flow-summary">
      <span>Money in <strong>{formatMoney(incoming)}</strong></span>
      <span>Money out <strong>{formatMoney(outgoing)}</strong></span>
      <span>Net cash flow <strong className={incoming >= outgoing ? 'positive' : 'negative'}>{formatMoney(incoming - outgoing)}</strong></span>
    </div>
    <div className="cash-flow-navigation">
      <button type="button" className="button button--ghost" aria-label="Previous cash flow periods" disabled={periodStart(earliest, interval) >= start} onClick={() => navigate(-1)}>←</button>
      <span>{label(start, interval)} – {label(end, interval)} <small>({start.slice(0, 4)}{start.slice(0, 4) !== end.slice(0, 4) ? `–${end.slice(0, 4)}` : ''})</small></span>
      <button type="button" className="button button--ghost" aria-label="Next cash flow periods" disabled={offset >= 0} onClick={() => navigate(1)}>→</button>
    </div>
    {events.length ? <>
      <div className="cash-flow-scroll" role="region" aria-label="Cash flow bar chart" tabIndex={0}>
        <svg viewBox={`0 0 ${width} 276`} className="cash-flow-plot" aria-label={`${interval === 'week' ? 'Weekly' : 'Monthly'} money in and money out`} role="group">
          {Array.from({ length: 5 }, (_, index) => {
            const y = top + height * index / 4
            return <g key={index} aria-hidden="true">
              <line x1={left} x2={width - 18} y1={y} y2={y} className="cash-flow-grid" />
              <text x={left - 12} y={y + 4} textAnchor="end">{formatMoney(ceiling * (4 - index) / 4)}</text>
            </g>
          })}
          {buckets.map((bucket, index) => {
            const x = left + step * index + step / 2
            const description = `${bucket.date}: money in ${formatMoney(bucket.incoming)}, money out ${formatMoney(bucket.outgoing)}, net ${formatMoney(bucket.incoming - bucket.outgoing)}`
            return <g key={bucket.date} tabIndex={0} role="img" aria-label={description}
              onMouseEnter={() => setSelected(bucket.date)} onFocus={() => setSelected(bucket.date)}
              onClick={() => setSelected(bucket.date)} className="cash-flow-period">
              <title>{description}</title>
              <rect x={x - step / 2 + 2} y={top} width={step - 4} height={height} style={{ fill: selected === bucket.date ? 'var(--sunken)' : 'transparent' }} />
              <rect x={x - 18} y={top + height - bucket.incoming / ceiling * height} width="14" height={bucket.incoming / ceiling * height} rx="4" className="cash-flow-in" />
              <rect x={x + 3} y={top + height - bucket.outgoing / ceiling * height} width="14" height={bucket.outgoing / ceiling * height} rx="4" className="cash-flow-out" />
              <text x={x} y={top + height + 25} textAnchor="middle">{label(bucket.date, interval)}</text>
            </g>
          })}
        </svg>
      </div>
      <p className="cash-flow-detail" aria-live="polite">{focused ? `${label(focused.date, interval)} · In ${formatMoney(focused.incoming)} · Out ${formatMoney(focused.outgoing)} · Net ${formatMoney(focused.incoming - focused.outgoing)}` : 'Select a period to see its amounts.'}</p>
    </> : <p className="overview-empty">Add purchase, shipment or sale dates to see your cash flow.</p>}
    <p className="cash-flow-note">Purchases on purchase dates, imports on shipment dates (including VAT), sales and seller fees on sale dates. Weeks start on Monday.</p>
    {(undated.incoming > 0 || undated.outgoing > 0) && <p className="cash-flow-note" role="status">Missing dates · {formatMoney(undated.incoming / 100)} in and {formatMoney(undated.outgoing / 100)} out excluded from the timeline.</p>}
  </section>
}
