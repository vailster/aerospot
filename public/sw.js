// Service worker: offline app shell.
// Same-origin files: stale-while-revalidate (instant load, refreshed in the background).
// Map tiles: cache-first with a size cap, so recently viewed areas work with poor signal.
// Weather and traffic APIs, including the site's own /api proxy: always network
// (never show stale live data as current).

const VERSION = 'v3';
const SHELL = `aerospot-shell-${VERSION}`;
const TILES = 'aerospot-tiles';
const MAX_TILES = 400;

const SHELL_FILES = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/main.js', 'js/data.js', 'js/ops.js', 'js/time.js', 'js/sun.js', 'js/weather.js',
  'js/traffic.js', 'js/urlstate.js', 'js/icons.js', 'vendor/icons.js',
  'vendor/leaflet-1.9.4/leaflet.js', 'vendor/leaflet-1.9.4/leaflet.css',
  'icons/icon.svg', 'icons/icon-192.png',
  'img/myrtle_avenue.webp', 'img/gatwick_field.webp', 'img/royal_docks.webp', 'img/biggin_hill.webp',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('aerospot-shell-') && k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trimTiles() {
  const cache = await caches.open(TILES);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin && !url.pathname.startsWith('/api/')) {
    event.respondWith(caches.open(SHELL).then(async cache => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req).then(res => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => cached);
      return cached || network;
    }));
    return;
  }

  if (url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(caches.open(TILES).then(async cache => {
      const cached = await cache.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok) { cache.put(req, res.clone()); trimTiles(); }
      return res;
    }));
  }
});
