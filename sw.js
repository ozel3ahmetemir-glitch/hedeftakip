const CACHE_NAME = 'hedeftakip-v5';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './i18n.js',
  './fx.js',
  './sync.js',
  './app.js',
  './manifest.json',
  './icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isFontRequest = url.hostname.includes('googleapis.com') || url.hostname.includes('gstatic.com');
  const isPinnedCdn = url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('@supabase/supabase-js@2.121.0');

  if (isSameOrigin) {
    // Uygulama dosyaları için Network-First (çevrimdışıysa önbellekten dön)
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  if (isFontRequest || isPinnedCdn) {
    // Font ve sabit sürümlü CDN kütüphanesi için Cache-First + CORS önbellekleme
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.status === 200 && (response.type === 'basic' || response.type === 'cors')) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        });
      })
    );
  }
});
