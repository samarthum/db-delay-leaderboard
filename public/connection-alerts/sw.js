// Narrow scope with no fetch handler. All data comes from a signed Web Push.
importScripts("./copy.js");
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("push", event => {
  const {a,b,lang,station,from,to,episode,option,expires,asOf} = event.data.json();
  if (expires <= Date.now() || !["de","en"].includes(lang)) return;
  const t = (key, vars) => self.PUSH_COPY[lang][key].replace(/\{(\w+)\}/g, (_, k) => vars[k]);
  const title = episode === "tight" ? t("watch.tight", {at:from}) : t("watch.cancel", {train:episode,at:from});
  const body = [a + " / " + b];
  if (option) {
    const when = option.ct || option.pt;
    body.push(t("watch.option", {train:option.train, to, time:when.slice(6,8) + ":" + when.slice(8)}));
    if (when.slice(0,6) > asOf.slice(0,6)) body.push(t("live.next.tomorrow"));
    if (option.plat) body.push(t(option.platChanged ? "live.platNew" : "live.plat", {p:option.plat}));
    body.push(t(option.ct ? "cx.alt.estimate" : "cx.alt.plan"));
  }
  const href = (lang === "de" ? "/de/umsteigen/" : "/change/") + "?" + new URLSearchParams({t:a,at:station,n:b});
  event.waitUntil(self.registration.showNotification(title, {
    body:body.join(" · "), tag:"connection-" + expires, icon:"/icons/icon-192.png", data:{href,to},
  }));
});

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
