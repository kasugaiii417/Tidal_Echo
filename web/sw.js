/* Tidal Echo — service worker (offline shell + Web Push).
   IMPORTANT: bump CACHE on every front-end change, or installed clients keep the
   old shell (the precached index.html won't refresh until the SW reinstalls). */
const AI_NAME = "Hannes";          // push-title fallback; keep in sync with index.html CONFIG.AI_NAME
const CACHE = "companion-v184-separated-user-images-and-likes";
const PRECACHE = [
  "./index.html",
  "./chat-light.webp", "./chat-harbor.webp",
  "./chat-light.jpg", "./chat-harbor.jpg",
  "./menu-light.webp", "./menu-harbor.webp",
  "./menu-light.jpg", "./menu-harbor.jpg",
  "./avatar-sea.png",
  "./send.mp3",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(PRECACHE.map(async (path) => {
        const url = new URL(path, self.registration.scope).href;
        const response = await fetch(url, { cache: "reload" });
        if (!response.ok) throw new Error(`Precache ${response.status}: ${path}`);
        await c.put(url, response);
      })))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.mode === "navigate") {
    // network-first for the page → an online reload always gets the latest index.html
    e.respondWith(fetch(e.request, { cache: "reload" }).catch(() => caches.match("./index.html")));
    return;
  }
  const precachedUrl = PRECACHE.some(path => new URL(path, self.registration.scope).href === url.href);
  // Cache only known shell assets. Caching every same-origin GET also captures
  // private uploads and tokenized URLs, and lets the runtime cache grow without limit.
  if (e.request.method === "GET" && url.origin === location.origin && precachedUrl) {
    e.respondWith(
      caches.match(e.request).then((r) => {
        if (r) return r;
        return fetch(e.request);
      })
    );
  }
});

// ── Web Push (VAPID) ──────────────────────────────
// Optional future notification hook; inference itself is handled in the page.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; }
  catch (_) { d = { body: (e.data && e.data.text && e.data.text()) || "" }; }
  const title = d.title || AI_NAME;                        // backend sends RELAY_AI_NAME as title
  const body  = d.body  || "你有一条新消息";
  const tag   = d.id ? ("companion-" + d.id) : "companion-msg";
  e.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      renotify: true,
      icon:  "./icon-192.png",
      badge: "./icon-192.png",
      vibrate: [80, 40, 80],
      data: { url: d.url || "./" },
    })
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(
    // matchAll only returns clients this SW controls (our own scope), so focus the first one.
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cls) => {
      for (const c of cls) {
        if ("focus" in c){ c.postMessage({ type: "backfill" }); return c.focus(); }
      }
      return self.clients.openWindow ? self.clients.openWindow(target) : null;
    })
  );
});
