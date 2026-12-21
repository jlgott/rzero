// Tiny offline cache: answer from the cache first, refresh the cache in the background.
// The Docker build replaces the word after "rzero-" with a hash of all the files, so every change gets a new cache.
const CACHE = "rzero-e0274795230b";
const FILES = ["./", "index.html", "style.css", "manifest.json",
  "js/core.js", "js/store.js", "js/files.js", "js/view.js", "js/main.js", "js/sync.js", "js/github.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // Requests to other sites (GitHub) must never be answered from the cache.
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(e.request);
    const fresh = fetch(e.request)
      .then((r) => { if (r.ok) cache.put(e.request, r.clone()); return r; })
      .catch(() => cached);
    return cached || fresh;
  }));
});
