// Stackscan service worker: offline app shell + receiving images shared from other apps.
const VERSION = 'stackscan-v6';
const SHELL = ['./', 'index.html', 'css/app.css', 'css/motion.css', 'privacy.html', 'manifest.webmanifest', 'vendor/jspdf.umd.min.js', 'vendor/Sortable.min.js', 'js/boot.js', 'js/config.js', 'js/imaging.js', 'js/app.js', 'vendor/tesseract/tesseract.min.js', 'vendor/tesseract/worker.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/icon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k.startsWith('stackscan-v')).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      const form = await e.request.formData();
      const cache = await caches.open('stackscan-shared');
      let i = 0;
      for (const f of form.getAll('images').slice(0, 30)) {
        if (!(f instanceof File) || !/^image\//.test(f.type || 'image/') || f.size > 40 * 1024 * 1024) continue;
        await cache.put(new Request(`shared/${Date.now()}-${i++}-${encodeURIComponent(f.name || 'image.jpg')}`), new Response(f, { headers: { 'content-type': f.type || 'image/jpeg' } }));
      }
      return Response.redirect('./?shared=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET') return;
  // Fonts and the text reader: cache after first use so the app looks right offline
  if (['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net', 'tessdata.projectnaptha.com'].includes(url.hostname)) {
    e.respondWith(caches.open(VERSION + '-fonts').then(async c => {
      const hit = await c.match(e.request);
      const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // App files: network first (so updates arrive), cache when offline
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || caches.match('index.html')));
});
