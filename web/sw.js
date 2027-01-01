// Service worker: the app has to open on a court with no signal.
//
// Rules:
//   * the shell is cached on install, so a second visit opens offline;
//   * every same-origin static file the app has already loaded is cached as it goes, so the
//     module a coach used yesterday still opens today;
//   * API answers are NEVER cached. Stale attendance or a stale invoice balance would be worse
//     than an honest "no connection": the request goes to the network, and when there is no
//     network the worker answers 503 so the app can queue the write instead of showing fake data.

const CACHE = 'pt-shell-v35';
// Every entry is relative to this worker's own folder, so the same file works on the service that
// serves the app from its root and on the static copy that serves it from a repository subpath.
const SHELL = [
  'app.html',
  'app/shell.js',
  'app/offline.js',
  'app/direct.js',
  'app/shell.css',
  'manifest.webmanifest',
  'assets/css/tokens.css',
  'assets/css/base.css',
  'assets/css/components.css',
  'assets/css/app.css',
  'assets/img/logo.png',
  'assets/img/icon-192.png',
  'assets/img/icon-512.png',
  'assets/img/icon-512-maskable.png',
  'assets/img/brand/hoopmova-mark-loop.svg',
  'assets/css/arabic.css',
  // the same ?v= the stylesheet asks for, so a font file from an older build cannot answer here
  'assets/fonts/milan-display-black.woff2?v=5',
  'assets/fonts/almarai-400-arabic.woff2?v=5',
  'assets/fonts/almarai-700-arabic.woff2?v=5',
  'assets/fonts/almarai-800-arabic.woff2?v=5',
  'assets/fonts/almarai-400-latin.woff2?v=5',
  'assets/fonts/almarai-700-latin.woff2?v=5',
  'assets/fonts/russo-one-400.woff2?v=6',
  'assets/fonts/poppins-400.woff2?v=6',
  'assets/fonts/poppins-500.woff2?v=6',
  'assets/fonts/poppins-600.woff2?v=6',
  'assets/fonts/poppins-700.woff2?v=6',
  'assets/fonts/poppins-800.woff2?v=6',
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

// How long a page load waits for the server before the cached shell opens the app instead.
const WAKE_GRACE_MS = 6000;
// A shell file (js, css, the page itself) waits this long for the network before the cached copy opens
// the app. Short enough that a coach never watches a stuck loading screen, long enough that a working
// connection still delivers a new build on the first load.
const SHELL_GRACE_MS = 4000;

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
  //
  // A free server sleeps when it is idle and takes about a minute to wake, and a phone that opens
  // the app at that moment loses its first request. A GET is safe to send twice, so it is retried
  // once after a short pause - long enough for a waking server to answer, short enough that a coach
  // on a real dead zone still gets the honest "no connection" quickly. Writes are never retried
  // here: a second POST could book a payment twice.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch (err) {
        await new Promise((done) => setTimeout(done, 2000));
        try {
          return await fetch(request);
        } catch (err2) {
          return offlineAnswer();
        }
      }
    })());
    return;
  }

  // A page load: the network when it answers quickly, the cached shell when it does not.
  //
  // This is the fix for the phone that shows ERR_TIMED_OUT: a sleeping server can take a minute to
  // answer, and the browser gives up long before that. After WAKE_GRACE_MS the app opens from the
  // cache instead, and the request that is still in flight wakes the server behind it. The app then
  // shows «بنشغّل الخدمة…» while the API comes up (see wakeFetch in app/shell.js).
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const network = fetch(request, { cache: 'reload' });
      const cache = await caches.open(CACHE);
      const cached = await cache.match(new URL('app.html', self.location.href).href);
      if (!cached) return network.catch(offlineAnswer);
      const timer = new Promise((resolve) => setTimeout(() => resolve(null), WAKE_GRACE_MS));
      const first = await Promise.race([network.catch(() => null), timer]);
      if (first) return first;
      // the network request is left running on purpose: it is what wakes the server
      network.catch(() => {});
      return cached;
    })());
    return;
  }

  // The shell itself (html, js, css, manifest): network first, so a fixed build reaches the coach
  // on the next load instead of being pinned by the cache. The cache is the fallback when there is
  // no connection.
  const shellFile = /\.(?:html|js|mjs|css|webmanifest)$/.test(url.pathname);
  if (shellFile) {
    // Network first so a new build reaches the coach, but a waking server must not hold the boot
    // screen hostage: if the network has not answered within SHELL_GRACE_MS the copy already on the
    // device opens the app, and the response that arrives later still refreshes the cache.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      const network = fetch(request, { cache: 'reload' });
      if (!cached) {
        try {
          const response = await network;
          if (response && response.ok && response.type === 'basic') cache.put(request, response.clone());
          return response;
        } catch {
          return offlineAnswer();
        }
      }
      const timer = new Promise((resolve) => setTimeout(() => resolve(null), SHELL_GRACE_MS));
      const first = await Promise.race([network.catch(() => null), timer]);
      if (first) {
        if (first.ok && first.type === 'basic') cache.put(request, first.clone());
        return first;
      }
      network
        .then((response) => {
          if (response && response.ok && response.type === 'basic') cache.put(request, response.clone());
        })
        .catch(() => {});
      return cached;
    })());
    return;
  }

  // Fonts and images: cache first, they do not change under a version.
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
