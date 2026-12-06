// Service worker: makes the app open with no connection.
// vite.config.ts fills in VERSION and PRECACHE at build time and writes this
// out as dist/sw.js. Your books are not cached here: they live in IndexedDB.
const VERSION = '__VERSION__'
const PRECACHE = __PRECACHE__
const CACHE = `paperback-${VERSION}`
const RUNTIME = 'paperback-runtime' // fonts and anything else fetched later

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('paperback-') && k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return
  if (req.mode === 'navigate') event.respondWith(networkFirst(req))
  else event.respondWith(cacheFirst(req))
})

/** Pages: try the network briefly (to pick up new versions), fall back to the cache. */
async function networkFirst(req) {
  const cache = await caches.open(CACHE)
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
    ])
    if (res.ok) cache.put('./', res.clone())
    return res
  } catch {
    return (await cache.match('./')) || (await cache.match('index.html')) || Response.error()
  }
}

/** Files with hashed names never change, so the cache is always right. */
async function cacheFirst(req) {
  const hit = await caches.match(req, { ignoreSearch: true })
  if (hit) return hit
  const res = await fetch(req)
  const path = new URL(req.url).pathname
  // Book files (the featured book) are stored in IndexedDB; don't keep a second copy.
  if (res.ok && path.includes('/assets/') && !/\.(epub|txt|md|markdown|html?)$/.test(path)) {
    const runtime = await caches.open(RUNTIME)
    runtime.put(req, res.clone())
  }
  return res
}
