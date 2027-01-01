// Service worker used ONLY by the game-challenge harness: serves our weblood-backed
// three-compat shim in place of the real three.js module URL, so the vendored game
// runs byte-identical to upstream.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = e.request.url;
  const p = new URL(u).pathname;
  if (/^https:\/\/unpkg\.com\/three@[^/]+\/examples\/jsm\/libs\/stats\.module\.js/.test(u)) {
    e.respondWith(fetch('/games/cannon-fps/vendor/stats.module.js', { cache: 'no-store' }).then((r) => new Response(r.body, { headers: { 'Content-Type': 'application/javascript' } })));
    return;
  }
  if (/^https:\/\/unpkg\.com\/three@[^/]+\/build\/three\.module(\.min)?\.js/.test(u) || p.endsWith('/vendor/three.module.js') || p.endsWith('/vendor/three.module.min.js') || p === '/games/build/three.module.js') {
    e.respondWith(fetch('/games/three-compat/three.module.js', { cache: 'no-store' }).then((r) => new Response(r.body, {
      headers: { 'Content-Type': 'application/javascript' },
    })));
  }

// Turbo Tour registers its own ./sw.js (scope /games/turbo-tour/), which would replace this
// shim worker and bypass it. Neutralise that registration by injecting a guard into the
// game's HTML response (the game files stay byte-identical on disk).
  if (e.request.mode === 'navigate' && p.startsWith('/games/turbo-tour/') && p.endsWith('.html') || (e.request.mode === 'navigate' && p === '/games/turbo-tour/')) {
    e.respondWith(fetch(e.request).then((r) => r.text()).then((t) => new Response(t.replace(/<meta[^>]*http-equiv=["']Content-Security-Policy["'][^>]*>/gi, '').replace('</head>', '<script>(function(){try{var sw=navigator.serviceWorker;if(sw&&sw.register){var r=sw.register.bind(sw);sw.register=function(u,o){if(String(u).indexOf("sw-three.js")>=0)return r(u,o);return Promise.reject(new Error("shim SW only"));};}}catch(e){}})();</script></head>'), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })));
  }
});
