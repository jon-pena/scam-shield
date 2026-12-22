// Caches the app's own files so it opens quickly. Scam checks always go to the server.
const CACHE = "scam-shield-v9";
const FILES = ["/", "/index.html", "/styles.css", "/owl.js", "/speak.js", "/app.js", "/icon.svg", "/icon-180.png", "/fonts/lexend.woff2", "/manifest.webmanifest"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))))
);
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).pathname.startsWith("/api/")) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
