// Guarda la app en el teléfono para que funcione sin internet.
var CACHE = "zur-mozos-v2";
var ARCHIVOS = ["./", "index.html", "styles.css", "app.js", "menu.js", "manifest.webmanifest",
  "img/logo.svg", "img/bg.jpg", "img/bg-main.jpg", "img/icon-192.png", "img/icon-512.png", "img/apple-touch-icon.png",
  "fonts/castle-t-bold.woff2", "fonts/clarendo.woff"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARCHIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (r) {
    var red = fetch(e.request).then(function (resp) {
      if (resp && resp.ok && new URL(e.request.url).origin === location.origin) {
        var copia = resp.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
      }
      return resp;
    }).catch(function () { return r; });
    return r || red;
  }));
});
