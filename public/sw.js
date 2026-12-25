importScripts('/q.js');
const CACHE = 'hisaab-v2';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/q.js', '/manifest.webmanifest', '/logo.svg', '/icon-192.png'])));
});
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));

// App shell works offline: pages network-first (fallback to cached shell), assets and fonts cache-first.
self.addEventListener('fetch', (e) => {
  const r = e.request;
  const url = new URL(r.url);
  if (r.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.endsWith('.apk')) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); return res; })
      .catch(() => caches.match('/')));
    return;
  }
  e.respondWith(caches.match(r).then((hit) => {
    const net = fetch(r).then((res) => {
      // Never cache the HTML fallback page under a script's URL: that blanks the app.
      const html = res.headers.get('content-type')?.includes('text/html');
      if ((res.ok && !html) || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});

const tellPages = async (msg) => (await self.clients.matchAll()).forEach((c) => c.postMessage(msg));

// Background Sync: Android fires this when the network comes back, even if the app is closed.
self.addEventListener('sync', (e) => {
  if (e.tag !== 'flush') return;
  e.waitUntil(self.hq.flush().then(async (left) => {
    await tellPages('synced');
    if (left) throw new Error('retry later');
  }));
});

self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'Hisaab', {
      body: d.body, icon: '/icon-192.png', badge: '/badge.png', tag: d.tag, renotify: true, data: { url: d.url || '/' },
    }),
    tellPages('synced'),
  ]));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws[0];
    if (w) return w.navigate(url).then((c) => (c || w).focus());
    return self.clients.openWindow(url);
  }));
});
