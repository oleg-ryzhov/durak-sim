// Network first, so a new version shows up at once; the saved copy is used when offline.
const CACHE = "durak-v1";
const FILES = ["./", "manifest.webmanifest", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  url.search = ""; // invite links (?join=1234) are the same page
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request);
      if (res.ok) e.waitUntil(cache.put(url.href, res.clone()));
      return res;
    } catch (err) {
      const saved = await cache.match(url.href) || (e.request.mode === "navigate" && await cache.match("./"));
      if (saved) return saved;
      throw err;
    }
  })());
});
