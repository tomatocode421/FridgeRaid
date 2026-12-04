// Fridge Raid service worker.
// It keeps a copy of the whole app (screens, styles and every recipe) on your device,
// so after the first visit it works with no internet at all.
//
// How updates work: the app always opens instantly from the saved copy. While it's open
// (and only if there's internet), it quietly fetches fresh copies in the background, so the
// next time you open it you get any new recipes. Bump VERSION when files are renamed or removed.

const VERSION = 'v20';
const CACHE = 'fridge-raid-' + VERSION;

// BEGIN CORE FILES (tools/validate.ps1 checks every one of these exists)
const CORE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'css/clean.css',
  'css/site.css',
  'css/magazine.css',
  'css/refresh.css',
  'css/motion.css',
  'css/theme.css',
  'js/app.js',
  'js/data.js',
  'js/store.js',
  'js/search.js',
  'js/match.js',
  'js/format.js',
  'js/timers.js',
  'js/icons.js',
  'js/illustrate.js',
  'js/nutrition.js',
  'js/art.js',
  'data/vocab.json',
  'data/ingredients.json',
  'data/substitutes.json',
  'data/banned.json',
  'data/collections.json',
  'data/photos.json',
  'data/nutrition.json',
  'data/recipes/index.json',
  'icons/icon-192-v2.png',
  'icons/icon-512-v2.png',
  'icons/icon-maskable-512-v2.png',
  'icons/apple-touch-icon-v2.png',
  'icons/favicon-32-v2.png',
];
// END CORE FILES

const fresh = (url) => new Request(url, { cache: 'reload' }); // skip the browser's own short-term cache

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE.map(fresh));
    // every recipe file listed in the index, so the whole library is available offline
    const index = await (await fetch(fresh('data/recipes/index.json'))).json();
    await cache.addAll(index.files.map((f) => fresh('data/recipes/' + f)));
    // every recipe photo, so pictures show in flight mode too
    try {
      const photos = (await (await fetch(fresh('data/photos.json'))).json()).photos || {};
      await cache.addAll(Object.values(photos).map((p) => fresh(p.file)));
    } catch (e) { /* photos are a nice-to-have; the app still works without them */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('fridge-raid-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

async function refresh(request, cacheKey) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(cacheKey || request, response.clone());
    }
    return response;
  } catch (e) {
    return null; // offline: that's fine, we have the saved copy
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // the app never talks to other sites

  // Opening the app (or any of its screens): serve the saved page
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cached = await caches.match('index.html');
      const update = refresh(fresh('index.html'), 'index.html');
      if (cached) { event.waitUntil(update); return cached; }
      return (await update) || new Response('Fridge Raid is offline and not saved yet. Open it once with internet first.', { status: 503 });
    })());
    return;
  }

  // Everything else: saved copy first (instant, works offline), refreshed in the background
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    const update = refresh(req);
    if (cached) { event.waitUntil(update); return cached; }
    return (await update) || new Response('', { status: 504, statusText: 'Offline' });
  })());
});
