import test from 'node:test'
import assert from 'node:assert/strict'
import { createTelegramNotifier, escapeHtml, listingCaption } from '../watch/notifiers/telegram.js'
import { createPushNotifier, listingPayload } from '../watch/notifiers/push.js'
import { priceLine } from '../watch/notifiers/format.js'
import { challengeResponse, handleEbayAccountDeletion, handleTelegramUpdate, handleTelegramWebhook, handleTestNotification, handleWatchRun } from '../watch/http.js'
import { readWatchConfig } from '../watch/config.js'

const silent = { info() {}, warn() {}, error() {} }
const listing = { id: 'l1', ebay_item_id: 'v1|1|0', title: 'Halo <Mega> & Bloks', price: 25, currency: 'USD', shipping_cost: 8.5, image_url: 'https://i.ebayimg.com/1.jpg', item_url: 'https://www.ebay.com/itm/1', buying_options: ['FIXED_PRICE'] }
const recipient = { userId: 'u1', settings: { telegram_enabled: true, telegram_chat_id: '42', push_enabled: true }, pushSubscriptions: [{ id: 'sub1', endpoint: 'https://push.example/1', p256dh: 'k', auth: 'a' }] }

function telegramFetch(responses) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ method: String(url).split('/').pop(), body: JSON.parse(init.body) })
    const answer = responses.shift() ?? { ok: true }
    return new Response(JSON.stringify(answer), { status: answer.ok ? 200 : answer.error_code ?? 400 })
  }
  return { fetch, calls }
}

test('prices read naturally for fixed price and auctions', () => {
  assert.equal(priceLine(listing), '$25.00 + $8.50 shipping')
  assert.equal(priceLine({ ...listing, shipping_cost: 0 }), '$25.00 · free shipping')
  assert.equal(priceLine({ ...listing, shipping_cost: null }), '$25.00')
  const now = Date.parse('2026-12-06T10:00:00Z')
  assert.equal(priceLine({ ...listing, buying_options: ['AUCTION'], auction_end_at: '2026-12-06T12:30:00Z' }, now), 'Auction · $25.00 · 2 h 30 min left')
})

test('Telegram captions escape HTML', () => {
  assert.equal(escapeHtml('<b>&'), '&lt;b&gt;&amp;')
  const caption = listingCaption(listing, 'Halo & co')
  assert.match(caption, /New on eBay · Halo &amp; co/)
  assert.match(caption, /Halo &lt;Mega&gt; &amp; Bloks/)
})

test('Telegram sends a photo with buttons, then a summary for the overflow', async () => {
  const { fetch, calls } = telegramFetch([{ ok: true }, { ok: true }])
  const notifier = createTelegramNotifier({ botToken: 't', appUrl: 'https://adrafteo.com', fetch, log: silent })
  assert.equal(notifier.isEnabled(recipient), true)
  assert.equal(notifier.isEnabled({ settings: { telegram_enabled: true } }), false)
  const result = await notifier.send(recipient, { type: 'listings', searchName: 'Halo', listings: [listing], overflowCount: 3 })
  assert.deepEqual(result, { ok: true })
  assert.equal(calls[0].method, 'sendPhoto')
  assert.equal(calls[0].body.chat_id, '42')
  assert.equal(calls[0].body.photo, listing.image_url)
  assert.deepEqual(calls[0].body.reply_markup.inline_keyboard[0], [{ text: 'View on eBay', url: listing.item_url }])
  assert.equal(calls[1].method, 'sendMessage')
  assert.match(calls[1].body.text, /3 more new listings/)
})

test('Telegram falls back to text when the photo is refused, and turns itself off when blocked', async () => {
  const fallback = telegramFetch([{ ok: false, error_code: 400, description: 'wrong file' }, { ok: true }])
  const notifier = createTelegramNotifier({ botToken: 't', appUrl: 'https://adrafteo.com', fetch: fallback.fetch, log: silent })
  assert.equal((await notifier.send(recipient, { type: 'listings', searchName: 'Halo', listings: [listing], overflowCount: 0 })).ok, true)
  assert.deepEqual(fallback.calls.map((call) => call.method), ['sendPhoto', 'sendMessage'])

  const disabled = []
  const blocked = telegramFetch([{ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }])
  const blockedNotifier = createTelegramNotifier({ botToken: 't', appUrl: 'https://adrafteo.com', fetch: blocked.fetch, log: silent, onChatUnreachable: async (userId) => disabled.push(userId) })
  const result = await blockedNotifier.send(recipient, { type: 'listings', searchName: 'Halo', listings: [listing, listing], overflowCount: 2 })
  assert.equal(result.ok, false)
  assert.deepEqual(disabled, ['u1'])
  assert.equal(blocked.calls.length, 1, 'no further message once the bot is blocked')
})

test('Telegram waits and retries once on a short 429', async () => {
  const waits = []
  const { fetch, calls } = telegramFetch([{ ok: false, error_code: 429, parameters: { retry_after: 2 } }, { ok: true }])
  const notifier = createTelegramNotifier({ botToken: 't', appUrl: 'https://adrafteo.com', fetch, log: silent, sleep: async (ms) => waits.push(ms) })
  assert.equal((await notifier.send(recipient, { type: 'test' })).ok, true)
  assert.deepEqual(waits, [2000])
  assert.equal(calls.length, 2)
})

test('push sends one payload per listing to every device and drops expired subscriptions', async () => {
  const sent = []
  const expired = []
  const delivered = []
  const webPush = {
    sendNotification: async (subscription, payload) => {
      if (subscription.endpoint.endsWith('/gone')) throw Object.assign(new Error('Gone'), { statusCode: 410 })
      sent.push({ endpoint: subscription.endpoint, payload: JSON.parse(payload) })
    },
  }
  const notifier = createPushNotifier({ webPush, vapid: { subject: 'mailto:a@b.c', publicKey: 'p', privateKey: 'k' }, appUrl: 'https://adrafteo.com', log: silent, onSubscriptionExpired: async (id) => expired.push(id), onDelivered: async (id) => delivered.push(id) })
  const devices = { ...recipient, pushSubscriptions: [...recipient.pushSubscriptions, { id: 'sub2', endpoint: 'https://push.example/gone', p256dh: 'k', auth: 'a' }] }
  assert.equal(notifier.isEnabled(devices), true)
  assert.equal(notifier.isEnabled({ settings: { push_enabled: true }, pushSubscriptions: [] }), false)
  const result = await notifier.send(devices, { type: 'listings', searchName: 'Halo', listings: [listing], overflowCount: 1 })
  assert.equal(result.ok, true)
  assert.equal(sent.length, 2)
  assert.deepEqual(sent[0].payload, listingPayload(listing, 'Halo'))
  assert.equal(sent[0].payload.url, listing.item_url)
  assert.equal(sent[1].payload.url, 'https://adrafteo.com/app?view=watch')
  assert.deepEqual(expired, ['sub2'])
  assert.deepEqual(delivered, ['sub1'])
})

/* ---------- HTTP handlers ---------- */

const config = readWatchConfig({
  SUPABASE_URL: 'https://p.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
  WATCH_CRON_SECRET: 'cron-secret',
  EBAY_CLIENT_ID: 'id',
  EBAY_CLIENT_SECRET: 'secret',
  TELEGRAM_BOT_TOKEN: 'bot',
  TELEGRAM_WEBHOOK_SECRET: 'hook-secret',
  EBAY_DELETION_VERIFICATION_TOKEN: 'verification_token_1234567890_abcdef',
  EBAY_DELETION_ENDPOINT_URL: 'https://adrafteo.com/api/ebay-account-deletion',
})

test('the job endpoint requires the cron secret', async () => {
  let ran = 0
  const deps = { config, createRuntime: () => ({}), run: async () => (ran += 1, { checked: 0 }) }
  assert.equal((await handleWatchRun(new Request('https://x/api/watch-run', { method: 'POST' }), deps)).status, 401)
  assert.equal((await handleWatchRun(new Request('https://x/api/watch-run', { method: 'POST', headers: { Authorization: 'Bearer wrong' } }), deps)).status, 401)
  const ok = await handleWatchRun(new Request('https://x/api/watch-run', { method: 'POST', headers: { Authorization: 'Bearer cron-secret' } }), deps)
  assert.equal(ok.status, 200)
  assert.equal(ran, 1)

  const missing = await handleWatchRun(new Request('https://x/api/watch-run', { method: 'POST', headers: { Authorization: 'Bearer cron-secret' } }), { ...deps, config: { ...config, ebay: { ...config.ebay, clientSecret: '' } } })
  assert.equal(missing.status, 500)
  assert.deepEqual(await missing.json(), { error: 'not_configured', detail: 'Missing environment variables: EBAY_CLIENT_SECRET' })
})

test('Telegram linking: valid code links, unknown code explains, /stop unlinks', async () => {
  const replies = []
  const repo = { linkTelegramChat: async (code) => (code === 'a'.repeat(32) ? 'user-1' : null), unlinkTelegramChat: async (chatId) => replies.push(`unlink ${chatId}`) }
  const sendMessage = async (chatId, text) => replies.push(text)
  const message = (text) => ({ message: { text, chat: { id: 42, type: 'private' } } })
  assert.equal(await handleTelegramUpdate(message(`/start ${'a'.repeat(32)}`), { repo, sendMessage }), 'linked')
  assert.equal(await handleTelegramUpdate(message(`/start ${'b'.repeat(32)}`), { repo, sendMessage }), 'expired')
  assert.equal(await handleTelegramUpdate(message('/start'), { repo, sendMessage }), 'help')
  assert.equal(await handleTelegramUpdate(message('/stop'), { repo, sendMessage }), 'stopped')
  assert.equal(await handleTelegramUpdate({ message: { text: '/start x', chat: { id: 1, type: 'group' } } }, { repo, sendMessage }), 'ignored')
  assert.match(replies[0], /connected/)
  assert.ok(replies.includes('unlink 42'))
})

test('the Telegram webhook checks its secret header and always answers 200', async () => {
  const repo = { linkTelegramChat: async () => null, unlinkTelegramChat: async () => {} }
  const fetch = async () => new Response('{}')
  const request = (secret) => new Request('https://x/api/telegram-webhook', { method: 'POST', headers: secret ? { 'X-Telegram-Bot-Api-Secret-Token': secret } : {}, body: JSON.stringify({ message: { text: '/start', chat: { id: 1 } } }) })
  assert.equal((await handleTelegramWebhook(request(null), { config, repo, fetch })).status, 401)
  assert.equal((await handleTelegramWebhook(request('hook-secret'), { config, repo, fetch })).status, 200)
})

test('test notifications need a session, a configured channel and respect a cooldown', async () => {
  const sent = []
  const notifier = { id: 'telegram', isEnabled: (r) => Boolean(r.settings?.telegram_chat_id), send: async (r, message) => (sent.push(message), { ok: true }) }
  let settings = { telegram_chat_id: '42', telegram_enabled: true }
  const repo = { getRecipients: async (ids) => new Map([[ids[0], { userId: ids[0], settings, pushSubscriptions: [] }]]), markTestSent: async () => {} }
  const call = (channel, authenticate = async () => 'user-1') =>
    handleTestNotification(new Request('https://x', { method: 'POST', body: JSON.stringify({ channel }) }), { config, repo, notifiers: [notifier], authenticate, now: () => Date.parse('2026-12-06T10:00:00Z') })

  assert.equal((await call('telegram', async () => null)).status, 401)
  assert.equal((await call('email')).status, 400)
  assert.equal((await call('telegram')).status, 200)
  assert.deepEqual(sent, [{ type: 'test' }])
  settings = { ...settings, last_test_notification_at: '2026-12-06T09:59:55Z' }
  assert.equal((await call('telegram')).status, 429)
  settings = { telegram_chat_id: null }
  assert.equal((await call('telegram')).status, 400)
})

test('eBay account deletion: challenge hash and acknowledgement', async () => {
  const expected = challengeResponse('abc', config.ebay.deletionVerificationToken, config.ebay.deletionEndpointUrl)
  assert.match(expected, /^[0-9a-f]{64}$/)
  const challenge = await handleEbayAccountDeletion(new Request('https://adrafteo.com/api/ebay-account-deletion?challenge_code=abc'), { config })
  assert.deepEqual(await challenge.json(), { challengeResponse: expected })
  assert.equal(challenge.headers.get('content-type'), 'application/json')
  const notice = await handleEbayAccountDeletion(new Request('https://adrafteo.com/api/ebay-account-deletion', { method: 'POST', body: '{"metadata":{"topic":"MARKETPLACE_ACCOUNT_DELETION"}}' }), { config })
  assert.equal(notice.status, 204)
})
