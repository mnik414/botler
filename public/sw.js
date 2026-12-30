/*! Botler PWA Service Worker — offline fallback + Web Push notifications */
const CACHE_NAME = "botler-pwa-v2";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [
  OFFLINE_URL,
  "/site.webmanifest",
  "/android-chrome-192x192.png",
  "/android-chrome-512x512.png",
  "/maskable-icon-512x512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  // Network-first for navigations with an offline fallback. API/static requests
  // are left untouched so auth and real-time state always come from the server.
  if (req.mode !== "navigate") return;
  event.respondWith(
    (async () => {
      try {
        // Existing installs may still launch legacy /app entries. Normalize them
        // to the current PWA entry so they always reach the role router.
        const u = new URL(req.url);
        if (u.origin === self.location.origin && u.pathname === "/app" && (!u.search || u.search === "?entry=pwa")) {
          u.search = "?entry=2";
          return await fetch(u.href, { credentials: "same-origin", redirect: "follow" });
        }
        return await fetch(req);
      } catch {
        try {
          const cache = await caches.open(CACHE_NAME);
          const cached = await cache.match(OFFLINE_URL);
          if (cached) return cached;
        } catch {}
        return new Response(
          "<!doctype html><html lang=\"fa\" dir=\"rtl\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><body style=\"font-family:Tahoma,sans-serif;text-align:center;padding:48px\"><h2>اتصال اینترنت برقرار نیست</h2><p>لطفاً اتصال خود را بررسی و دوباره تلاش کنید.</p></body></html>",
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
    })()
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    try { data = { body: event.data ? event.data.text() : "" }; } catch (err) { data = {}; }
  }
  const title = typeof data.title === "string" && data.title.trim() ? data.title.trim().slice(0, 160) : "باتلر";
  const body = typeof data.body === "string" ? data.body.slice(0, 500) : "";
  const url = typeof data.url === "string" && data.url ? data.url : "/app?entry=2";
  const tag = typeof data.tag === "string" && data.tag ? data.tag : "botler";
  const options = {
    body,
    icon: typeof data.icon === "string" && data.icon ? data.icon : "/android-chrome-192x192.png",
    badge: typeof data.badge === "string" && data.badge ? data.badge : "/favicon-48x48.png",
    dir: "rtl",
    lang: "fa",
    tag,
    renotify: true,
    vibrate: [180, 80, 180],
    timestamp: typeof data.timestamp === "number" ? data.timestamp : Date.now(),
    data: {
      url,
      kind: typeof data.kind === "string" ? data.kind : "operator_request",
      notificationId: typeof data.notificationId === "string" ? data.notificationId : "",
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  let targetPath = "/app?entry=2";
  try {
    const parsed = new URL(typeof data.url === "string" && data.url ? data.url : "/app?entry=2", self.location.origin);
    if (parsed.origin === self.location.origin) {
      targetPath = parsed.pathname + parsed.search + parsed.hash;
    }
  } catch (e) {
    targetPath = "/app?entry=2";
  }
  const targetUrl = new URL(targetPath, self.location.origin).href;
  event.waitUntil(
    (async () => {
      try {
        const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const client of windows) {
          let sameOrigin = false;
          try { sameOrigin = new URL(client.url).origin === self.location.origin; } catch (e) {}
          if (!sameOrigin) continue;
          try { await client.focus(); } catch (e) {}
          if ("navigate" in client) {
            try { await client.navigate(targetUrl); return; } catch (e) {}
          }
          return;
        }
        await self.clients.openWindow(targetUrl);
      } catch (e) {
        try { await self.clients.openWindow(targetUrl); } catch (err) {}
      }
    })()
  );
});

// If the browser rotates a push subscription, the page re-syncs it on next load.
self.addEventListener("pushsubscriptionchange", () => {});
