// Vercel Function receiving the Adrafteo Telegram bot's messages (account linking).
// Register it once with: node --env-file=.env scripts/telegram-set-webhook.mjs
import { readWatchConfig } from '../watch/config.js'
import { handleTelegramWebhook } from '../watch/http.js'
import { createServiceClient, createWatchRepository } from '../watch/repository.js'

export default {
  fetch(request) {
    const config = readWatchConfig()
    const repo = config.supabaseServiceRoleKey ? createWatchRepository(createServiceClient(config)) : null
    return handleTelegramWebhook(request, { config, repo })
  },
}
