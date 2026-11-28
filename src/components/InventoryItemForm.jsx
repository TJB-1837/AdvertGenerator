import { MoneyInput } from './MoneyInput'
import { useEffect, useRef, useState } from 'react'
import {
  currencyOptions,
  currencySettings,
  formatMoneyInput,
  parseMoneyInput,
  getItemSellerToForwarderCost,
  platformOptions,
  getItemPlatforms,
} from '../lib/workspace'

export function InventoryForm({ initialItem, templates, onSave, onCancel, dirtyRef }) {
  const [form, setForm] = useState(() => ({
    name: initialItem?.name ?? '',
    quantity: initialItem?.quantity ?? 1,
    status: initialItem?.status ?? 'in_stock',
    item_type: initialItem?.item_type ?? '',
    condition: initialItem?.condition ?? '',
    platforms: getItemPlatforms(initialItem ?? {}),
    purchase_date: initialItem?.purchase_date ?? '',
    purchase_price:
      initialItem?.base_purchase_price ??
      Math.max(
        0,
        Number(initialItem?.purchase_price || 0) -
          Number(initialItem?.inbound_cost || 0) -
          Number(initialItem?.lot_shipping_cost || 0) -
          getItemSellerToForwarderCost(initialItem ?? {}),
      ),
    seller_to_forwarder_cost: initialItem?.seller_to_forwarder_cost ?? 0,
    target_sale_price: initialItem?.target_sale_price ?? '',
    sale_date: initialItem?.sale_date ?? '',
    sale_price: initialItem?.sale_price ?? '',
    selling_fees: initialItem?.selling_fees ?? 0,
    template_id: initialItem?.template_id ?? '',
    notes: initialItem?.notes ?? '',
  }))

  // The saved baseline is reset after each successful "Add item" so the next blank form is clean.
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

  const handleSubmit = async (event) => {
    event.preventDefault()
    const savedItem = await onSave({
      ...initialItem,
      ...form,
      name: form.name.trim(),
      quantity: Math.max(1, Number(form.quantity) || 1),
      item_type: form.item_type.trim() || null,
      condition: form.condition.trim() || null,
      platforms: form.platforms,
      purchase_date: form.purchase_date || null,
      purchase_price: Number(
        (
          Number(form.purchase_price) +
          Number(form.seller_to_forwarder_cost || 0) +
          Number(initialItem?.inbound_cost || 0) +
          Number(initialItem?.lot_shipping_cost || 0)
        ).toFixed(2),
      ),
      final_price: Number(
        (
          Number(form.purchase_price) +
          Number(form.seller_to_forwarder_cost || 0) +
          Number(initialItem?.inbound_cost || 0) +
          Number(initialItem?.lot_shipping_cost || 0)
        ).toFixed(2),
      ),
      base_purchase_price: Number(form.purchase_price) || 0,
      seller_to_forwarder_cost: Number(form.seller_to_forwarder_cost) || 0,
      target_sale_price: form.target_sale_price === '' ? null : Number(form.target_sale_price),
      sale_date: form.sale_date || null,
      sale_price: form.sale_price === '' ? null : Number(form.sale_price),
      selling_fees: Number(form.selling_fees) || 0,
      template_id: form.template_id || null,
      notes: form.notes.trim() || null,
    })

    if (savedItem && !initialItem?.id) {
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
      }))
    }
  }

  const togglePlatform = (platform) =>
    setForm((current) => ({
      ...current,
      platforms: current.platforms.includes(platform)
        ? current.platforms.filter((value) => value !== platform)
        : [...current.platforms, platform],
    }))

  return (
    <form className="form inventory-entry-form" onSubmit={handleSubmit}>
      <div className="form-grid form-grid--wide">
        <label>
          <span>Item name</span>
          <input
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
          <span>Status</span>
          <select
            value={form.status}
            onChange={(event) => updateField('status', event.target.value)}
          >
            <option value="kept">Kept</option>
            <option value="in_transit">In transit</option>
            <option value="in_stock">In stock</option>
            <option value="to_list">To list</option>
            <option value="listed">Listed</option>
            <option value="sold">Sold</option>
          </select>
        </label>
        <label>
          <span>Type</span>
          <input
            value={form.item_type}
            onChange={(event) => updateField('item_type', event.target.value)}
            placeholder="Sneakers"
          />
        </label>
        <label>
          <span>Condition</span>
          <input
            value={form.condition}
            onChange={(event) => updateField('condition', event.target.value)}
            placeholder="Very good"
          />
        </label>
        <fieldset className="platform-picker">
          <legend>Platforms</legend>
          <div className="platform-options">
            {platformOptions.map((platform) => (
              <label key={platform}>
                <input
                  type="checkbox"
                  checked={form.platforms.includes(platform)}
                  onChange={() => togglePlatform(platform)}
                />
                <span>{platform}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          <span>Template</span>
          <select
            value={form.template_id}
            onChange={(event) => updateField('template_id', event.target.value)}
          >
            <option value="">No template</option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Purchase date</span>
          <input
            type="date"
            value={form.purchase_date}
            onChange={(event) => updateField('purchase_date', event.target.value)}
          />
        </label>
        <label>
          <span>{currencyOptions[currencySettings.currency].symbol} Purchase price</span>
          <MoneyInput
            value={form.purchase_price}
            onValueChange={(value) => updateField('purchase_price', parseMoneyInput(value))}
            required
          />
        </label>
        <label>
          <span>
            {currencyOptions[currencySettings.currency].symbol} Shipping cost (seller to MYUS)
          </span>
          <MoneyInput
            value={form.seller_to_forwarder_cost}
            onValueChange={(value) =>
              updateField('seller_to_forwarder_cost', parseMoneyInput(value))
            }
          />
        </label>
        {initialItem?.lot_id ? (
          <label>
            <span>Allocated lot shipping</span>
            <input readOnly value={formatMoneyInput(initialItem?.lot_shipping_cost || 0)} />
            <small>Recalculated by physical quantity when saved.</small>
          </label>
        ) : null}
        <label>
          <span>{currencyOptions[currencySettings.currency].symbol} Final price</span>
          <input
            readOnly
            value={formatMoneyInput(
              Number(form.purchase_price || 0) +
                Number(form.seller_to_forwarder_cost || 0) +
                Number(initialItem?.inbound_cost || 0) +
                Number(initialItem?.lot_shipping_cost || 0),
            )}
          />
        </label>
        <label>
          <span>{currencyOptions[currencySettings.currency].symbol} Target sale price</span>
          <MoneyInput
            value={form.target_sale_price}
            onValueChange={(value) => updateField('target_sale_price', parseMoneyInput(value))}
            placeholder="Expected price"
          />
        </label>
        <label>
          <span>Sale date</span>
          <input
            type="date"
            value={form.sale_date}
            onChange={(event) => updateField('sale_date', event.target.value)}
          />
        </label>
        <label>
          <span>{currencyOptions[currencySettings.currency].symbol} Sale price</span>
          <MoneyInput
            value={form.sale_price}
            onValueChange={(value) => updateField('sale_price', parseMoneyInput(value))}
            placeholder="Leave blank until sold"
          />
        </label>
        <label>
          <span>
            {currencyOptions[currencySettings.currency].symbol} Sale costs (commission + shipping to
            buyer)
          </span>
          <MoneyInput
            value={form.selling_fees}
            onValueChange={(value) => updateField('selling_fees', parseMoneyInput(value))}
          />
        </label>
      </div>
      <label>
        <span>Additional notes</span>
        <textarea
          value={form.notes}
          onChange={(event) => updateField('notes', event.target.value)}
          placeholder="Anything worth remembering about this item..."
          rows={4}
        />
      </label>
      <p className="helper-text">
        Sale costs are the total amount you pay when selling: marketplace commission plus shipping
        to the buyer. Example: a 100 sale with 13% commission and 5 shipping means 18 in sale costs.
      </p>
      <div className="form__actions">
        <button type="button" className="button button--ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button button--primary">
          {initialItem?.id ? 'Save item' : 'Add item'}
        </button>
      </div>
    </form>
  )
}
