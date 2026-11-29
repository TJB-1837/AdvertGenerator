import { MoneyInput } from './MoneyInput'
import { useEffect, useRef, useState } from 'react'
import {
  currencyOptions,
  currencySettings,
  formatMoney,
  parseMoneyInput,
  getItemSellerToForwarderCost,
  platformOptions,
  getItemPlatforms,
} from '../lib/workspace'
import { getStatusLabel, statusHints, statusOrder, todayIso } from '../lib/statuses'

const symbol = () => currencyOptions[currencySettings.currency].symbol
const amount = (value) => Number(value || 0)

export function PlatformToggles({ value, onChange, legend = 'Platforms' }) {
  const toggle = (platform) =>
    onChange(value.includes(platform) ? value.filter((entry) => entry !== platform) : [...value, platform])
  return (
    <fieldset className="platform-picker">
      <legend>{legend}</legend>
      <div className="platform-options">
        {platformOptions.map((platform) => (
          <label key={platform}>
            <input type="checkbox" checked={value.includes(platform)} onChange={() => toggle(platform)} />
            <span>{platform}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function ProfitPreview({ salePrice, cost, fees }) {
  const profit = amount(salePrice) - amount(cost) - amount(fees)
  const roi = amount(cost) > 0 ? (profit / amount(cost)) * 100 : null
  const ready = salePrice !== '' && salePrice !== null && salePrice !== undefined
  return (
    <div className="profit-preview" aria-live="polite">
      <div>
        <span>Total cost</span>
        <strong>{formatMoney(cost)}</strong>
      </div>
      <div>
        <span>Profit</span>
        <strong className={!ready ? 'muted' : profit < 0 ? 'negative' : 'positive'}>{ready ? formatMoney(profit) : '—'}</strong>
      </div>
      <div>
        <span>ROI</span>
        <strong className={!ready ? 'muted' : profit < 0 ? 'negative' : 'positive'}>
          {ready && roi !== null ? `${roi.toFixed(1)}%` : '—'}
        </strong>
      </div>
    </div>
  )
}

function initialForm(item) {
  return {
    name: item?.name ?? '',
    quantity: item?.quantity ?? 1,
    status: item?.status ?? 'in_stock',
    item_type: item?.item_type ?? '',
    condition: item?.condition ?? '',
    platforms: getItemPlatforms(item ?? {}),
    purchase_date: item?.purchase_date ?? (item?.id ? '' : todayIso()),
    purchase_price:
      item?.base_purchase_price ??
      (item?.id || item?.purchase_price
        ? Math.max(
            0,
            amount(item?.purchase_price) - amount(item?.inbound_cost) - amount(item?.lot_shipping_cost) - getItemSellerToForwarderCost(item ?? {}),
          )
        : ''),
    seller_to_forwarder_cost: item?.seller_to_forwarder_cost ?? 0,
    target_sale_price: item?.target_sale_price ?? '',
    sale_date: item?.sale_date ?? '',
    sale_price: item?.sale_price ?? '',
    selling_fees: item?.selling_fees ?? 0,
    template_id: item?.template_id ?? '',
    notes: item?.notes ?? '',
  }
}

export function InventoryForm({ initialItem, templates, onSave, onCancel, dirtyRef }) {
  const [form, setForm] = useState(() => initialForm(initialItem))
  const [busy, setBusy] = useState(false)
  const nameRef = useRef(null)
  const isNew = !initialItem?.id

  // The saved baseline is reset after each "Save and add another" so the next blank form is clean.
  const baseline = useRef(null)
  if (baseline.current === null) baseline.current = JSON.stringify(form)
  const isDirty = JSON.stringify(form) !== baseline.current

  useEffect(() => {
    if (dirtyRef) dirtyRef.current = isDirty
    if (!isDirty) return undefined
    const warn = (event) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isDirty, dirtyRef])

  useEffect(() => () => {
    if (dirtyRef) dirtyRef.current = false
  }, [dirtyRef])

  const updateField = (field, value) => setForm((current) => ({ ...current, [field]: value }))
  const changeStatus = (status) =>
    setForm((current) => ({
      ...current,
      status,
      // Selling usually happens today: prefill the date and the expected price.
      sale_date: status === 'sold' && !current.sale_date ? todayIso() : current.sale_date,
      sale_price: status === 'sold' && current.sale_price === '' ? current.target_sale_price : current.sale_price,
    }))

  const sharedCosts = amount(initialItem?.inbound_cost) + amount(initialItem?.lot_shipping_cost)
  const totalCost = amount(form.purchase_price) + amount(form.seller_to_forwarder_cost) + sharedCosts
  const showSale = form.status === 'sold' || form.sale_price !== '' || Boolean(form.sale_date)

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (busy) return
    const keepOpen = event.nativeEvent.submitter?.value === 'another'
    setBusy(true)
    const cost = Number(totalCost.toFixed(2))
    const savedItem = await onSave(
      {
        ...initialItem,
        ...form,
        name: form.name.trim(),
        quantity: Math.max(1, Number(form.quantity) || 1),
        item_type: form.item_type.trim() || null,
        condition: form.condition.trim() || null,
        purchase_date: form.purchase_date || null,
        purchase_price: cost,
        final_price: cost,
        base_purchase_price: Number(form.purchase_price) || 0,
        seller_to_forwarder_cost: Number(form.seller_to_forwarder_cost) || 0,
        target_sale_price: form.target_sale_price === '' ? null : Number(form.target_sale_price),
        sale_date: form.sale_date || null,
        sale_price: form.sale_price === '' ? null : Number(form.sale_price),
        selling_fees: Number(form.selling_fees) || 0,
        template_id: form.template_id || null,
        notes: form.notes.trim() || null,
      },
      { keepOpen },
    )
    setBusy(false)

    if (savedItem && isNew && keepOpen) {
      // Keep what usually repeats between purchases (date, type, platforms, template).
      baseline.current = null
      setForm((current) => ({
        ...current,
        name: '',
        quantity: 1,
        purchase_price: '',
        seller_to_forwarder_cost: 0,
        target_sale_price: '',
        sale_date: '',
        sale_price: '',
        selling_fees: 0,
        notes: '',
      }))
      nameRef.current?.focus()
    }
  }

  return (
    <form className="form inventory-entry-form" onSubmit={handleSubmit}>
      <section className="form-section">
        <div className="form-section__head">
          <h3>Item</h3>
        </div>
        <div className="form-grid form-grid--wide">
          <label className="span-2">
            <span>Item name</span>
            <input
              ref={nameRef}
              value={form.name}
              onChange={(event) => updateField('name', event.target.value)}
              placeholder="Example: Nike Air Max 90"
              required
            />
          </label>
          <label>
            <span>Quantity</span>
            <input
              type="number"
              min="1"
              step="1"
              value={form.quantity}
              onChange={(event) => updateField('quantity', event.target.value)}
              required
            />
          </label>
          <label>
            <span>Type</span>
            <input value={form.item_type} onChange={(event) => updateField('item_type', event.target.value)} placeholder="Sneakers" />
          </label>
          <label>
            <span>Condition</span>
            <input value={form.condition} onChange={(event) => updateField('condition', event.target.value)} placeholder="Very good" />
          </label>
          <label>
            <span>Status</span>
            <select value={form.status} onChange={(event) => changeStatus(event.target.value)}>
              {statusOrder.map((status) => (
                <option key={status} value={status}>
                  {getStatusLabel(status)} — {statusHints[status]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="form-section">
        <div className="form-section__head">
          <h3>Purchase</h3>
          <p>Amounts are totals for this row, not per unit.</p>
        </div>
        <div className="form-grid form-grid--wide">
          <label>
            <span>Purchase date</span>
            <input type="date" value={form.purchase_date} onChange={(event) => updateField('purchase_date', event.target.value)} />
          </label>
          <label>
            <span>Purchase price ({symbol()})</span>
            <MoneyInput
              value={form.purchase_price}
              onValueChange={(value) => updateField('purchase_price', parseMoneyInput(value))}
              placeholder="0.00"
              required
            />
          </label>
          <label>
            <span>Shipping cost ({symbol()})</span>
            <MoneyInput
              value={form.seller_to_forwarder_cost}
              onValueChange={(value) => updateField('seller_to_forwarder_cost', parseMoneyInput(value))}
            />
          </label>
        </div>
        <div className="cost-summary">
          <span>Price {formatMoney(form.purchase_price)}</span>
          <span>+ shipping {formatMoney(form.seller_to_forwarder_cost)}</span>
          {initialItem?.lot_id ? <span>+ lot shipping {formatMoney(initialItem.lot_shipping_cost)}</span> : null}
          {amount(initialItem?.inbound_cost) ? <span>+ import {formatMoney(initialItem.inbound_cost)}</span> : null}
          <strong>Total cost {formatMoney(totalCost)}</strong>
        </div>
      </section>

      <section className="form-section">
        <div className="form-section__head">
          <h3>Listing</h3>
        </div>
        <div className="form-grid">
          <label>
            <span>Target sale price ({symbol()})</span>
            <MoneyInput
              value={form.target_sale_price}
              onValueChange={(value) => updateField('target_sale_price', parseMoneyInput(value))}
              placeholder="Expected price"
            />
          </label>
          <label>
            <span>Listing template</span>
            <select value={form.template_id} onChange={(event) => updateField('template_id', event.target.value)}>
              <option value="">No template</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
            <small>Adds a “Generate” button on this item.</small>
          </label>
          <div className="span-all">
            <PlatformToggles value={form.platforms} onChange={(platforms) => updateField('platforms', platforms)} />
          </div>
        </div>
      </section>

      <section className="form-section">
        <div className="form-section__head">
          <h3>Sale</h3>
          {!showSale ? (
            <button type="button" className="button button--text button--small" onClick={() => changeStatus('sold')}>
              Record a sale
            </button>
          ) : null}
        </div>
        {showSale ? (
          <>
            <div className="form-grid form-grid--wide">
              <label>
                <span>Sale date</span>
                <input type="date" value={form.sale_date} onChange={(event) => updateField('sale_date', event.target.value)} />
              </label>
              <label>
                <span>Sale price ({symbol()})</span>
                <MoneyInput
                  value={form.sale_price}
                  onValueChange={(value) => updateField('sale_price', parseMoneyInput(value))}
                  placeholder="0.00"
                />
              </label>
              <label>
                <span>Sale costs ({symbol()})</span>
                <MoneyInput
                  value={form.selling_fees}
                  onValueChange={(value) => updateField('selling_fees', parseMoneyInput(value))}
                />
                <small>Commission + shipping to the buyer.</small>
              </label>
            </div>
            <ProfitPreview salePrice={form.sale_price} cost={totalCost} fees={form.selling_fees} />
          </>
        ) : (
          <p className="section-hint">Sale details appear when the status is “Sold”.</p>
        )}
      </section>

      <label>
        <span>Notes</span>
        <textarea
          value={form.notes}
          onChange={(event) => updateField('notes', event.target.value)}
          placeholder="Anything worth remembering about this item…"
          rows={3}
        />
      </label>

      <div className="form__actions">
        <button type="button" className="button button--ghost" onClick={onCancel}>
          Cancel
        </button>
        {isNew ? (
          <button type="submit" value="another" className="button button--ghost" disabled={busy}>
            Save and add another
          </button>
        ) : null}
        <button type="submit" value="close" className="button button--primary" disabled={busy}>
          {isNew ? 'Add item' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}

// Quick sale: the three fields needed to close a sale, without opening the full form.
export function QuickSaleForm({ item, onSave, onCancel }) {
  const [salePrice, setSalePrice] = useState(item.target_sale_price ?? '')
  const [saleDate, setSaleDate] = useState(todayIso())
  const [fees, setFees] = useState(item.selling_fees || 0)
  const [busy, setBusy] = useState(false)

  return (
    <form
      className="form"
      onSubmit={async (event) => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        await onSave({
          ...item,
          status: 'sold',
          sale_price: salePrice === '' ? null : Number(salePrice),
          sale_date: saleDate || null,
          selling_fees: Number(fees) || 0,
        })
        setBusy(false)
      }}
    >
      <div className="form-grid form-grid--wide">
        <label>
          <span>Sale price ({symbol()})</span>
          <MoneyInput value={salePrice} onValueChange={(value) => setSalePrice(parseMoneyInput(value))} required placeholder="0.00" />
        </label>
        <label>
          <span>Sale date</span>
          <input type="date" value={saleDate} onChange={(event) => setSaleDate(event.target.value)} required />
        </label>
        <label>
          <span>Sale costs ({symbol()})</span>
          <MoneyInput value={fees} onValueChange={(value) => setFees(parseMoneyInput(value))} />
        </label>
      </div>
      <p className="helper-text">Sale costs = marketplace commission + shipping you pay to send it to the buyer.</p>
      <ProfitPreview salePrice={salePrice} cost={item.purchase_price} fees={fees} />
      <div className="form__actions">
        <button type="button" className="button button--ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          {busy ? 'Saving…' : 'Mark as sold'}
        </button>
      </div>
    </form>
  )
}
