// Keeps the app working offline. Bump CACHE when the files change.
const CACHE = 'workout-v26';
const FILES = ['./', 'index.html', 'app.js', 'plan.js', 'muscles.js', 'report.js', 'catalog.js', 'library.js', 'sound.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png', 'body-front.webp', 'body-back.webp', 'shade-front.webp', 'shade-back.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // sheet traffic goes straight to the network
  // Network first, so updates arrive when online; cache when offline.
  // no-cache: always ask GitHub for the newest file, never the phone's stored copy.
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(res => {
    if (!res.ok) throw new Error('bad response');
    const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
