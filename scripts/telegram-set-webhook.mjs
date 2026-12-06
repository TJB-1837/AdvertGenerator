// Points the Telegram bot at the Adrafteo webhook (run once, and after changing
// TELEGRAM_WEBHOOK_SECRET or the domain):
//   node --env-file=.env scripts/telegram-set-webhook.mjs
import { assertConfig, readWatchConfig } from '../watch/config.js'

const config = readWatchConfig()
assertConfig(config, 'telegramWebhook')
const url = `${config.appUrl}/api/telegram-webhook`
const call = async (method, body) => {
  const response = await fetch(`https://api.telegram.org/bot${config.telegram.botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
  return response.json()
}

const result = await call('setWebhook', { url, secret_token: config.telegram.webhookSecret, allowed_updates: ['message'], drop_pending_updates: true })
if (!result.ok) {
  console.error(`setWebhook failed: ${result.description}`)
  process.exit(1)
}
await call('setMyCommands', { commands: [{ command: 'stop', description: 'Stop Adrafteo alerts in this chat' }] })
const info = await call('getWebhookInfo')
console.log(`Webhook set to ${info.result?.url}`)
if (info.result?.last_error_message) console.log(`Last delivery error reported by Telegram: ${info.result.last_error_message}`)
