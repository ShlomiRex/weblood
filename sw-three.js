// Service worker used ONLY by the game-challenge harness: serves our weblood-backed
// three-compat shim in place of the real three.js module URL, so the vendored game
// runs byte-identical to upstream.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = e.request.url;
  const p = new URL(u).pathname;
  if (u.startsWith('https://unpkg.com/three@') || p.endsWith('/vendor/three.module.js') || p.endsWith('/vendor/three.module.min.js')) {
    e.respondWith(fetch('/games/three-compat/three.module.js', { cache: 'no-store' }).then((r) => new Response(r.body, {
      headers: { 'Content-Type': 'application/javascript' },
    })));
  }
});
