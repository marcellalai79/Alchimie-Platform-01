// Installed copies of the previous public PWA update at this same URL.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith('alchimie-navigation-') || ['alchimie-v1', 'alchimie-phase-one-v1'].includes(key))
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
