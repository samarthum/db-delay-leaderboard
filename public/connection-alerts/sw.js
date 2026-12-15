// Narrow, notification-only scope. No fetch handler, caching or push subscription.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data.href, self.location.origin);
  if (url.origin !== self.location.origin || !["/change/", "/de/umsteigen/"].includes(url.pathname)) return;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const tab = tabs.find(client => client.url === url.href);
    if (tab) return tab.focus();
    url.hash = new URLSearchParams({stop:event.notification.data.to}).toString();
    return self.clients.openWindow(url.href);
  })());
});
