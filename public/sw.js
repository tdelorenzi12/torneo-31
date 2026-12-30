// Muestra los avisos aunque la app esté cerrada. No guarda nada: las páginas siempre se piden a la red.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

// Al abrir la app sin conexión, algo mejor que la pantalla de error del navegador. Tener esto también habilita el botón de instalar.
const OFFLINE = '<!doctype html><html lang="es-AR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Boni Day</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;padding:24px;box-sizing:border-box;background:#5a2fd6;color:#fff;font:700 20px system-ui;text-align:center">No hay conexión.<button onclick="location.reload()" style="font:inherit;padding:14px 24px;border:0;border-radius:16px;background:#ffd12e;color:#2b1055">Probar de nuevo</button>'
self.addEventListener('fetch', e => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { 'content-type': 'text/html; charset=utf-8' } })))
})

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
