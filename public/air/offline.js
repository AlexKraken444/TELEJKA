const cache = "air-web-2";
const files = [
  "index.html",
  "air.webmanifest",
  "bundle.js",
  "icon.png",
  "large.png",
  "android.png",
  "message.mp3",
].map((f) => new URL(f, self.registration.scope).href);
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(cache)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(Promise.all([self.clients.claim(), caches.delete("air-web-1")])),
);
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !files.includes(e.request.url)) return;
  e.respondWith(
    fetch(e.request)
      .then(async (r) => {
        if (!r.ok) throw Error();
        const c = await caches.open(cache);
        await c.put(e.request, r.clone());
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
