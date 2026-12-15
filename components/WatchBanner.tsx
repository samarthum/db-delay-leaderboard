"use client";

import { useEffect, useState } from "react";
import { makeT } from "@/lib/t";
import type { Lang } from "@/lib/i18n";
import { readSlow, WALK_FAST, WALK_SLOW } from "@/lib/connections";
import { clockOf } from "@/lib/liveClock";
import { liveStation, useLiveChange } from "@/lib/liveChange";
import { minutes, useAlternatives } from "@/lib/alternatives";
import { readWatch, setWatch, useWatch, watchHref, workerPath, type Watch } from "@/lib/connectionWatch";

// Keep one visible warning per episode. Losing the feed isn't a recovery.
function useNotification(w: Watch, episode: string | null, title: string, body: string, ready: boolean) {
  useEffect(() => {
    if (!ready || episode === null || w.device !== "on" || (w.sent ?? "") === episode) return;
    let cancelled = false;
    const current = () => !cancelled && readWatch()?.expires === w.expires;
    void (async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration(workerPath);
        if (!current()) return;
        if (!reg || Notification.permission !== "granted") throw Error();
        const tag = "connection-" + w.expires;
        if (episode) {
          await reg.showNotification(title, {
            body, tag, icon: "/icons/icon-192.png", data: {href:watchHref(w), to:w.to},
          });
        } else {
          for (const notification of await reg.getNotifications({tag})) notification.close();
        }
        if (current()) setWatch({...w, sent:episode});
      } catch {
        if (current()) setWatch({...w, device:"blocked"});
      }
    })();
    return () => { cancelled = true; };
  }, [w, episode, title, body, ready]);
}

function ActiveWatch({ w, lang }: { w:Watch; lang:Lang }) {
  const t = makeT(lang), at = liveStation(w.station)!;
  const [pace, setWalk] = useState(() => readSlow() ? WALK_SLOW : WALK_FAST);
  useEffect(() => {
    const sync = () => setWalk(readSlow() ? WALK_SLOW : WALK_FAST);
    window.addEventListener("gp:pace", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("gp:pace", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const walk = w.walk ?? pace;
  const background = w.device === "on";
  const { run, loading } = useLiveChange(at, w.a, w.ta, w.b, w.tb, background);
  // Don't carry an alarm over to another service or guess from a partial pair.
  const a = run?.a?.pt === w.arrival ? run.a : null;
  const b = run?.b?.pt === w.departure ? run.b : null;
  const matching = a && b && b.stops?.includes(w.to) ? run : null;
  const board = useAlternatives(matching, at, w.to, w.a, w.b, walk, background);
  const option = board?.options?.[0];
  const cancelled = a?.canc ? w.a : b?.canc ? w.b : null;
  const spare = a && b ? run?.spare : null;
  const episode = cancelled ?? (spare == null ? null : spare < walk ? "tight" : "");
  const title = cancelled ? t("watch.cancel", {train:cancelled, at}) :
    episode ? t("watch.tight", {at}) : t("watch.active", {a:w.a, b:w.b, at});
  const waiting = !!board && !board.board && !board.later;
  const detail = option && board ? [
    t("watch.option", {train:option.train, to:w.to, time:clockOf(option.ct || option.pt)}),
    Math.floor(minutes(option.ct || option.pt) / 1440) > Math.floor(board.now / 1440) && t("live.next.tomorrow"),
    option.plat && t(option.platChanged ? "live.platNew" : "live.plat", {p:option.plat}),
    t(option.ct ? "cx.alt.estimate" : "cx.alt.plan"),
  ].filter(Boolean).join(" · ") : waiting ? t("watch.check")
    : board?.later ? t("cx.alt.later") : board?.options ? t("cx.alt.none")
    : board ? t("cx.live.unknown") : episode === null ? t(loading ? "check.loading" : "watch.paused") : "";
  useNotification(w, episode, title, [w.a + " / " + w.b, detail].filter(Boolean).join(" · "), !waiting);

  return (
    <aside className="watch-banner" data-risk={!!episode}>
      <div className="container">
        <a href={watchHref(w) + "#ct-q3"}>
          <span role={episode ? "alert" : "status"}>
            <b>{title}</b>
            {detail && <span>{detail}</span>}
          </span>
        </a>
        <button type="button" className="tr-act" onClick={() => setWatch(null)}>{t("watch.stop")}</button>
      </div>
    </aside>
  );
}

export function WatchBanner({ lang }: { lang: Lang }) {
  const watch = useWatch();
  const token = watch?.kind === "train" ? watch.token : null;
  useEffect(() => {
    if (!token) return;
    // Once DB's expected departure has passed, free the device for the next
    // journey. Do not clear a newer watch or infer a stop from a network error.
    const check = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/push/", {method:"POST", headers:{"Content-Type":"application/json"},
          body:JSON.stringify({kind:"status",token}), signal:AbortSignal.timeout(6000)});
        if (res.ok && (await res.json()).active === false && readWatch()?.token === token) setWatch(null);
      } catch { /* Local expiry remains in effect. */ }
    };
    void check();
    const timer = setInterval(check,120000);
    document.addEventListener("visibilitychange",check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange",check);
    };
  },[token]);
  if (watch?.kind === "train") {
    const t = makeT(lang);
    const time = new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Berlin"}).format(watch.expires);
    return <aside className="watch-banner">
      <div className="container">
        <a href={watchHref(watch)}>
          <span role="status">
            <b>{t("push.on")} · {t("depart.at",{train:watch.a,station:watch.station})} · {clockOf(watch.departure)}</b>
            <span>{t("depart.until",{time})}</span>
          </span>
        </a>
        <button type="button" className="tr-act" onClick={() => setWatch(null)}>{t("watch.stop")}</button>
      </div>
    </aside>;
  }
  return watch ? <ActiveWatch w={watch} lang={lang} /> : null;
}
