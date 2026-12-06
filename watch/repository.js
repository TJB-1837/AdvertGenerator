// Database access for the job, through a Supabase client created with the service
// role key. Only server code (api/, scripts/) may build this repository.
import { createClient } from '@supabase/supabase-js'

export function createServiceClient(config) {
  return createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

const unwrap = (context) => ({ data, error }) => {
  if (error) throw new Error(`${context}: ${error.message}`)
  return data
}

const todayUtc = (now = new Date()) => now.toISOString().slice(0, 10)

export function createWatchRepository(db) {
  return {
    async getApiState() {
      const data = await db.from('ebay_api_state').select('blocked_until, load_factor').eq('id', true).maybeSingle().then(unwrap('read API state'))
      return { blocked_until: data?.blocked_until ?? null, load_factor: Number(data?.load_factor ?? 1) }
    },

    setBlockedUntil: (date) =>
      db.from('ebay_api_state').update({ blocked_until: date.toISOString(), updated_at: new Date().toISOString() }).eq('id', true).then(unwrap('save rate limit')),

    saveLoadFactor: (loadFactor) =>
      db.from('ebay_api_state').update({ load_factor: loadFactor, updated_at: new Date().toISOString() }).eq('id', true).then(unwrap('save load factor')),

    async getUsageToday(now) {
      const data = await db.from('ebay_api_usage').select('calls').eq('day', todayUtc(now)).maybeSingle().then(unwrap('read usage'))
      return Number(data?.calls ?? 0)
    },

    recordCalls: (count = 1) => db.rpc('record_ebay_calls', { p_count: count }).then(unwrap('record eBay call')),

    plannedDailyCalls: () => db.rpc('watch_planned_daily_calls').then(unwrap('planned calls')),

    async claimDueSearches(limit, leaseSeconds) {
      return (await db.rpc('claim_due_watch_searches', { p_limit: limit, p_lease_seconds: leaseSeconds }).then(unwrap('claim searches'))) ?? []
    },

    async insertItems(search, status, rows) {
      return (
        (await db
          .rpc('insert_watch_items', { p_search_id: search.id, p_watch_since: search.watch_since, p_status: status, p_items: rows })
          .then(unwrap('insert listings'))) ?? []
      )
    },

    // Conditional on watch_since: if the seller changed the criteria during the run,
    // the reset they triggered wins over this run's result.
    completeSearch: (search, { baselineAt, lastCheckedAt, nextCheckAt }) =>
      db
        .from('watch_searches')
        .update({
          ...(baselineAt ? { baseline_at: baselineAt.toISOString() } : {}),
          last_checked_at: lastCheckedAt.toISOString(),
          next_check_at: nextCheckAt.toISOString(),
          last_error: null,
          consecutive_failures: 0,
        })
        .eq('id', search.id)
        .eq('watch_since', search.watch_since)
        .then(unwrap('save search result')),

    failSearch: (search, { error, failures, nextCheckAt }) =>
      db
        .from('watch_searches')
        .update({ last_error: String(error).slice(0, 300), consecutive_failures: failures, next_check_at: nextCheckAt.toISOString() })
        .eq('id', search.id)
        .eq('watch_since', search.watch_since)
        .then(unwrap('save search failure')),

    releaseSearches: (ids, at) =>
      ids.length
        ? db.from('watch_searches').update({ next_check_at: at.toISOString() }).in('id', ids).then(unwrap('release searches'))
        : Promise.resolve(),

    async pendingNotifications({ limit, maxAttempts, since }) {
      return (
        (await db
          .from('watch_items')
          .select('*, search:watch_searches(id, name, notify)')
          .eq('status', 'new')
          .is('notified_at', null)
          .lt('notify_attempts', maxAttempts)
          .gte('first_seen_at', since.toISOString())
          .order('first_seen_at')
          .limit(limit)
          .then(unwrap('read pending notifications'))) ?? []
      )
    },

    async getRecipients(userIds) {
      if (!userIds.length) return new Map()
      const [settings, subscriptions] = await Promise.all([
        db.from('watch_settings').select('*').in('user_id', userIds).then(unwrap('read settings')),
        db.from('watch_push_subscriptions').select('id, user_id, endpoint, p256dh, auth').in('user_id', userIds).then(unwrap('read push subscriptions')),
      ])
      return new Map(
        userIds.map((userId) => [
          userId,
          {
            userId,
            settings: settings.find((row) => row.user_id === userId) ?? null,
            pushSubscriptions: subscriptions.filter((row) => row.user_id === userId),
          },
        ]),
      )
    },

    finishNotifications: (handled, failed) =>
      handled.length || failed.length
        ? db.rpc('finish_watch_notifications', { p_handled: handled, p_failed: failed }).then(unwrap('save notification results'))
        : Promise.resolve(),

    disableTelegram: (userId) =>
      db.from('watch_settings').update({ telegram_enabled: false, telegram_chat_id: null, telegram_linked_at: null }).eq('user_id', userId).then(unwrap('disable Telegram')),

    deletePushSubscription: (id) => db.from('watch_push_subscriptions').delete().eq('id', id).then(unwrap('delete push subscription')),

    markPushDelivered: (id) =>
      db.from('watch_push_subscriptions').update({ last_success_at: new Date().toISOString() }).eq('id', id).then(unwrap('mark push delivered')),

    markTestSent: (userId) =>
      db.from('watch_settings').update({ last_test_notification_at: new Date().toISOString() }).eq('user_id', userId).then(unwrap('save test time')),

    linkTelegramChat: (code, chatId) => db.rpc('link_telegram_chat', { p_code: code, p_chat_id: chatId }).then(unwrap('link Telegram')),

    unlinkTelegramChat: (chatId) =>
      db.from('watch_settings').update({ telegram_enabled: false, telegram_chat_id: null, telegram_linked_at: null }).eq('telegram_chat_id', chatId).then(unwrap('unlink Telegram')),

    // The app token is shared by serverless instances so a cold start reuses it.
    tokenStore: {
      async load() {
        const data = await db.from('ebay_api_state').select('access_token, token_expires_at').eq('id', true).maybeSingle().then(unwrap('read token'))
        return data?.access_token ? { token: data.access_token, expiresAt: new Date(data.token_expires_at).getTime() } : null
      },
      save: (token) =>
        db
          .from('ebay_api_state')
          .update({ access_token: token.token, token_expires_at: new Date(token.expiresAt).toISOString(), updated_at: new Date().toISOString() })
          .eq('id', true)
          .then(unwrap('save token')),
    },
  }
}
