
const CACHE = 'kb-shell-v1';

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const html = await (await fetch('/', { cache: 'reload' })).text();
  const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(m => m[1]);
  await cache.addAll(['/', ...assets]);
})()));

// Network first; the API and WebSocket are never cached.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  if (
    e.request.method !== 'GET' ||
    url.origin !== location.origin ||
    url.pathname.startsWith('/api')
  ) return;

  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(async () =>
      (await caches.match(e.request)) || caches.match('/')
    )
  );
});

// Receive and display push notifications.
self.addEventListener('push', event => {
  let data = {};

  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {
      title: 'Krikbuzz Live',
      body: event.data?.text() || 'A new match update is available.'
    };
  }

  event.waitUntil(
    self.registration.showNotification(
      data.title || 'Krikbuzz Live',
      {
        body: data.body || 'A new match update is available.',
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        data: {
          url: data.url || '/#live'
        }
      }
    )
  );
});

// Open the match when the notification is clicked.
self.addEventListener('notificationclick', event => {
  event.notification.close();

  const targetUrl = new URL(
    event.notification.data?.url || '/#live',
    self.location.origin
  ).href;

  event.waitUntil(
    clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    }).then(windowClients => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus().then(() => client.navigate(targetUrl));
        }
      }

      return clients.openWindow(targetUrl);
    })
  );
});
