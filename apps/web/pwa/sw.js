const siteCache = 'alchimie-navigation-__CMS_REVISION__';
const publishedSections = [/* cms-sections */];
const firstPaintImages = [/* first-paint-images */];
const offlineFiles = [
  ...publishedSections, '/catalog/', '/legal/', '/legal/it/',
  '/site-nav.css', '/site-nav.js', '/site-settings.js', '/legacy-route.js', '/alchimie-catalog.js', '/legal/legal.css', '/book.css', '/page-blocks.css',
  '/analytics/analytics.js', '/analytics/analytics.css', '/analytics/actions.js',
  '/assets/fonts/editorial.css', '/assets/fonts/bodoni-moda-latin.woff2',
  '/assets/fonts/libre-caslon-text-latin.woff2', '/assets/fonts/jost-latin.woff2',
  '/assets/fonts/bodoni-moda-italic-latin.woff2', '/assets/fonts/libre-caslon-text-italic-latin.woff2',
  '/assets/fonts/hanken-grotesk-latin.woff2',
  '/catalog/catalog.css', '/catalog/catalog.js', '/rich-text.mjs', '/assets/alchimie-monogram-black.png',
  './support.js', './alchimie-submissions.js', './request-modules.js', './alchimie-config.js',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(siteCache);
    // Refresh the offline edition when a release upgrades an existing installation.
    const reload = path => new Request(path, { cache: 'reload' });
    await cache.addAll(offlineFiles.map(reload));
    // A missing photograph must not prevent the offline pages from installing.
    await Promise.all([...new Set(firstPaintImages)].filter(path => !offlineFiles.includes(path))
      .map(path => cache.add(reload(path)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const previous = (await caches.keys()).filter(name => name !== siteCache &&
      (name.startsWith('alchimie-navigation-') || ['alchimie-v1','alchimie-phase-one-v1'].includes(name)));
    await Promise.all(previous.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname;
  const isEditorialImage = request.destination === 'image' &&
    (path.startsWith('/media/') || path.startsWith('/book/covers/'));
  const isAsset = path.startsWith('/assets/') || isEditorialImage;
  const isPage = request.mode === 'navigate';
  const isShell = offlineFiles.some(file => new URL(file, self.registration.scope).pathname === path);
  if (!isAsset && !isShell && !isPage) return;
  event.respondWith((async () => {
    const cache = await caches.open(siteCache);
    // Language and section are interpreted by the page after navigation.
    const key = isPage ? url.origin + path : request;
    try {
      const response = isPage ? await fetch(request, { cache: 'no-cache' }) : await fetch(request);
      if (response.ok && !response.redirected) {
        await cache.put(key, response.clone()).catch(() => {});
      } else if ((isPage || isEditorialImage) && [404, 410].includes(response.status)) {
        await cache.delete(key).catch(() => {});
      }
      return response;
    } catch {
      return await cache.match(key) || Response.error();
    }
  })());
});
