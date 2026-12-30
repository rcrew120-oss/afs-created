// Ambil dari internet dulu; kalau offline pakai salinan tersimpan.
const C = 'afs-v1';
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'index.html', 'core.js', 'app.js', 'intro.mp4', 'icon.png', 'manifest.json']))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.headers.has('range')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.status === 200) { const s = r.clone(); caches.open(C).then(c => c.put(e.request, s)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
