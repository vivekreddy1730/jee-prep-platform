/* JEE Prep service worker: Web Push notifications + an offline fallback for pages already visited.
   The exam itself never depends on this file (answers are kept in localStorage by the exam engine). */
const CACHE = "jee-prep-v1";
const OFFLINE_URLS = ["/offline.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(OFFLINE_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Network first for page navigations; when offline, show the last copy or the offline page.
// API calls, exam pages and Supabase requests are never cached.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/exam") || url.pathname.startsWith("/api")) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        const cacheable = url.pathname === "/" || ["/progress", "/syllabus", "/timetable", "/errors", "/reports", "/library", "/results/"].some((p) => url.pathname.startsWith(p));
        if (res.ok && cacheable) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match("/offline.html"))),
  );
});

self.addEventListener("push", (event) => {
  let data = { title: "JEE Prep", body: "", link: "/" };
  try {
    data = { ...data, ...event.data.json() };
  } catch {
    if (event.data) data.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { link: data.link },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin) {
          w.navigate(link);
          return w.focus();
        }
      }
      return self.clients.openWindow(link);
    }),
  );
});
