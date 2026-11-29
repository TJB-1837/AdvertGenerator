import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { serverManagedItemFields, toLotItemDraft, withoutFields } from '../lib/inventory-drafts'

const emptyInventory = { items: [], lots: [], shipments: [], allocations: [] }

export { toDuplicateItemDraft } from '../lib/inventory-drafts'

export function useInventory(userId, reportError) {
  const [inventory, setInventory] = useState(emptyInventory)

  const applySnapshot = useCallback((data) => {
    setInventory({
      items: data?.items ?? [],
      lots: data?.lots ?? [],
      shipments: data?.shipments ?? [],
      allocations: data?.allocations ?? [],
    })
  }, [])

  useEffect(() => {
    if (!userId) {
      setInventory(emptyInventory)
      return undefined
    }
    let active = true
    supabase.rpc('inventory_workspace_snapshot').then(({ data, error }) => {
      if (!active) return
      if (error) reportError(error)
      else applySnapshot(data)
    })
    return () => {
      active = false
    }
  }, [userId, applySnapshot, reportError])

  const refresh = async () => {
    const { data, error } = await supabase.rpc('inventory_workspace_snapshot')
    if (error) {
      reportError(error)
      return false
    }
    applySnapshot(data)
    return true
  }

  // Throws on failure so the calling form can show the message next to its fields.
  const runRpc = async (name, parameters) => {
    const { data, error } = await supabase.rpc(name, parameters)
    if (error) throw error
    applySnapshot(data)
    return data ?? true
  }

  // Same as runRpc, for actions whose failure is shown in the page banner.
  const runReportedRpc = async (name, parameters) => {
    try {
      return await runRpc(name, parameters)
    } catch (error) {
      reportError(error)
      return false
    }
  }

  const saveItem = async (draft) => {
    if (!userId || !draft.name) return null
    const payload = withoutFields(draft, serverManagedItemFields)
    const query = draft.id
      ? supabase.from('inventory_items').update(payload).eq('id', draft.id).eq('user_id', userId)
      : supabase.from('inventory_items').insert({ ...payload, user_id: userId })
    const { data, error } = await query.select().single()
    if (error) {
      reportError(error)
      return null
    }
    await refresh()
    return data
  }

  const deleteItem = async (id) => {
    const { error } = await supabase.from('inventory_items').delete().eq('id', id).eq('user_id', userId)
    if (error) {
      reportError(error)
      return false
    }
    return refresh()
  }

  const createLot = ({ name, notes, lotFields, items }) => {
    if (!userId || !name || items.some((item) => !item.name)) return Promise.resolve(false)
    return runReportedRpc('create_inventory_lot', {
      draft: { lot: { ...lotFields, name, notes }, items },
    })
  }

  const duplicateLot = (lot, items) =>
    runReportedRpc('create_inventory_lot', {
      draft: {
        lot: {
          name: `${lot.name} (copy)`,
          notes: lot.notes,
          template_id: lot.template_id,
          status: lot.status,
          purchase_date: lot.purchase_date,
          seller_to_forwarder_cost: lot.seller_to_forwarder_cost,
          target_sale_price: lot.target_sale_price,
          sale_date: lot.sale_date,
          sale_price: lot.sale_price,
          selling_fees: lot.selling_fees,
        },
        // Keep the original order: it decides how lot shipping is split.
        items: [...items]
          .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
          .map(toLotItemDraft),
      },
    })

  const deleteLot = async (id) => {
    const { error } = await supabase.from('inventory_lots').delete().eq('id', id).eq('user_id', userId)
    if (error) {
      reportError(error)
      return false
    }
    // Deleting a lot cascades to its items and their shipment shares.
    return refresh()
  }

  return {
    ...inventory,
    saveItem,
    deleteItem,
    createLot,
    duplicateLot,
    deleteLot,
    updateLot: (draft) => runRpc('save_inventory_lot_items', { draft }),
    splitItem: (draft) => runRpc('split_inventory_item', draft),
    saveShipment: (draft) => runReportedRpc('save_inventory_shipment', { draft }),
    deleteShipment: (shipmentId) =>
      runReportedRpc('delete_inventory_shipment', { shipment_id: shipmentId }),
  }
}
