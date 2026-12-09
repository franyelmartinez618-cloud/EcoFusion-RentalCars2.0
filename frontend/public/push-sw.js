self.addEventListener("install", (event) => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
    let payload;
    try {
        payload = event.data ? event.data.json() : {};
    } catch {
        payload = { body: event.data?.text?.() || "" };
    }
    const title = String(payload.title || "Frankey RentalsCars").slice(0, 140);
    const body = String(payload.body || "Tienes una nueva actualización.").slice(0, 240);
    const target = typeof payload.url === "string" && payload.url.startsWith("/")
        ? payload.url
        : "/account?tab=notifications";
    event.waitUntil(self.registration.showNotification(title, {
        body,
        icon: "/frankey-logo-mark.webp",
        badge: "/frankey-logo-mark.webp",
        tag: "frankey-" + Date.now(),
        renotify: true,
        data: { url: target },
    }));
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const target = new URL(
        typeof event.notification.data?.url === "string" ? event.notification.data.url : "/account?tab=notifications",
        self.location.origin,
    );
    if (target.origin !== self.location.origin) target.pathname = "/account?tab=notifications";
    event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
        for (const client of clients) {
            if (client.url.startsWith(self.location.origin)) {
                await client.focus();
                if ("navigate" in client) await client.navigate(target.href);
                return;
            }
        }
        if (self.clients.openWindow) await self.clients.openWindow(target.href);
    }));
});
