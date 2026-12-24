// Service worker: the app has to open on a court with no signal.
//
// Rules:
//   * the shell is cached on install, so a second visit opens offline;
//   * every same-origin static file the app has already loaded is cached as it goes, so the
//     module a coach used yesterday still opens today;
//   * API answers are NEVER cached. Stale attendance or a stale invoice balance would be worse
//     than an honest "no connection": the request goes to the network, and when there is no
//     network the worker answers 503 so the app can queue the write instead of showing fake data.

const CACHE = 'pt-shell-v1';
const SHELL = [
  '/app.html',
  '/app/shell.js',
  '/app/offline.js',
  '/app/shell.css',
  '/manifest.webmanifest',
  '/assets/css/tokens.css',
  '/assets/css/base.css',
  '/assets/css/components.css',
  '/assets/css/app.css',
  '/assets/img/logo.png',
  '/assets/img/icon-192.png',
  '/assets/img/icon-512.png',
  '/assets/css/arabic.css',
  '/assets/fonts/cairo-400-arabic.woff2',
  '/assets/fonts/cairo-500-arabic.woff2',
  '/assets/fonts/cairo-600-arabic.woff2',
  '/assets/fonts/cairo-800-arabic.woff2',
  '/assets/fonts/cairo-900-arabic.woff2',
  '/assets/fonts/cairo-400-latin.woff2',
  '/assets/fonts/cairo-600-latin.woff2',
  '/assets/fonts/cairo-900-latin.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // One missing file must not fail the whole install.
    await Promise.all(SHELL.map((url) => cache.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

function offlineAnswer() {
  return new Response(JSON.stringify({ error: 'offline', message: 'no connection' }), {
    status: 503,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Data: network only, never a cached answer.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request).catch(offlineAnswer));
    return;
  }

  // A page load: the network when it answers, the cached shell when it does not.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        const cache = await caches.open(CACHE);
        return (await cache.match('/app.html')) || offlineAnswer();
      }
    })());
    return;
  }

  // Everything else: cache first, then network, and keep a copy.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') cache.put(request, response.clone());
      return response;
    } catch {
      return offlineAnswer();
    }
  })());
});
