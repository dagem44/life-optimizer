// The only part of the app that runs when the app is closed. It exists so the day can
// reach him rather than waiting to be opened, which is the difference between a tool
// he remembers to use and one that actually runs his morning.
//
// It deliberately caches nothing. A stale copy of someone's life is worse than a
// loading spinner, and the app already works offline from its own storage.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let said = {};
  try { said = event.data ? event.data.json() : {}; } catch { said = { body: event.data && event.data.text() }; }
  const body = said.body || "Your day is waiting.";
  event.waitUntil(
    self.registration.showNotification(said.title || "Life Optimizer", {
      body,
      icon: "./icon.svg",
      badge: "./icon.svg",
      tag: said.tag || "day",
      // Replaces rather than stacks: three unread nudges is nagging, not help.
      renotify: Boolean(said.tag),
      data: { go: said.go || "./" },
      requireInteraction: false,
    }),
  );
});

// Opening the app it already has beats opening a second copy of it.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const go = new URL(event.notification.data?.go || "./", self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const w of windows) {
        if (w.url.startsWith(self.registration.scope) && "focus" in w) return w.focus();
      }
      return self.clients.openWindow(go);
    }),
  );
});
