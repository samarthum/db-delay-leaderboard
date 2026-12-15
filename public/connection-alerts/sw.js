// Narrow scope with no fetch handler. All data comes from a signed Web Push.
importScripts("./copy.js");
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("push", event => {
  const data = event.data.json();
  const {a,b,lang,station,from,to,episode,option,expires,asOf} = data;
  if (expires <= Date.now() || !["de","en"].includes(lang)) return;
  const t = (key, vars) => self.PUSH_COPY[lang][key].replace(/\{(\w+)\}/g, (_, k) => vars[k]);
  const show = (title, body, href, tag = "connection-" + expires) => event.waitUntil(self.registration.showNotification(title, {
    body:body.join(" · "), tag, icon:"/icons/icon-192.png", data:{href,to,...(data.confirm && {confirm:true})},
    renotify:true,
  }));
  if (data.kind === "commute") {
    const {dir,confirm,train,usual,cancelled,time} = data;
    if (!["out","back"].includes(dir)) return;
    const path = (lang === "de" ? "/de/pendeln/" : "/commute/") + "#" + dir;
    const when = stamp => (stamp.slice(0,6) > asOf.slice(0,6) ? t("live.next.tomorrow") + " " : "") +
      stamp.slice(6,8) + ":" + stamp.slice(8);
    const title = confirm ? t("smart.confirm") : t(cancelled ? "smart.cancel" : "smart.late",{train,time});
    const body = confirm ? t("smart.trip",{from,to,time:usual}) : option
      ? t("smart.alt",{train:option.train,leave:when(option.leave),time:when(option.departure)})
      : t("smart.check",{to});
    return show(title,[body],path,"commute-"+dir);
  }
  if (data.kind === "train") {
    const {off,departure,canc,late,ct,plat,moved} = data;
    const clock = stamp => stamp.slice(6,8) + ":" + stamp.slice(8);
    const title = t(canc ? "depart.cancel" : "depart.at", {train:a,station});
    const body = [];
    if (!canc && plat && moved) body.push(t("live.platChanged",{p:plat}));
    if (!canc && late > 0 && ct) {
      body.push(t("live.lateAt",{n:late,time:clock(ct)}));
      if (ct.slice(0,6) > data.asOf.slice(0,6)) body.push(t("live.next.tomorrow"));
    }
    body.push(t("cx.alt.plan") + " " + clock(departure));
    if (!canc && plat && !moved) body.push(t("live.plat",{p:plat}));
    const path = (lang === "de" ? "/de/zug/" : "/train/") + a.toLowerCase().replace(" ","-") + "/";
    return show(title, body, path + (off ? "?" + new URLSearchParams({on:station,off}) : ""));
  }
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
  show(title, body, href);
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data.href, self.location.origin);
  const connection = ["/change/", "/de/umsteigen/"].includes(url.pathname);
  const train = /^\/(?:train|de\/zug)\/[a-z]+-\d{1,5}\/$/.test(url.pathname);
  const commute = ["/de/pendeln/","/commute/"].includes(url.pathname) && /^#(out|back)$/.test(url.hash) && !url.search;
  if (url.origin !== self.location.origin || !(connection || train || commute)) return;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (connection) url.hash = new URLSearchParams({stop:event.notification.data.to}).toString();
    const tab = tabs.find(client => client.url === url.href || (!commute && client.url === url.origin + url.pathname + url.search));
    if (tab) {
      try {
        await tab.focus();
        try { if (!event.notification.data.confirm) tab.postMessage("zm:push-focus"); } catch { /* Measurement is optional. */ }
        return;
      } catch { /* The tab may have closed since matchAll. */ }
    }
    // A cold page has no message listener yet. Consume this fixed marker on
    // first render, leaving the connection destination intact.
    if (commute) {
      if (!event.notification.data.confirm) url.hash += "&via=push";
      return self.clients.openWindow(url.href);
    }
    const hash = new URLSearchParams(url.hash.slice(1));
    hash.set("via", "push");
    url.hash = hash.toString();
    return self.clients.openWindow(url.href);
  })());
});
