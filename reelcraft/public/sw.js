// Works offline: pages come from the network first, versioned files from the cache.
const C = 'reelcraft-1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('reelcraft-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return
  const put = r => { if (r.ok) { const c = r.clone(); caches.open(C).then(k => k.put(e.request, c)) } return r }
  if (u.pathname.includes('/assets/')) e.respondWith(caches.match(e.request).then(h => h || fetch(e.request).then(put)))
  else e.respondWith(fetch(e.request).then(put).catch(() => caches.match(e.request, { ignoreSearch: true })))
})
// The page sends the files it is made of: keep those, drop the ones of older versions.
self.addEventListener('message', e => {
  if (!Array.isArray(e.data)) return
  const own = [...new Set(e.data)].filter(u => typeof u === 'string' && u.startsWith(self.registration.scope))
  e.waitUntil((async () => {
    const c = await caches.open(C)
    for (const r of await c.keys()) if (r.url.includes('/assets/') && !own.includes(r.url)) await c.delete(r)
    await Promise.all(own.map(async u => { if (!(await c.match(u))) { const r = await fetch(u).catch(() => null); if (r && r.ok) await c.put(u, r) } }))
  })())
})
