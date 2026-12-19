import { useEffect, useRef, useState } from 'react'
import { toUserMessage } from '../lib/errors'
import {
  keywordsMaxLength,
  toWatchSearchForm,
  validateWatchSearch,
  watchBuyingOptions,
  watchConditions,
  watchIntervals,
} from '../lib/watch'

export function WatchSearchForm({ initialSearch, limits, onSave, onCancel, dirtyRef }) {
  const [form, setForm] = useState(() => toWatchSearchForm(initialSearch))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const baseline = useRef(JSON.stringify(form))
  const isNew = !initialSearch?.id
  const isDirty = JSON.stringify(form) !== baseline.current
  const minInterval = limits?.min_interval_minutes ?? watchIntervals[0]

  useEffect(() => {
    if (dirtyRef) dirtyRef.current = isDirty
  }, [isDirty, dirtyRef])

  useEffect(() => () => {
    if (dirtyRef) dirtyRef.current = false
  }, [dirtyRef])

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }))

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (busy) return
    const { error: validationError, payload } = validateWatchSearch(form, limits ?? {})
    if (validationError) {
      setError(validationError)
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave(payload, initialSearch?.id)
    } catch (saveError) {
      setError(toUserMessage(saveError))
      setBusy(false)
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <section className="form-section">
        <div className="form-section__head">
          <h3>What to look for</h3>
          <p>Searches run on eBay.com, newest listings first.</p>
        </div>
        <div className="form-grid">
          <label className="span-all">
            <span>Keywords</span>
            <input
              value={form.keywords}
              onChange={(event) => update('keywords', event.target.value)}
              placeholder="Example: Halo Mega Bloks"
              maxLength={keywordsMaxLength}
              required
              autoFocus
            />
            <small>The words you would type in the eBay search bar.</small>
          </label>
          <label className="watch-check span-all">
            <input type="checkbox" checked={form.title_must_match} onChange={(event) => update('title_must_match', event.target.checked)} />
            <span>Only listings with every keyword in the title</span>
          </label>
          <label className="span-all">
            <span>Words to exclude</span>
            <input
              value={form.excluded_words}
              onChange={(event) => update('excluded_words', event.target.value)}
              placeholder="Example: lot, for parts, custom"
            />
            <small>Separate them with commas. A listing whose title contains one of these words is skipped.</small>
          </label>
          <label>
            <span>Name</span>
            <input value={form.name} onChange={(event) => update('name', event.target.value)} placeholder={form.keywords.trim() || 'Same as the keywords'} maxLength={80} />
          </label>
          <label>
            <span>Check every</span>
            <select value={form.check_interval_minutes} onChange={(event) => update('check_interval_minutes', Number(event.target.value))}>
              {watchIntervals.map((minutes) => (
                <option key={minutes} value={minutes} disabled={minutes < minInterval}>
                  {minutes < 60 ? `${minutes} minutes` : '1 hour'}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="form-section">
        <div className="form-section__head">
          <h3>Filters</h3>
          <p>eBay.com prices, in US dollars.</p>
        </div>
        <div className="form-grid">
          <label>
            <span>Minimum price ($)</span>
            <input type="number" inputMode="decimal" min="0" step="0.01" value={form.min_price} onChange={(event) => update('min_price', event.target.value)} placeholder="No minimum" />
          </label>
          <label>
            <span>Maximum price ($)</span>
            <input type="number" inputMode="decimal" min="0" step="0.01" value={form.max_price} onChange={(event) => update('max_price', event.target.value)} placeholder="No maximum" />
          </label>
          <label>
            <span>Condition</span>
            <select value={form.condition} onChange={(event) => update('condition', event.target.value)}>
              {Object.entries(watchConditions).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Format</span>
            <select value={form.buying_option} onChange={(event) => update('buying_option', event.target.value)}>
              {Object.entries(watchBuyingOptions).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <div className="watch-form-options">
        <label className="watch-check">
          <input type="checkbox" checked={form.is_active} onChange={(event) => update('is_active', event.target.checked)} />
          <span>Active</span>
        </label>
        <label className="watch-check">
          <input type="checkbox" checked={form.notify} onChange={(event) => update('notify', event.target.checked)} />
          <span>Send me notifications</span>
        </label>
      </div>

      <p className="section-hint">
        {isNew
          ? 'The first check records the listings already online without alerting you. After that, you are alerted only for listings posted later.'
          : 'Changing the keywords or filters starts a new silent first check, so you are not alerted about older listings.'}
      </p>

      {error ? (
        <p className="error-message" role="alert">
          {error}
        </p>
      ) : null}

      <div className="form__actions">
        <button type="button" className="button button--ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          {busy ? 'Saving…' : isNew ? 'Start watching' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}
