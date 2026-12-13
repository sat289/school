// =========================================================================
// Safe PWA Service Worker — Static Shell Only (Never Caches Private Data)
// =========================================================================
const CACHE_NAME = "swamy-school-static-v9";
const SAFE_STATIC_ASSETS = [
  "./",
  "./index.html",
  "./css/style.css",
  "./manifest.json",
  "./data/school-config.json",
  "./logos/default-logo.svg",
  "./logos/default-banner.svg",
  "./js/cloud-config.js",
  "./js/security.js",
  "./js/pwa.js",
  "./js/drawer.js",
  "./js/cloud.js",
  "./js/auth.js",
  "./js/index.js",
  "./js/marks-engine.js",
  "./js/attendance-engine.js"
];

function isSensitiveRequest(url) {
  const href = url.href;
  return (
    href.includes("firebaseio.com") ||
    href.includes("googleapis.com") ||
    href.includes("cloudfunctions.net") ||
    href.includes("api.github.com") ||
    href.includes("script.google.com") ||
    href.includes("/auth/") ||
    href.includes("admin.html") ||
    href.includes("/js/admin.js")
  );
}

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.allSettled(SAFE_STATIC_ASSETS.map(asset => cache.add(asset)))
    )
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (isSensitiveRequest(url)) return;
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith(".json")) {
    event.respondWith(
      fetch(event.request)
        .then(res => {
          if (res.ok && !url.pathname.includes("admin.html")) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(event.request).then(cached => cached || caches.match("./index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached => {
      const fetchPromise = fetch(event.request)
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
