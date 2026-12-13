const CACHE_NAME = 'zhanguoce-web-v6';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/portraits.png',
  './assets/title.png',
  './assets/map_base.png',
  './assets/map_mask.png',
  './assets/scene_1.png',
  './assets/scene_2.png',
  './assets/battle_tiles.png',
  './assets/battle_tiles_winter.png',
  './assets/battle_flags.png',
  './assets/clash_banners.png',
  './assets/events_sheet.png',
  './assets/battle_clash.png',
  './assets/prisoner.png',
  './assets/defeat.png',
  './assets/execute.png',
  './assets/music.json',
  './assets/ending_1.png',
  './assets/ending_2.png',
  './assets/ending_3.png',
  './assets/ending_4.png',
  './assets/ending_5.png',
  './assets/ending_6.png',
  './assets/ending_7.png',
  './assets/ending_8.png',
  './assets/ending_9.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation: network-first fallback to cached index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', clone));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Static assets: cache-first with background refresh
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
