// Adrafteo service worker: shows eBay Watch push notifications, even when no
// Adrafteo tab is open, and opens the listing when one is tapped.
// It does not cache pages: the site works exactly as without it.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Adrafteo', {
      body: data.body || '',
      icon: '/logo-adrafteo-plume-noire.png',
      image: data.image,
      tag: data.tag,
      data: { url: data.url || '/app?view=watch' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/app?view=watch', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url === url)
      return open ? open.focus() : self.clients.openWindow(url)
    }),
  )
})
