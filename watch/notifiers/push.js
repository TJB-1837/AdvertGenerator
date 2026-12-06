// Web Push channel: the browser shows the alert even when Adrafteo is closed
// (the service worker in public/sw.js displays it).
import { overflowText, priceLine, testMessage, watchPageUrl } from './format.js'

export function listingPayload(listing, searchName, now = Date.now()) {
  return {
    title: String(listing.title).slice(0, 120),
    body: `${priceLine(listing, now)} · ${searchName}`,
    image: listing.image_url || undefined,
    url: listing.item_url,
    tag: `watch-${listing.id ?? listing.ebay_item_id}`,
  }
}

export function createPushNotifier({ webPush, vapid, appUrl, log = console, onSubscriptionExpired = async () => {}, onDelivered = async () => {} }) {
  const options = {
    vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
    // A deal is worthless a day later; deliver fast or not at all.
    TTL: 6 * 3600,
    urgency: 'high',
  }

  async function deliver(subscription, payload) {
    try {
      await webPush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        JSON.stringify(payload),
        options,
      )
      return { ok: true }
    } catch (error) {
      // 404/410: the browser dropped this subscription (permission revoked, data cleared).
      if (error.statusCode === 404 || error.statusCode === 410) {
        await Promise.resolve(onSubscriptionExpired(subscription.id)).catch(() => {})
        return { ok: false, expired: true, error: 'Subscription expired' }
      }
      return { ok: false, error: error.body || error.message }
    }
  }

  return {
    id: 'push',
    isEnabled: (recipient) => Boolean(recipient.settings?.push_enabled && recipient.pushSubscriptions?.length),
    async send(recipient, message) {
      const payloads =
        message.type === 'test'
          ? [{ ...testMessage, url: watchPageUrl(appUrl), tag: 'watch-test' }]
          : [
              ...message.listings.map((listing) => listingPayload(listing, message.searchName)),
              ...(message.overflowCount > 0
                ? [{ title: 'More new eBay listings', body: overflowText(message.overflowCount, message.searchName), url: watchPageUrl(appUrl), tag: 'watch-overflow' }]
                : []),
            ]
      let delivered = 0
      let lastError = ''
      for (const subscription of recipient.pushSubscriptions) {
        let subscriptionOk = false
        for (const payload of payloads) {
          const result = await deliver(subscription, payload)
          if (result.ok) {
            delivered += 1
            subscriptionOk = true
          } else {
            lastError = result.error
            if (result.expired) break
          }
        }
        if (subscriptionOk) await Promise.resolve(onDelivered(subscription.id)).catch(() => {})
      }
      if (!delivered) {
        log.warn(`[watch] notifier=push user=${recipient.userId} nothing delivered: ${lastError}`)
        return { ok: false, error: lastError || 'No device accepted the notification.' }
      }
      return { ok: true }
    },
  }
}
