// Gunbrew offline cache. Bump VERSION when this file's caching rules change.
const VERSION = 'v1'
const APP = `app-${VERSION}`
const DATA = `data-${VERSION}`
const IMAGES = 'card-images'
const MAX_IMAGES = 800
const SHELL = ['/', '/splash/mug.webp', '/splash/mug-front.webp', '/splash/saber.webp', '/splash/vfin.webp', '/logo-96.png']

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', e => {
  const keep = [APP, DATA, IMAGES]
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => !keep.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})

// keep the picture cache from growing forever
async function trim() {
  const c = await caches.open(IMAGES)
  const keys = await c.keys()
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_IMAGES))) await c.delete(k)
}

async function cacheFirst(req, name) {
  const c = await caches.open(name)
  const hit = await c.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok || res.type === 'opaque') { await c.put(req, res.clone()); if (name === IMAGES) trim() }
  return res
}

// answer from the phone straight away, then refresh in the background
async function staleWhileRevalidate(req, e) {
  const c = await caches.open(DATA)
  const hit = await c.match(req)
  const fresh = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res })
  if (hit) { e.waitUntil(fresh.catch(() => {})); return hit }
  return fresh
}

// pages: try the network first so a new version shows up, fall back to the saved copy offline
async function networkFirst(req) {
  const c = await caches.open(APP)
  try {
    const res = await fetch(req)
    if (res.ok) c.put('/', res.clone())
    return res
  } catch {
    return (await c.match('/')) ?? Response.error()
  }
}

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.hostname === 'img.deckodex.com') return e.respondWith(cacheFirst(req, IMAGES))
  if (url.origin !== self.location.origin) return // Supabase, exchange rates, etc.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/')) return
  if (req.mode === 'navigate') return e.respondWith(networkFirst(req))
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/splash/') || /\.(png|webmanifest)$/.test(url.pathname)) return e.respondWith(cacheFirst(req, APP))
  if (/^\/(cards|sets|meta)\.json$/.test(url.pathname)) return e.respondWith(staleWhileRevalidate(req, e))
})

// tapping a "your turn" notification brings back the game
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = new URL(e.notification.data?.url ?? '/battle', self.location.origin).href
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async list => {
    const there = list.find(c => c.url === url)
    if (there) return there.focus()
    if (list[0]) {
      const c = await list[0].focus()
      return c.navigate(url).catch(() => self.clients.openWindow(url))
    }
    return self.clients.openWindow(url)
  }))
})
