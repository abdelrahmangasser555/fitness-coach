/* Fitness Coach service worker: offline shell, push notifications, notification click routing. */
const VERSION = '__VERSION__'
const PRECACHE = /*__PRECACHE__*/[]
const CACHE = 'fc-' + VERSION

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', ...PRECACHE]).catch(() => {})).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('fc-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/.herenow/')) return
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put('./', c)); return r }).catch(() => caches.match('./')))
    return
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok && (url.pathname.includes('/assets/') || url.pathname.includes('/icons/'))) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)) }
    return r
  })))
})

self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: 'Fitness Coach', body: e.data && e.data.text() } }
  // FCM data messages nest the payload under `data`. A raw Web Push payload is flat.
  const p = d.notification || d.data || d
  const title = p.title || d.title || 'Fitness Coach'
  const url = p.url || d.fcmOptions && d.fcmOptions.link || d.url || '#/today'
  e.waitUntil(onScreen(url).then((here) => here ? undefined : self.registration.showNotification(title, {
    body: p.body || d.body || '',
    icon: p.icon || d.icon || 'icons/n-today.png',
    badge: 'icons/badge-96.png',
    image: p.image || d.image,
    tag: p.tag || d.tag || url || 'fc',
    renotify: true,
    data: { url },
    actions: d.actions || [],
  })))
})

// "#/dm?c=FC-AB12-…" → "FCAB12…" (the chat a URL points at), or null
function chatOf(u) {
  const m = /#\/dm\?(?:.*&)?c=([^&]+)/.exec(u || '')
  try { return m ? decodeURIComponent(m[1]).replace(/[^A-Za-z0-9]/g, '').toUpperCase() : null } catch { return null }
}
// The screen each window reports (hash routes don't update Client.url), by client id.
const screens = new Map()
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'screen' && e.source && e.source.id) screens.set(e.source.id, String(e.data.url || ''))
})
// A chat push while that very chat is open and visible on this device: nothing to show (it's on screen).
function onScreen(url) {
  const chat = chatOf(url)
  if (!chat) return Promise.resolve(false)
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((list) => list.some((c) => c.visibilityState === 'visible' && chatOf(screens.has(c.id) ? screens.get(c.id) : c.url) === chat))
    .catch(() => false)
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const target = (e.action && e.notification.data && e.notification.data[e.action]) || (e.notification.data && e.notification.data.url) || '#/today'
  const full = new URL(self.registration.scope).href.replace(/#.*$/, '') + target.replace(/^\.?\/?/, '')
  // open the app right on that screen (a message opens its chat): reuse an open window, else open one
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const c = list.find((x) => x.visibilityState === 'visible') || list[0]
    if (c) { c.postMessage({ type: 'open', url: target }); return 'focus' in c ? c.focus() : undefined }
    return self.clients.openWindow(full)
  }))
})
