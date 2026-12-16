/*
 * Chanda Book service worker: makes the site installable as an app, loads
 * faster on repeat visits and shows an offline page instead of a browser
 * error. It never caches API data or the page itself (pages always come from
 * the network, so a new deploy is picked up at once); only the versioned
 * /assets/* files (their names change on every build), icons and the
 * offline page are kept.
 */
const CACHE = 'chanda-book-v1'
const OFFLINE = '/offline.html'
const PRECACHE = [OFFLINE, '/icons/icon-192.png', '/logo.svg', '/manifest.json']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// Old build files are never asked for again: keep the newest ones only.
const MAX_FILES = 120
async function trim(cache) {
  const keys = await cache.keys()
  const extra = keys.filter((k) => new URL(k.url).pathname.startsWith('/assets/')).slice(0, Math.max(0, keys.length - MAX_FILES))
  await Promise.all(extra.map((k) => cache.delete(k)))
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // API, Supabase, fonts: straight to the network

  // Pages: always the network (fresh after every deploy); the offline page when there is none.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)))
    return
  }

  // Build files never change under the same name: cache first.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE).then((c) => c.put(req, copy).then(() => trim(c)))
            }
            return res
          }),
      ),
    )
  }
  // Everything else (version.json, manifest, sw.js…) is left to the browser.
})

// ---------------------------------------------------------------- notifications
// The API sends {title, body, url, tag}, encrypted for this device only.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'Chanda Book'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: data.tag || undefined,
      renotify: !!data.tag,
      data: { url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/' },
    }),
  )
})

// Tapping a notification opens the page it is about, reusing an open app window.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const win = wins.find((w) => new URL(w.url).origin === self.location.origin)
      if (win) return win.focus().then((w) => (w || win).navigate(target)).catch(() => self.clients.openWindow(target))
      return self.clients.openWindow(target)
    }),
  )
})
