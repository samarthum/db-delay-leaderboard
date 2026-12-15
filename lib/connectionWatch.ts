import { useEffect, useState } from "react";
import { route, type Lang } from "./i18n";
import { isSaved, onSavedChange } from "./saved";
import { liveStation } from "./liveChange";

const KEY = "zm-watch-v1";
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
  device: "on" | "off" | "blocked";
  sent?: string;
};

export function watchHref(w: Watch) {
  return route(w.lang, "change") + "?" + new URLSearchParams({ t: w.a, at: w.station, n: w.b });
}

export function readWatch(): Watch | null {
  try {
    const w: Watch | null = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    if (!w) return null;
    if ((w.lang === "de" || w.lang === "en") && w.expires > Date.now() &&
        w.expires <= Date.now() + 6 * 3600000 && liveStation(w.station) && liveStation(w.to) &&
        isSaved(w.lang, watchHref(w))) return w;
    clearNotification(w);
    sessionStorage.removeItem(KEY);
  } catch { /* Storage is optional. */ }
  return null;
}

function clearNotification(w: Watch) {
  if (w.device !== "on" || !w.sent || !("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.getRegistration(workerPath).then(async reg => {
    if (!reg) return;
    for (const note of await reg.getNotifications({tag:"connection-" + w.expires})) note.close();
  }).catch(() => undefined);
}

export function setWatch(w: Watch | null) {
  try {
    if (w) sessionStorage.setItem(KEY, JSON.stringify(w));
    else {
      const current = readWatch();
      if (current) clearNotification(current);
      sessionStorage.removeItem(KEY);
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
