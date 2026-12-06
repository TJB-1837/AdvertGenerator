import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { Switch } from '../components/WatchSettingsPanel'
import { ActionMenu, EmptyState } from '../components/ui'
import { currencySettings, fallbackCurrencyRates, formatMoney } from '../lib/workspace'
import {
  convertToEur,
  describeWatchFilters,
  effectiveIntervalMinutes,
  formatListingMoney,
  isAuction,
  timeAgo,
  timeLeft,
} from '../lib/watch'
import './WatchPage.css'

const feedFilters = [
  { value: 'new', label: 'New' },
  { value: 'added', label: 'Added' },
  { value: 'ignored', label: 'Ignored' },
  { value: 'all', label: 'All' },
]

// Euros for one dollar, to show an approximate amount in the seller's currency.
export function useListingRates() {
  const [rates, setRates] = useState({ USD: 1 / fallbackCurrencyRates.USD })
  useEffect(() => {
    let active = true
    fetch('https://api.frankfurter.app/latest?from=USD&to=EUR')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (active && Number(data?.rates?.EUR) > 0) setRates({ USD: Number(data.rates.EUR) })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])
  return rates
}

// Re-renders every minute so "3 min ago" stays true.
function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

function searchStatus(search, now) {
  if (!search.is_active) return { tone: 'muted', text: 'Paused' }
  if (search.last_error) return { tone: 'negative', text: 'Last check failed · retrying automatically' }
  if (!search.baseline_at) return { tone: 'muted', text: 'First check within a minute' }
  return { tone: 'muted', text: `Checked ${timeAgo(search.last_checked_at, now)}` }
}

function SearchRow({ search, newCount, loadFactor, now, onEdit, onDelete, onToggle }) {
  const status = searchStatus(search, now)
  const filters = describeWatchFilters(search)
  const interval = effectiveIntervalMinutes(search.check_interval_minutes, loadFactor)
  return (
    <article className={`watch-search${search.is_active ? '' : ' watch-search--paused'}`}>
      <div className="watch-search__main">
        <div className="watch-search__title">
          <button type="button" className="link-button" onClick={() => onEdit(search)}>
            {search.name}
          </button>
          {newCount ? <span className="watch-count">{newCount} new</span> : null}
          {!search.notify ? <span className="chip">Muted</span> : null}
        </div>
        <p className="watch-search__keywords">
          “{search.keywords}”{search.excluded_words?.length ? <span className="muted"> · without {search.excluded_words.join(', ')}</span> : null}
        </p>
        <p className="watch-search__meta">
          {filters ? `${filters} · ` : ''}every {interval < 60 ? `${interval} min` : `${Math.round(interval / 60)} h`}
          {interval > search.check_interval_minutes ? ' (slowed down)' : ''}
        </p>
        <p className={`watch-search__status ${status.tone}`} title={search.last_error || undefined}>
          {search.last_error ? <Icon name="alert" size={13} /> : null}
          {status.text}
        </p>
      </div>
      <div className="watch-search__controls">
        <Switch label={`Watch “${search.name}”`} checked={search.is_active} onChange={(checked) => onToggle(search, checked)} />
        <ActionMenu
          label={`Actions for ${search.name}`}
          items={[
            { label: 'Edit', icon: 'edit', onClick: () => onEdit(search) },
            { label: search.notify ? 'Mute notifications' : 'Turn notifications on', icon: 'bell', onClick: () => onToggle(search, search.is_active, !search.notify) },
            'separator',
            { label: 'Delete', icon: 'trash', tone: 'danger', onClick: () => onDelete(search) },
          ]}
        />
      </div>
    </article>
  )
}

function ListingCard({ item, searchName, rates, now, onAdd, onIgnore, onRestore }) {
  const auction = isAuction(item)
  const showConverted = item.currency && item.currency !== currencySettings.currency
  const converted = showConverted ? convertToEur(Number(item.price || 0) + Number(item.shipping_cost || 0), item.currency, rates) : null
  return (
    <article className={`watch-listing watch-listing--${item.status}`}>
      <a className="watch-listing__image" href={item.item_url} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden="true">
        {item.image_url ? <img src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Icon name="image" size={22} />}
      </a>
      <div className="watch-listing__body">
        <a className="watch-listing__title" href={item.item_url} target="_blank" rel="noreferrer">
          {item.title}
          <Icon name="external" size={13} />
        </a>
        <p className="watch-listing__price">
          <strong>{formatListingMoney(item.price, item.currency) || 'Price not provided'}</strong>
          {!auction && item.shipping_cost !== null && item.shipping_cost !== undefined ? (
            <span>{Number(item.shipping_cost) === 0 ? 'free shipping' : `+ ${formatListingMoney(item.shipping_cost, item.currency)} shipping`}</span>
          ) : !auction ? (
            <span className="muted">shipping not provided</span>
          ) : null}
          {converted !== null ? <span className="muted">≈ {formatMoney(converted)}{item.shipping_cost ? ' total' : ''}</span> : null}
        </p>
        <div className="watch-listing__meta">
          <span className="chip">{auction ? `Auction${item.auction_end_at ? ` · ${timeLeft(item.auction_end_at, now)}` : ''}` : 'Buy It Now'}</span>
          {item.condition ? <span className="chip">{item.condition}</span> : null}
          <span className="muted">
            {searchName} · found {timeAgo(item.first_seen_at, now)}
          </span>
        </div>
      </div>
      <div className="watch-listing__actions">
        {item.status === 'new' ? (
          <>
            <button type="button" className="button button--primary button--small" onClick={() => onAdd(item)}>
              <Icon name="plus" />
              Add to inventory
            </button>
            <button type="button" className="button button--ghost button--small" onClick={() => onIgnore(item)}>
              Ignore
            </button>
          </>
        ) : item.status === 'added' ? (
          <span className="watch-listing__done positive">
            <Icon name="check" />
            In inventory
          </span>
        ) : (
          <button type="button" className="button button--ghost button--small" onClick={() => onRestore(item)}>
            Restore
          </button>
        )}
      </div>
    </article>
  )
}

export function WatchPage({ watch, onCreate, onEdit, onDelete, onToggle, onOpenSettings, onAddToInventory, onIgnore, onRestore, onIgnoreAll }) {
  const [filter, setFilter] = useState('new')
  const [searchFilter, setSearchFilter] = useState('all')
  const rates = useListingRates()
  const now = useNow()
  const { searches, items, settings, status } = watch
  const loadFactor = Number(status?.load_factor ?? 1)
  const searchNames = useMemo(() => new Map(searches.map((search) => [search.id, search.name])), [searches])
  const newBySearch = useMemo(() => {
    const counts = new Map()
    for (const item of items) if (item.status === 'new') counts.set(item.search_id, (counts.get(item.search_id) ?? 0) + 1)
    return counts
  }, [items])
  const counts = useMemo(() => Object.fromEntries(feedFilters.map(({ value }) => [value, items.filter((item) => value === 'all' || item.status === value).length])), [items])
  const visible = items.filter((item) => (filter === 'all' || item.status === filter) && (searchFilter === 'all' || item.search_id === searchFilter))
  const visibleNew = visible.filter((item) => item.status === 'new')
  const activeCount = searches.filter((search) => search.is_active).length
  const maxActive = status?.max_active_searches ?? 3
  const channelOn = Boolean(settings?.push_enabled || settings?.telegram_enabled)

  return (
    <section className="watch-page">
      <div className="ws-page-head">
        <div>
          <h1>Watch</h1>
          <p>Get alerted as soon as a new eBay.com listing matches one of your saved searches.</p>
        </div>
        <div className="ws-page-head__actions">
          <button type="button" className="button button--ghost" onClick={onOpenSettings}>
            <Icon name="bell" />
            Notifications
            {!channelOn && watch.loaded ? <span className="watch-dot" aria-label="(off)" /> : null}
          </button>
          <button type="button" className="button button--primary" onClick={() => onCreate()} disabled={!watch.loaded || Boolean(watch.loadError)}>
            <Icon name="plus" />
            New search
          </button>
        </div>
      </div>

      {watch.loadError ? (
        <div className="ws-banner">
          <p className="error-message" role="alert">
            eBay Watch could not be loaded: {watch.loadError}
          </p>
          <button type="button" className="button button--ghost button--small" onClick={watch.reload}>
            Try again
          </button>
        </div>
      ) : null}

      {watch.loaded && !watch.loadError && searches.length > 0 && !channelOn ? (
        <div className="helper-box watch-notice">
          <Icon name="bell" />
          <span>Notifications are off: new listings only appear on this page.</span>
          <button type="button" className="button button--text button--small" onClick={onOpenSettings}>
            Turn them on
          </button>
        </div>
      ) : null}
      {watch.loaded && searches.length > 0 && !settings?.delivery_country ? (
        <div className="helper-box watch-notice">
          <Icon name="truck" />
          <span>Set your delivery location to skip listings that do not ship there and see shipping costs.</span>
          <button type="button" className="button button--text button--small" onClick={onOpenSettings}>
            Set location
          </button>
        </div>
      ) : null}
      {loadFactor > 1 ? (
        <div className="helper-box watch-notice">
          <Icon name="alert" />
          <span>eBay Watch is busy: to stay within eBay’s daily limits, searches are checked about {loadFactor.toFixed(1)}× less often for now.</span>
        </div>
      ) : null}
      {status?.paused_until ? (
        <div className="helper-box watch-notice">
          <Icon name="alert" />
          <span>eBay asked us to slow down. Checks resume {new Date(status.paused_until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</span>
        </div>
      ) : null}

      <div className="watch-layout">
        <aside className="card watch-searches" aria-label="Saved searches">
          <div className="card__head">
            <h2>Searches</h2>
            <small>
              {activeCount} of {maxActive} active
            </small>
          </div>
          <div className="card__body">
            {!watch.loaded ? <p className="muted">Loading…</p> : null}
            {watch.loaded && searches.length === 0 && !watch.loadError ? (
              <div className="watch-searches__empty">
                <p>Save a search, for example “Halo Mega Bloks”, and Adrafteo checks eBay.com for new listings every few minutes.</p>
                <button type="button" className="button button--primary button--small" onClick={() => onCreate()}>
                  <Icon name="plus" />
                  Create a search
                </button>
              </div>
            ) : null}
            {searches.map((search) => (
              <SearchRow
                key={search.id}
                search={search}
                newCount={newBySearch.get(search.id) ?? 0}
                loadFactor={loadFactor}
                now={now}
                onEdit={onEdit}
                onDelete={onDelete}
                onToggle={onToggle}
              />
            ))}
          </div>
        </aside>

        <div className="watch-feed">
          <div className="toolbar">
            <div className="segmented" role="group" aria-label="Listing status">
              {feedFilters.map(({ value, label }) => (
                <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
                  {label}
                  <small>{counts[value]}</small>
                </button>
              ))}
            </div>
            <div className="toolbar__end">
              {searches.length > 1 ? (
                <select className="watch-feed__select" value={searchFilter} onChange={(event) => setSearchFilter(event.target.value)} aria-label="Filter by search">
                  <option value="all">All searches</option>
                  {searches.map((search) => (
                    <option key={search.id} value={search.id}>
                      {search.name}
                    </option>
                  ))}
                </select>
              ) : null}
              {visibleNew.length > 1 ? (
                <button type="button" className="button button--ghost button--small" onClick={() => onIgnoreAll(visibleNew)}>
                  Ignore all ({visibleNew.length})
                </button>
              ) : null}
            </div>
          </div>

          {visible.length ? (
            <div className="watch-listings">
              {visible.map((item) => (
                <ListingCard
                  key={item.id}
                  item={item}
                  searchName={searchNames.get(item.search_id) ?? 'Deleted search'}
                  rates={rates}
                  now={now}
                  onAdd={(listing) => onAddToInventory(listing, rates)}
                  onIgnore={onIgnore}
                  onRestore={onRestore}
                />
              ))}
            </div>
          ) : watch.loaded ? (
            <EmptyState icon="watch" title={filter === 'new' ? 'No new listings' : 'Nothing here'}>
              {searches.some((search) => search.is_active)
                ? 'New listings that match your searches appear here as soon as they are found.'
                : 'Create or resume a search to start watching eBay.com.'}
            </EmptyState>
          ) : null}
        </div>
      </div>
    </section>
  )
}
