// Muestra los avisos aunque la app esté cerrada. No guarda nada: las páginas siempre se piden a la red.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

self.addEventListener('push', e => {
  let n = {}
  try { n = e.data.json() } catch { /* sin datos: igual hay que mostrar algo, o el iPhone corta los avisos */ }
  e.waitUntil(self.registration.showNotification(n.title || 'Boni Day', {
    body: n.body || '', tag: n.id, icon: '/icon-512.png', data: { url: n.url || '/' }, lang: 'es-AR', vibrate: [200, 100, 200, 100, 400],
  }))
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || '/', self.location.origin)
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => new URL(c.url).pathname === url.pathname)
    if (!open) return self.clients.openWindow(url.href)
    if (url.hash) open.postMessage({ go: url.hash.slice(1) })
    await open.focus()
  })())
})
