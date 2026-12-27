const APP_CACHE = 'workout-tracker-shell-v6';
const DATA_3D_CACHE = 'workout-tracker-3d-v1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './icon512_rounded.png',
  './icon512_maskable.png',
  './clang_and_wobble.oga',
  './3d-data/catalog.json',
  './3d-data/skins/male.jpg',
  './3d-data/skins/female.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== APP_CACHE && key !== DATA_3D_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first for 3D binary assets, skins, rigs, and equipment
  if (url.pathname.includes('/3d-data/')) {
    event.respondWith(
      caches.open(DATA_3D_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok && !(response.headers.get('content-type') ?? '').includes('text/html')) {
          cache.put(request, response.clone());
        }
        return response;
      })
    );
    return;
  }

  // Navigation & app shell: network-first with cache fallback for offline reloads
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(APP_CACHE).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // Static assets (JS, CSS, audio): stale-while-revalidate
  event.respondWith(
    caches.open(APP_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      const networkPromise = fetch(request)
        .then((response) => {
          if (response.ok) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => null);
      return cached || (await networkPromise) || new Response('Offline', { status: 503 });
    })
  );
});
