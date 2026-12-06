// Browser side of Web Push: registers public/sw.js and subscribes this device.
export const pushPublicKey = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY || ''

export function getPushSupport() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported'
  }
  return pushPublicKey ? 'ready' : 'unconfigured'
}

function keyToBytes(base64) {
  const padded = `${base64}${'='.repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0))
}

export async function getDeviceSubscription() {
  if (getPushSupport() === 'unsupported') return null
  const registration = await navigator.serviceWorker.getRegistration('/')
  return (await registration?.pushManager.getSubscription()) ?? null
}

// Asks for permission if needed and returns { endpoint, keys: { p256dh, auth } }.
export async function subscribeDevice() {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error('Notifications are blocked for Adrafteo in this browser. Allow them in the site settings, then try again.')
  }
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  await navigator.serviceWorker.ready
  try {
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(pushPublicKey) }))
    return subscription.toJSON()
  } catch (error) {
    // Brave turns off the push service by default on desktop.
    throw new Error(
      `This browser refused push notifications (${error.message}). In Brave, turn on “Use Google services for push messaging” in Settings → Privacy and security, then try again.`,
    )
  }
}

export async function unsubscribeDevice() {
  const subscription = await getDeviceSubscription()
  if (subscription) await subscription.unsubscribe()
  return subscription?.endpoint ?? null
}
