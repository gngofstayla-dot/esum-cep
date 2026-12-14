/* ESUM Cep: uygulama dosyalari telefonda saklanir -> internet olmasa da aninda acilir.
 * Yeni surum yayinlaninca SURUM degisir; telefon bir sonraki acilista kendini gunceller. */
var SURUM = 'esum-cep-2026.12.14.6';
var DOSYALAR = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SURUM).then(function (c) { return c.addAll(DOSYALAR.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== SURUM && k !== 'esum-cep-pdf'; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // panel istekleri onbellege girmez
  e.respondWith(caches.open(SURUM).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (r) {
      var ag = fetch(e.request).then(function (y) { if (y.ok) c.put(e.request, y.clone()); return y; }).catch(function () { return r; });
      return r || ag;
    });
  }));
});
