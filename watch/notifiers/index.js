// Notification channels behind one interface, so a new channel (email...) plugs in
// without touching the job.
//
// A notifier is { id, isEnabled(recipient), send(recipient, message) }:
//   recipient: { userId, settings (watch_settings row), pushSubscriptions: [...] }
//   message:   { type: 'listings', searchName, listings: [...], overflowCount }
//            | { type: 'test' }
//   send() resolves to { ok: boolean, error?: string } and never throws for an
//   ordinary delivery failure.
import webPush from 'web-push'
import { createTelegramNotifier } from './telegram.js'
import { createPushNotifier } from './push.js'

export { createTelegramNotifier, createPushNotifier }

export function createNotifiers(config, repo, { fetch = globalThis.fetch, log = console } = {}) {
  const notifiers = []
  if (config.telegram.botToken) {
    notifiers.push(
      createTelegramNotifier({
        botToken: config.telegram.botToken,
        appUrl: config.appUrl,
        fetch,
        log,
        // The seller blocked the bot or deleted the chat: stop trying.
        onChatUnreachable: (userId) => repo.disableTelegram(userId),
      }),
    )
  }
  if (config.push.publicKey && config.push.privateKey && config.push.subject) {
    notifiers.push(
      createPushNotifier({
        webPush,
        vapid: config.push,
        appUrl: config.appUrl,
        log,
        onSubscriptionExpired: (subscriptionId) => repo.deletePushSubscription(subscriptionId),
        onDelivered: (subscriptionId) => repo.markPushDelivered(subscriptionId),
      }),
    )
  }
  // Email will be added here once a sending service is configured.
  return notifiers
}

// Runs a notifier without letting an unexpected error escape.
export async function safeSend(notifier, recipient, message, log = console) {
  try {
    return await notifier.send(recipient, message)
  } catch (error) {
    log.error(`[watch] notifier=${notifier.id} user=${recipient.userId} unexpected error: ${error.message}`)
    return { ok: false, error: error.message }
  }
}
