// Všetko network-first (nová verzia hneď po nasadení), cache je záloha pre offline.
const CACHE = 'vino-v5';
const SHELL = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'img/logo.svg', 'img/icon-192.png',
  ...['app', 'store', 'shop', 'recommend', 'delivery', 'b2b', 'orders', 'catalog', 'winery', 'demo', 'admin'].map((m) => `js/${m}.js`),
  'wineries/index.json',
  ...['pomfy', 'nova-hora'].flatMap((w) => ['Vina', 'Rozvoz', 'Odber', 'Nastavenia'].map((s) => `wineries/${w}/${s}.csv`))];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => {
    const c = list[0];
    return c ? c.navigate(url).then((w) => w?.focus()) : self.clients.openWindow(url);
  }));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin || url.hostname.endsWith('pomfy.sk')) {
    e.respondWith(fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request)));
  }
});
