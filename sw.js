const CACHE = 'builtfor-v6';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './vendor/html2canvas.min.js',
  './fonts/anton.woff2', './fonts/archivo.woff2', './fonts/jetbrains-mono.woff2',
  './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache Supabase API calls or third-party CDNs
  if (url.hostname.endsWith('supabase.co') || url.origin !== self.location.origin) {
    e.respondWith(fetch(req).catch(() => new Response(null, { status: 503 })));
    return;
  }

  // Network-first (bypassing stale HTTP cache) for HTML navigations so deploys reach returning users immediately
  const isHtml = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html');
  if (isHtml) {
    e.respondWith(
      fetch(req, { cache: 'no-cache' }).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req).then(cached => cached || caches.match('./index.html')))
    );
    return;
  }

  // Cache-first for static local assets (fonts, icons, vendor)
  e.respondWith(
    caches.match(req).then(cached => cached || fetch(req).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    }))
  );
});
