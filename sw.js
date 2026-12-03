const siteCache = 'alchimie-phase-one-v1';
const offlineFiles = [
  './', './Alchimie%20Offerings.dc.html', './Alchimie%20Earth%20to%20Heart.dc.html',
  './Alchimie%20Journey%20App.dc.html', './Alchimie%20Account.dc.html',
  './support.js', './alchimie-offers.js', './alchimie-submissions.js', './alchimie-config.js',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(siteCache);
    await cache.addAll(offlineFiles);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await caches.delete('alchimie-v1');
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname;
  const isAsset = path.startsWith('/assets/');
  const isPage = request.mode === 'navigate';
  const isShell = offlineFiles.some(file => new URL(file, self.registration.scope).pathname === path);
  if (!isAsset && !isShell && !isPage) return;
  event.respondWith((async () => {
    const cache = await caches.open(siteCache);
    // Language and section are interpreted by the page after navigation.
    const key = isPage ? url.origin + path : request;
    try {
      const response = await fetch(request);
      if (response.ok && !response.redirected) {
        await cache.put(key, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      return await cache.match(key) || Response.error();
    }
  })());
});
