import { useEffect, useRef, useState } from 'react'
import { MoneyInput } from './MoneyInput'
import { allocateAmountByQuantities, allocateLotShipmentCosts, formatMoney, parseMoneyInput, getItemPlatforms, platformOptions } from '../lib/workspace'
import { toUserMessage } from '../lib/errors'

const statuses = ['kept', 'in_stock', 'to_list', 'listed', 'sold', 'in_transit']
function StatusSelect({ value, onChange }) {
  return <select value={value} onChange={(event) => onChange(event.target.value)}>
    {statuses.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
  </select>
}

export function SplitQuantityForm({ item, onSave, onCancel }) {
  const [quantity, setQuantity] = useState(1)
  const [status, setStatus] = useState('kept')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <form className="form" onSubmit={async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try { await onSave({ item_id: item.id, split_quantity: Number(quantity), split_status: status, expected_updated_at: item.updated_at }) }
    catch (failure) { setError(toUserMessage(failure)) }
    finally { setBusy(false) }
  }}>
    <p><strong>{item.name}</strong> · {item.quantity} units. All monetary amounts are totals for each row.</p>
    <label><span>Units to separate</span><input type="number" min="1" max={item.quantity - 1} step="1" required value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
    <label><span>Status of separated units</span><StatusSelect value={status} onChange={setStatus} /></label>
    <p>{Number(item.quantity) - Number(quantity)} units keep their current status. Purchase costs, shipment fees and sale amounts are shared by quantity between the two rows. Physical shipment quantities stay in whole units; a cost-only share may have zero shipped units.</p>
    {error && <p role="alert">{error}</p>}
    <div className="form__actions"><button type="button" className="button button--ghost" disabled={busy} onClick={onCancel}>Cancel</button><button className="button button--primary" disabled={busy}>{busy ? 'Saving…' : 'Split quantity'}</button></div>
  </form>
}

export function FullLotEditor({ lot, items: initialItems, allocations = [], templates, onSave, onCancel, dirtyRef }) {
  const [name, setName] = useState(lot.name)
  const [notes, setNotes] = useState(lot.notes || '')
  const [goods, setGoods] = useState(Number(initialItems.reduce((sum, item) => sum + Number(item.base_purchase_price), 0).toFixed(2)))
  const [shipping, setShipping] = useState(lot.seller_to_forwarder_cost)
  const [details, setDetails] = useState(() => Object.fromEntries(['status', 'template_id', 'purchase_date', 'target_sale_price', 'sale_date', 'sale_price', 'selling_fees'].map((field) => [field, lot[field] ?? ''])))
  const [items, setItems] = useState(() => [...initialItems].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const draft = JSON.stringify({ name, notes, goods, shipping, items, details })
  const initialDraft = useRef(draft)
  const dirty = draft !== initialDraft.current
  useEffect(() => {
    dirtyRef.current = dirty
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    if (dirty) window.addEventListener('beforeunload', warn)
    return () => { dirtyRef.current = false; window.removeEventListener('beforeunload', warn) }
  }, [dirty, dirtyRef])
  const goodsShares = allocateAmountByQuantities(goods || 0, items.map((item) => item.quantity))
  const shippingShares = allocateAmountByQuantities(shipping || 0, items.map((item) => item.quantity))
  const inboundShares = allocateLotShipmentCosts(initialItems, allocations, items.map((item) => item.quantity))
  const removedItems = initialItems.filter((original) => !items.some((item) => item.id === original.id))
  const inboundTotal = initialItems.reduce((total, item) => total + Number(item.inbound_cost || 0), 0)
  const update = (index, field, value) => setItems((current) => current.map((item, at) => at === index ? { ...item, [field]: value } : item))
  return <form className="form lot-entry-form" onSubmit={async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try { await onSave({ id: lot.id, updated_at: lot.updated_at, name: name.trim(), notes, goods_total: Number(goods), shipping_total: Number(shipping), items, removed_items: removedItems.map(({ id, updated_at }) => ({ id, updated_at })), ...details }) }
    catch (failure) { setError(toUserMessage(failure)) }
    finally { setBusy(false) }
  }}>
    <label><span>Lot name</span><input required value={name} onChange={(event) => setName(event.target.value)} /></label>
    <details><summary>Lot status, template and sale details</summary><div className="form-grid">
      <label><span>Lot status</span><StatusSelect value={details.status} onChange={(value) => setDetails((current) => ({ ...current, status: value }))} /></label>
      <label><span>Lot template</span><select value={details.template_id} onChange={(event) => setDetails((current) => ({ ...current, template_id: event.target.value }))}><option value="">No template</option>{templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}</select></label>
      {['purchase_date', 'sale_date'].map((field) => <label key={field}><span>Lot {field.replaceAll('_', ' ')}</span><input type="date" value={details[field]} onChange={(event) => setDetails((current) => ({ ...current, [field]: event.target.value }))} /></label>)}
      {['target_sale_price', 'sale_price', 'selling_fees'].map((field) => <label key={field}><span>Lot {field.replaceAll('_', ' ')}</span><MoneyInput value={details[field]} onValueChange={(value) => setDetails((current) => ({ ...current, [field]: parseMoneyInput(value) }))} /></label>)}
    </div></details>
    <div className="form-grid">
      <label><span>Goods purchase total (excluding all shipping)</span><MoneyInput required value={goods} onValueChange={(value) => setGoods(parseMoneyInput(value))} /></label>
      <label><span>Lot shipping cost</span><MoneyInput required value={shipping} onValueChange={(value) => setShipping(parseMoneyInput(value))} /></label>
    </div>
    <p>Saving redistributes goods, lot shipping and each existing shipment's share by physical quantity across all remaining sub-items, including new ones. Shipment fee totals are preserved when quantities change or items are removed. Individual delivery stays on its item. All prices are row totals, not unit prices.</p>
    <p>Shipment fees to share: {formatMoney(inboundTotal)}. Cost-only shipment shares may have zero shipped units.</p>
    <p><strong>Lot final cost: {formatMoney(Number(goods || 0) + Number(shipping || 0) + inboundTotal + items.reduce((total, item) => total + Number(item.seller_to_forwarder_cost || 0), 0))}</strong></p>
    {removedItems.length > 0 && <p role="status">{removedItems.length} sub-item(s) will be deleted on save. Their shipment fees stay in the lot; their individual delivery and sale details are removed. <button type="button" className="button button--ghost" onClick={() => setItems((current) => [...current.filter((item) => item.id), ...removedItems].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)).concat(current.filter((item) => !item.id)))}>Undo removals</button></p>}
    <fieldset disabled={busy} className="form">
      <legend>Sub-items · {items.reduce((sum, item) => sum + Number(item.quantity || 0), 0)} units</legend>
      {items.map((item, index) => <section className="form" key={item.id || `new-${index}`}>
        <div className="form-grid">
          <label><span>Item name</span><input required value={item.name} onChange={(event) => update(index, 'name', event.target.value)} /></label>
          <label><span>Quantity</span><input type="number" min="1" step="1" required value={item.quantity} onChange={(event) => update(index, 'quantity', event.target.value)} /></label>
          <label><span>Status</span><StatusSelect value={item.status} onChange={(value) => update(index, 'status', value)} /></label>
        </div>
        <details><summary>Item details and sale amounts</summary><div className="form-grid">
          {['item_type', 'condition', 'purchase_date', 'sale_date'].map((field) => <label key={field}><span>{field.replaceAll('_', ' ')}</span><input type={field.endsWith('_date') ? 'date' : 'text'} value={item[field] || ''} onChange={(event) => update(index, field, event.target.value)} /></label>)}
          <label><span>Template</span><select value={item.template_id || ''} onChange={(event) => update(index, 'template_id', event.target.value)}><option value="">No template</option>{templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}</select></label>
          {['seller_to_forwarder_cost', 'target_sale_price', 'sale_price', 'selling_fees'].map((field) => <label key={field}><span>{field === 'selling_fees' ? 'Sale costs (commission + buyer shipping)' : field === 'seller_to_forwarder_cost' ? 'Shipping cost' : field.replaceAll('_', ' ')}</span><MoneyInput value={item[field] ?? ''} onValueChange={(value) => update(index, field, parseMoneyInput(value))} /></label>)}
          <label><span>Notes</span><textarea value={item.notes || ''} onChange={(event) => update(index, 'notes', event.target.value)} /></label>
        </div><fieldset><legend>Marketplaces</legend>{platformOptions.map((platform) => <label key={platform}><input type="checkbox" checked={getItemPlatforms(item).includes(platform)} onChange={() => update(index, 'platforms', getItemPlatforms(item).includes(platform) ? getItemPlatforms(item).filter((value) => value !== platform) : [...getItemPlatforms(item), platform])} />{platform}</label>)}</fieldset></details>
        <p>Goods {formatMoney(Number(goodsShares[index] || 0))} · Lot shipping {formatMoney(Number(shippingShares[index] || 0))} · Individual delivery {formatMoney(Number(item.seller_to_forwarder_cost || 0))} · Shipment fees {formatMoney(inboundShares[index] || 0)} · <strong>Final {formatMoney(Number(goodsShares[index] || 0) + Number(shippingShares[index] || 0) + Number(item.seller_to_forwarder_cost || 0) + Number(inboundShares[index] || 0))}</strong></p>
        <button type="button" className="button button--ghost" disabled={items.length === 1} onClick={() => setItems((current) => current.filter((_, at) => at !== index))}>{item.id ? 'Remove sub-item' : 'Remove new item'}</button>
      </section>)}
      <button type="button" className="button button--ghost" onClick={() => setItems((current) => [...current, { name: '', quantity: 1, status: 'in_stock' }])}>+ Add sub-item</button>
    </fieldset>
    <label><span>Lot notes</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
    {error && <p role="alert">{error}</p>}
    <div className="form__actions"><button type="button" className="button button--ghost" disabled={busy} onClick={onCancel}>Cancel</button><button className="button button--primary" disabled={busy}>{busy ? 'Saving…' : 'Save lot and recalculate'}</button></div>
  </form>
}
