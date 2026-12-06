import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { toUserMessage } from '../lib/errors'

const feedStatuses = ['new', 'ignored', 'added']
const pollMs = 60_000
const emptyState = { searches: [], items: [], settings: null, status: null, devices: [] }

const unwrap = ({ data, error }) => {
  if (error) throw error
  return data
}

// eBay Watch data for the signed-in seller. Loaded with the workspace so the tab
// badge shows new listings, and refreshed every minute while the page is visible.
export function useWatch(userId) {
  const [state, setState] = useState(emptyState)
  const [loadError, setLoadError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const active = useRef(true)

  const loadFeed = useCallback(async () => {
    const [searches, items] = await Promise.all([
      supabase.from('watch_searches').select('*').order('created_at').then(unwrap),
      supabase.from('watch_items').select('*').in('status', feedStatuses).order('first_seen_at', { ascending: false }).limit(200).then(unwrap),
    ])
    if (active.current) setState((current) => ({ ...current, searches: searches ?? [], items: items ?? [] }))
  }, [])

  const loadAll = useCallback(async () => {
    try {
      const [settings, status, devices] = await Promise.all([
        supabase.rpc('ensure_watch_settings').then(unwrap),
        supabase.rpc('watch_status').then(unwrap),
        supabase.from('watch_push_subscriptions').select('id, endpoint, user_agent, created_at, last_success_at').then(unwrap),
        loadFeed(),
      ])
      if (!active.current) return
      setState((current) => ({ ...current, settings, status, devices: devices ?? [] }))
      setLoadError('')
    } catch (error) {
      // Kept on the Watch page: the other pages must not show a banner for it.
      if (active.current) setLoadError(toUserMessage(error))
    } finally {
      if (active.current) setLoaded(true)
    }
  }, [loadFeed])

  useEffect(() => {
    active.current = true
    if (!userId) {
      setState(emptyState)
      return undefined
    }
    loadAll()
    const refresh = () => {
      if (document.visibilityState === 'visible') loadFeed().catch(() => {})
    }
    const timer = window.setInterval(refresh, pollMs)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active.current = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [userId, loadAll, loadFeed])

  const patchItems = (ids, changes) =>
    setState((current) => ({ ...current, items: current.items.map((item) => (ids.includes(item.id) ? { ...item, ...changes } : item)) }))

  /* ---------- Searches (throw so forms can show the message) ---------- */

  const saveSearch = async (payload, id) => {
    const query = id
      ? supabase.from('watch_searches').update(payload).eq('id', id)
      : supabase.from('watch_searches').insert({ ...payload, user_id: userId })
    const saved = unwrap(await query.select().single())
    setState((current) => ({
      ...current,
      searches: id ? current.searches.map((search) => (search.id === id ? saved : search)) : [...current.searches, saved],
    }))
    return saved
  }

  const deleteSearch = async (id) => {
    unwrap(await supabase.from('watch_searches').delete().eq('id', id))
    setState((current) => ({
      ...current,
      searches: current.searches.filter((search) => search.id !== id),
      items: current.items.filter((item) => item.search_id !== id),
    }))
  }

  const refreshStatus = async () => {
    const status = unwrap(await supabase.rpc('watch_status'))
    setState((current) => ({ ...current, status }))
  }

  /* ---------- Feed ---------- */

  const setItemStatus = async (ids, status, inventoryItemId) => {
    const changes = { status, ...(inventoryItemId !== undefined ? { inventory_item_id: inventoryItemId } : {}) }
    unwrap(await supabase.from('watch_items').update(changes).in('id', ids))
    patchItems(ids, changes)
  }

  /* ---------- Settings and channels ---------- */

  const updateSettings = async (changes) => {
    const settings = unwrap(await supabase.from('watch_settings').update(changes).eq('user_id', userId).select().single())
    setState((current) => ({ ...current, settings }))
    return settings
  }

  // Stable: the Telegram panel polls with it while the seller is in Telegram.
  const reloadSettings = useCallback(async () => {
    const settings = unwrap(await supabase.rpc('ensure_watch_settings'))
    if (active.current) setState((current) => ({ ...current, settings }))
    return settings
  }, [])

  const createTelegramLink = async () => unwrap(await supabase.rpc('create_telegram_link_code'))

  const disconnectTelegram = async () => {
    unwrap(await supabase.rpc('disconnect_telegram'))
    return reloadSettings()
  }

  const loadDevices = async () => {
    const devices = unwrap(await supabase.from('watch_push_subscriptions').select('id, endpoint, user_agent, created_at, last_success_at'))
    setState((current) => ({ ...current, devices: devices ?? [] }))
  }

  const savePushSubscription = async (subscription) => {
    unwrap(
      await supabase.rpc('save_push_subscription', {
        p_endpoint: subscription.endpoint,
        p_p256dh: subscription.keys?.p256dh,
        p_auth: subscription.keys?.auth,
        p_user_agent: navigator.userAgent,
      }),
    )
    await loadDevices()
  }

  const removePushSubscription = async (endpoint) => {
    unwrap(await supabase.from('watch_push_subscriptions').delete().eq('endpoint', endpoint))
    await loadDevices()
  }

  const sendTestNotification = async (channel) => {
    const { data } = await supabase.auth.getSession()
    const response = await fetch('/api/watch-test-notification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify({ channel }),
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.error || 'The test notification could not be sent.')
  }

  return {
    ...state,
    loaded,
    loadError,
    newCount: state.items.filter((item) => item.status === 'new').length,
    reload: loadAll,
    saveSearch,
    deleteSearch,
    refreshStatus,
    setItemStatus,
    updateSettings,
    reloadSettings,
    createTelegramLink,
    disconnectTelegram,
    savePushSubscription,
    removePushSubscription,
    sendTestNotification,
  }
}
