// HTTP handlers behind the Vercel functions in api/. Each takes its dependencies as
// arguments so tests can call it with fakes.
import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { assertConfig, isAuthorizedCron, safeEqual } from './config.js'
import { runWatchCycle } from './job.js'
import { safeSend } from './notifiers/index.js'

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/* ---------- Job: POST /api/watch-run (Supabase pg_cron, every minute) ---------- */

export async function handleWatchRun(request, { config, createRuntime, run = runWatchCycle }) {
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'method_not_allowed' }, 405)
  if (!isAuthorizedCron(request, config.cronSecret)) return json({ error: 'unauthorized' }, 401)
  try {
    assertConfig(config, 'supabase', 'ebay')
  } catch (error) {
    console.error(`[watch] ${error.message}`)
    // Names only, never values, and only for a caller holding the cron secret.
    return json({ error: 'not_configured', detail: error.message }, 500)
  }
  const summary = await run(createRuntime(config))
  return json(summary)
}

/* ---------- Telegram bot webhook: POST /api/telegram-webhook ---------- */

const telegramReplies = {
  linked: '✅ Adrafteo is connected. New eBay listings from your Watch searches will arrive here. Send /stop to disconnect.',
  expired: 'This link has expired or was already used. In Adrafteo, open Watch → Notification settings → Connect Telegram to get a new one.',
  help: 'To receive eBay Watch alerts, open Adrafteo → Watch → Notification settings → Connect Telegram.',
  stopped: 'Disconnected. You will no longer receive Adrafteo alerts here.',
}

export async function handleTelegramUpdate(update, { repo, sendMessage }) {
  const message = update?.message
  const text = String(message?.text ?? '').trim()
  const chatId = message?.chat?.id
  if (!chatId || !text) return 'ignored'
  if (message.chat.type && message.chat.type !== 'private') return 'ignored'
  const [command, argument] = text.split(/\s+/, 2)
  const name = command.toLowerCase().replace(/@.*$/, '')
  if (name === '/start' && argument) {
    const valid = /^[0-9a-f]{32}$/.test(argument)
    const userId = valid ? await repo.linkTelegramChat(argument, String(chatId)) : null
    await sendMessage(chatId, userId ? telegramReplies.linked : telegramReplies.expired)
    return userId ? 'linked' : 'expired'
  }
  if (name === '/stop') {
    await repo.unlinkTelegramChat(String(chatId))
    await sendMessage(chatId, telegramReplies.stopped)
    return 'stopped'
  }
  await sendMessage(chatId, telegramReplies.help)
  return 'help'
}

export async function handleTelegramWebhook(request, { config, repo, fetch: fetchImpl = globalThis.fetch }) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  try {
    assertConfig(config, 'telegramWebhook', 'supabase')
  } catch (error) {
    console.error(`[watch] ${error.message}`)
    return json({ error: 'not_configured' }, 500)
  }
  // Telegram repeats the secret given to setWebhook in this header.
  if (!safeEqual(request.headers.get('x-telegram-bot-api-secret-token'), config.telegram.webhookSecret)) {
    return json({ error: 'unauthorized' }, 401)
  }
  const update = await request.json().catch(() => null)
  const sendMessage = async (chatId, text) => {
    await fetchImpl(`https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(8000),
    }).catch((error) => console.error(`[watch] Telegram reply failed: ${error.message}`))
  }
  try {
    const outcome = await handleTelegramUpdate(update, { repo, sendMessage })
    console.log(`[watch] telegram update ${outcome}`)
  } catch (error) {
    console.error(`[watch] telegram update failed: ${error.message}`)
  }
  // Always 200: otherwise Telegram retries the same update again and again.
  return json({ ok: true })
}

/* ---------- Test notification: POST /api/watch-test-notification ---------- */

export async function authenticateUser(request, config, makeClient = createClient) {
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '')?.[1]?.trim()
  if (!token) return null
  const client = makeClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await client.auth.getUser(token)
  return error ? null : (data?.user?.id ?? null)
}

const testCooldownMs = 15_000

export async function handleTestNotification(request, { config, repo, notifiers, authenticate = authenticateUser, now = () => Date.now() }) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  try {
    assertConfig(config, 'supabase', 'auth')
  } catch (error) {
    console.error(`[watch] ${error.message}`)
    return json({ error: 'This feature is not configured on the server yet.' }, 500)
  }
  const userId = await authenticate(request, config)
  if (!userId) return json({ error: 'Your session has expired. Please sign in again.' }, 401)
  const { channel } = await request.json().catch(() => ({}))
  const notifier = notifiers.find((entry) => entry.id === channel)
  if (!notifier) return json({ error: 'This notification channel is not configured on the server yet.' }, 400)

  const recipient = (await repo.getRecipients([userId])).get(userId)
  const lastTest = recipient?.settings?.last_test_notification_at
  if (lastTest && now() - new Date(lastTest).getTime() < testCooldownMs) {
    return json({ error: 'Wait a few seconds before sending another test.' }, 429)
  }
  if (!recipient?.settings || !notifier.isEnabled(recipient)) {
    const hint = channel === 'push' ? 'Turn on push notifications on this device first.' : 'Connect and turn on Telegram first.'
    return json({ error: hint }, 400)
  }
  await repo.markTestSent(userId)
  const result = await safeSend(notifier, recipient, { type: 'test' })
  console.log(`[watch] test notification user=${userId} channel=${channel} ok=${result.ok}`)
  return result.ok ? json({ ok: true }) : json({ error: `The test could not be delivered: ${result.error}` }, 502)
}

/* ---------- eBay Marketplace Account Deletion: /api/ebay-account-deletion ---------- */

// eBay checks the endpoint with a challenge, then POSTs a notice when an eBay member
// deletes their account. Adrafteo stores no eBay member data (only public listings),
// so a notice only needs to be acknowledged.
export function challengeResponse(challengeCode, verificationToken, endpointUrl) {
  return createHash('sha256').update(challengeCode).update(verificationToken).update(endpointUrl).digest('hex')
}

export async function handleEbayAccountDeletion(request, { config }) {
  try {
    assertConfig(config, 'ebayDeletion')
  } catch (error) {
    console.error(`[watch] ${error.message}`)
    return json({ error: 'not_configured' }, 500)
  }
  const url = new URL(request.url)
  if (request.method === 'GET') {
    const code = url.searchParams.get('challenge_code')
    if (!code) return json({ error: 'challenge_code is required' }, 400)
    return json({ challengeResponse: challengeResponse(code, config.ebay.deletionVerificationToken, config.ebay.deletionEndpointUrl) })
  }
  if (request.method === 'POST') {
    const notice = await request.json().catch(() => null)
    console.log(`[watch] eBay account deletion notice received topic=${notice?.metadata?.topic ?? 'unknown'} (no eBay member data stored)`)
    return new Response(null, { status: 204 })
  }
  return json({ error: 'method_not_allowed' }, 405)
}
