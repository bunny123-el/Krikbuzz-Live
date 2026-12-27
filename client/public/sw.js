const CACHE = 'krikbuzz-shell-v2';
const SHELL = ['/', '/manifest.webmanifest', '/icons/krikbuzz.svg'];
self.addEventListener('install', (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL))));
self.addEventListener('activate', (event) => event.waitUntil(
  caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith('krikbuzz-shell-') && key !== CACHE)
    .map((key) => caches.delete(key))))
    .then(() => self.clients.claim())
));
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (event.request.url.includes('/api/')) return;
  event.respondWith(caches.match(event.request).then((cached) => {
    if (cached) return cached;
    return fetch(event.request).then(async (response) => {
      if (response.ok && new URL(event.request.url).origin === self.location.origin) {
        const request = event.request.clone();
        const cache = await caches.open(CACHE);
        await cache.put(request, response.clone());
      }
      return response;
    }).catch((error) => {
      if (event.request.mode === 'navigate') return caches.match('/');
      throw error;
    });
  }));
});
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  event.waitUntil(self.registration.showNotification(data.title || 'Krikbuzz Live', {
    body: data.body || 'A wicket has fallen.',
    data: { url: data.url || '/match/demo' },
    tag: 'krikbuzz-wicket'
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data?.url || '/match/demo'));
});
