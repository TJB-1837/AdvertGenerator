// Telegram channel: a bot sends each new listing with its photo and a button.
import { overflowText, priceLine, testMessage, watchPageUrl } from './format.js'

const captionLimit = 1024

export function escapeHtml(text) {
  return String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function listingCaption(listing, searchName, now = Date.now()) {
  const header = `<b>New on eBay · ${escapeHtml(searchName)}</b>`
  const price = escapeHtml(priceLine(listing, now))
  const room = captionLimit - header.length - price.length - 10
  const title = escapeHtml(String(listing.title).slice(0, Math.max(40, room)))
  return `${header}\n${title}\n${price}`
}

export function createTelegramNotifier({ botToken, appUrl, fetch: fetchImpl = globalThis.fetch, log = console, onChatUnreachable = async () => {}, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  const call = async (method, payload, { retried = false } = {}) => {
    let body
    try {
      const response = await fetchImpl(`https://api.telegram.org/bot${botToken}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      })
      body = await response.json().catch(() => ({ ok: false, error_code: response.status, description: response.statusText }))
    } catch (error) {
      return { ok: false, code: 0, error: error.message }
    }
    if (body.ok) return { ok: true }
    const retryAfter = Number(body.parameters?.retry_after)
    if (body.error_code === 429 && !retried && retryAfter > 0 && retryAfter <= 5) {
      await sleep(retryAfter * 1000)
      return call(method, payload, { retried: true })
    }
    return { ok: false, code: body.error_code, error: body.description || 'Telegram error' }
  }

  const buttons = (listing) => ({
    inline_keyboard: [
      ...(listing ? [[{ text: 'View on eBay', url: listing.item_url }]] : []),
      [{ text: 'Open in Adrafteo', url: watchPageUrl(appUrl) }],
    ],
  })

  async function sendListing(chatId, listing, searchName) {
    const caption = listingCaption(listing, searchName)
    if (listing.image_url) {
      const photo = await call('sendPhoto', { chat_id: chatId, photo: listing.image_url, caption, parse_mode: 'HTML', reply_markup: buttons(listing) })
      // Telegram cannot always fetch the image: fall back to text instead of losing the alert.
      if (photo.ok || photo.code === 403) return photo
    }
    return call('sendMessage', { chat_id: chatId, text: caption, parse_mode: 'HTML', reply_markup: buttons(listing), link_preview_options: { is_disabled: true } })
  }

  return {
    id: 'telegram',
    isEnabled: (recipient) => Boolean(recipient.settings?.telegram_enabled && recipient.settings?.telegram_chat_id),
    async send(recipient, message) {
      const chatId = recipient.settings.telegram_chat_id
      const results = []
      if (message.type === 'test') {
        results.push(await call('sendMessage', { chat_id: chatId, text: `<b>${testMessage.title}</b>\n${testMessage.body}`, parse_mode: 'HTML', reply_markup: buttons(null) }))
      } else {
        for (const listing of message.listings) {
          const result = await sendListing(chatId, listing, message.searchName)
          results.push(result)
          if (result.code === 403) break
        }
        if (message.overflowCount > 0 && !results.some((result) => result.code === 403)) {
          results.push(await call('sendMessage', { chat_id: chatId, text: escapeHtml(overflowText(message.overflowCount, message.searchName)), parse_mode: 'HTML', reply_markup: buttons(null) }))
        }
      }
      const blocked = results.find((result) => result.code === 403)
      if (blocked) {
        log.warn(`[watch] notifier=telegram user=${recipient.userId} chat unreachable, Telegram turned off: ${blocked.error}`)
        await Promise.resolve(onChatUnreachable(recipient.userId)).catch(() => {})
      }
      const failed = results.filter((result) => !result.ok)
      if (failed.length) log.warn(`[watch] notifier=telegram user=${recipient.userId} ${failed.length}/${results.length} message(s) failed: ${failed[0].error}`)
      const ok = results.some((result) => result.ok)
      return ok ? { ok } : { ok, error: failed[0]?.error || 'Telegram did not accept the message.' }
    },
  }
}
