import { useEffect, useState } from "react";
import { route, type Lang } from "./i18n";
import { isSaved, onSavedChange } from "./saved";
import { liveStation } from "./liveChange";

const KEY = "zm-watch-v1";
const PUSH = "zm-push-v1";
const EVENT = "zm:watch";

export type Watch = {
  lang: Lang;
  station: string;
  a: string;
  b: string;
  ta: number;
  tb: number;
  arrival: string;
  departure: string;
  to: string;
  expires: number;
  device: "on" | "off" | "blocked" | "push" | "failed";
  token?: string;
  walk?: number;
  sent?: string;
};

export function watchHref(w: Watch) {
  return route(w.lang, "change") + "?" + new URLSearchParams({ t: w.a, at: w.station, n: w.b });
}

export function readWatch(): Watch | null {
  try {
    for (const [storage, key] of [[localStorage, PUSH], [sessionStorage, KEY]] as const) {
      const w: Watch | null = JSON.parse(storage.getItem(key) ?? "null");
      if (!w) continue;
      if ((w.lang === "de" || w.lang === "en") && w.expires > Date.now() &&
          w.expires <= Date.now() + 6 * 3600000 && liveStation(w.station) && liveStation(w.to) &&
          isSaved(w.lang, watchHref(w))) return w;
      storage.removeItem(key);
      clearNotification(w);
    }
  } catch { /* Storage is optional. */ }
  return null;
}

function clearNotification(w: Watch) {
  if (w.token && w.expires > Date.now()) {
    void fetch("/api/push/", {
      method:"DELETE", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({token:w.token}), keepalive:true,
    }).catch(() => undefined);
  }
  if ((!w.token && (w.device !== "on" || !w.sent)) || !("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.getRegistration(workerPath).then(async reg => {
    if (!reg) return;
    if (w.token) {
      const sub = await reg.pushManager.getSubscription();
      if (sub && !localStorage.getItem(PUSH)) await sub.unsubscribe();
    }
    for (const note of await reg.getNotifications({tag:"connection-" + w.expires})) note.close();
  }).catch(() => undefined);
}

export function setWatch(w: Watch | null) {
  try {
    if (w) {
      if (localStorage.getItem(PUSH)) return false;
      if (w.device === "push") localStorage.setItem(PUSH, JSON.stringify(w));
      else sessionStorage.setItem(KEY, JSON.stringify(w));
    } else {
      const current = readWatch();
      if (current?.token) localStorage.removeItem(PUSH);
      else sessionStorage.removeItem(KEY);
      if (current) clearNotification(current);
    }
    window.dispatchEvent(new Event(EVENT));
    return true;
  } catch { return false; }
}

export function useWatch() {
  const [watch, update] = useState<Watch | null>(null);
  useEffect(() => {
    const sync = () => update(readWatch());
    sync();
    const unsubscribe = onSavedChange(sync);
    window.addEventListener(EVENT, sync);
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      unsubscribe();
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  useEffect(() => {
    if (!watch) return;
    const id = setTimeout(() => {
      if (!readWatch()) setWatch(null);
    }, Math.max(watch.expires - Date.now(), 0) + 10);
    return () => clearTimeout(id);
  }, [watch]);
  return watch;
}

export const workerPath = "/connection-alerts/sw.js";
export function supportsNotifications() {
  return window.isSecureContext && "Notification" in window && "serviceWorker" in navigator &&
    "ServiceWorkerRegistration" in window && "showNotification" in ServiceWorkerRegistration.prototype;
}

// Always called directly from the opt-in button, never from a saved item or a page load.
export async function enableNotifications() {
  try {
    if (await Notification.requestPermission() !== "granted") return false;
    const reg = await navigator.serviceWorker.register(workerPath);
    if (reg.active) return true;
    const worker = reg.installing ?? reg.waiting;
    if (!worker) return false;
    return await new Promise<boolean>(resolve => {
      const timer = setTimeout(() => resolve(false), 8000);
      const check = () => {
        if (worker.state !== "activated" && worker.state !== "redundant") return;
        clearTimeout(timer);
        worker.removeEventListener("statechange", check);
        resolve(worker.state === "activated");
      };
      worker.addEventListener("statechange", check);
      check();
    });
  } catch { return false; }
}

// Never request a subscription on page load. Only the explicit push opt-in
// reaches here, after the browser has granted permission for notifications.
export async function startPush(w: Watch, key: string, walk: number) {
  let sub: PushSubscription | null = null;
  try {
    const reg = await navigator.serviceWorker.getRegistration(workerPath);
    if (!reg || readWatch()) return false;
    const applicationServerKey = Uint8Array.from(atob(key.replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0));
    sub = await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey });
    const res = await fetch("/api/push/", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({a:w.a, b:w.b, station:w.station, to:w.to, lang:w.lang,
        arrival:w.arrival, departure:w.departure, walk, subscription:sub.toJSON()}),
      signal:AbortSignal.timeout(20000),
    });
    if (!res.ok) throw Error();
    const {token, expires} = await res.json();
    if (!/^[a-f0-9]{64}$/.test(token) || !Number.isFinite(expires)) throw Error();
    const confirmed: Watch = {...w, token, expires, walk, device:"push"};
    if (isSaved(w.lang, watchHref(w)) && setWatch(confirmed)) return true;
    clearNotification(confirmed);
  } catch {
    if (sub && !readWatch()?.token) await sub.unsubscribe().catch(() => undefined);
  }
  return false;
}
