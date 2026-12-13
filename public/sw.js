const CACHE = '__FLUYR_CACHE__'
const FILES = __FLUYR_PRECACHE__
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('fluyr-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/')))
    return
  }
  if (FILES.includes(url.pathname)) event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)))
})
self.addEventListener('push', event => {
  let payload
  try { payload = event.data.json() } catch { return }
  event.waitUntil(self.registration.showNotification(payload.title, {
    body:payload.body, icon:'/icon-192.png', badge:'/icon-192.png', tag:payload.id,
    data:{ url:payload.url,id:payload.id }, actions:[{ action:'complete',title:'Concluir' },{ action:'snooze',title:'Adiar 15 min' }],
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const data = event.notification.data
  if (!data) return
  const action = event.action || 'read'
  event.waitUntil((async () => {
    try {
      const result = await fetch('/api/notification',{ method:'POST',headers:{ 'Content-Type':'application/json' },body:JSON.stringify({ id:data.id,action,minutes:15 }) })
      if (result.ok && event.action) return
    } catch { /* The record remains accessible from the application. */ }
    const target = new URL(data.url,self.location.origin)
    if (target.origin !== self.location.origin) return
    const clients = await self.clients.matchAll({ type:'window',includeUncontrolled:true })
    if (clients.length) { await clients[0].navigate(target.href); await clients[0].focus() }
    else await self.clients.openWindow(target.href)
  })())
})
