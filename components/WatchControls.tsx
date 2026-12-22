import { useEffect, useState } from "react";
import { makeT } from "@/lib/t";
import { route, type Lang } from "@/lib/i18n";
import type { LiveChange } from "@/lib/liveChange";
import { clockOf } from "@/lib/liveClock";
import { minutes } from "@/lib/alternatives";
import { isSaved, onSavedChange, toggleSaved, type Saved } from "@/lib/saved";
import { enableNotifications, startPush, needsHomeScreen, getPushKey, setWatch, supportsNotifications, useWatch, watchHref } from "@/lib/connectionWatch";
import { countAlert, useAlertSetup } from "@/lib/alertCounts";
import { ConnectionAlternatives } from "./ConnectionAlternatives";

export function WatchControls({ lang, run, from, station, train, next, walk, item, ta, tb }: {
  lang: Lang; run: LiveChange; from: string; station: string; train: string; next: string;
  walk: number; item: Saved; ta: number; tb: number;
}) {
  const t = makeT(lang), watch = useWatch();
  const [picked, setPicked] = useState(() => {
    // A notification can open the journey in a new tab. Restore the selected
    // destination for this pair only, without turning on another watch.
    const u = new URL(window.location.href);
    return u.pathname + u.search === item.href ? new URLSearchParams(u.hash.slice(1)).get("stop") ?? "" : "";
  });
  const [saved, setSaved] = useState(false);
  const [system, setSystem] = useState(false);
  const [key, setKey] = useState<string | null>();
  const install = needsHomeScreen();
  const canNotify = supportsNotifications() && !install;
  const loadKey = async () => {
    if (key !== undefined || !canNotify || !("PushManager" in window)) return;
    setKey(await getPushKey());
  };
  const [opened, setOpened] = useState(false);
  const [starting, setStarting] = useState(false);
  const [issue, setIssue] = useState<"failed" | "full" | null>(null);
  useEffect(() => {
    const sync = () => setSaved(isSaved(lang, item.href));
    sync();
    return onSavedChange(sync);
  }, [lang, item.href]);

  const { a, b } = run;
  const active = watch && watch.kind !== "train" && watchHref(watch) === item.href ? watch : null;
  const stops = b?.stops ?? [];
  const selected = active?.to ?? picked;
  const to = stops.includes(selected) ? selected : stops.at(-1);
  const pick = (stop: string) => {
    setPicked(stop);
    if (active) setWatch({ ...active, to: stop, sent: undefined });
  };
  const locked = active?.device === "push";
  const board = <ConnectionAlternatives {...{lang, run, from, train, next, walk:active?.walk ?? walk, to, pick, locked}} />;
  const available = a && b && to && !a.canc && !b.canc && (a.ct || a.pt) > run.asOf && (b.ct || b.pt) > run.asOf;
  useAlertSetup(!!available && opened && !watch, install, canNotify && "PushManager" in window, key);
  if (!available) return board;
  const date = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {timeZone:"UTC"})
    .format(new Date(minutes(b.pt) * 60000));
  const start = async () => {
    if (!isSaved(lang, item.href)) {
      const result = toggleSaved(lang, item);
      if (result !== true) { setIssue(result || "failed"); return; }
    }
    setStarting(true);
    // Expire at the end of the API window for this scheduled arrival.
    const delta = (ta - minutes(run.asOf) % 1440 + 1440) % 1440;
    const expires = Date.now() + ((delta > 240 ? delta - 1440 : delta) + 60) * 60000;
    const data = {lang, station, a:train, b:next, ta, tb, arrival:a.pt, departure:b.pt, to, expires};
    if (system && key) countAlert("attempt");
    const permission = system && await enableNotifications();
    const enabled = permission === "granted";
    const push = enabled && key && await startPush({...data, device:"push"}, key, walk);
    if (permission && key && !push) countAlert(permission === "granted" ? "failed" : permission);
    const device = !system ? "off" : !enabled ? "blocked" : key ? "failed" : "on";
    if (!push && !setWatch({...data, device}))
      setIssue("failed");
    setSystem(false);
    setStarting(false);
  };
  const risk = run.spare !== null && run.spare < walk;
  return <>
    {board}
    <details className="watch-controls" onToggle={e => { setOpened(e.currentTarget.open); if (e.currentTarget.open) { countAlert("open"); void loadKey(); } }}>
      <summary>{active ? t(locked ? "push.on" : active.device === "on" ? "watch.on" : "watch.only") : t("watch.title")}</summary>
      {watch && !active ? <p>{t(watch.token ? "push.limit" : "watch.other", {a:watch.a})}</p> : <>
        <p>{locked ? t("push.fixed", {to:active.to, n:active.walk!}) : t(!active && key ? "push.help" : "watch.help")}</p>
        {install && !active && <p>{t("push.ios")}</p>}
        {active?.device === "failed" && <p role="status">{t("push.failed")}</p>}
        {active?.device === "blocked" && <p role="status">{t("watch.blocked")}</p>}
        <p><b>{t("watch.plan", {date, time:clockOf(b.pt), to})}</b></p>
        {!locked && !risk && stops.length > 1 && <label className="cx-dest">{t("watch.to")}
          <select disabled={starting} value={to} onChange={e => pick(e.target.value)}>
            {stops.map(s => <option key={s}>{s}</option>)}
          </select>
        </label>}
        {active ? <button className="tr-act" onClick={() => setWatch(null)}>{t("watch.stop")}</button> : <>
          {canNotify && (key !== undefined || !("PushManager" in window)) && <label className="watch-system">
            <input type="checkbox" disabled={starting} checked={system} onChange={e => setSystem(e.target.checked)} />
            <span>{t(key ? "push.opt" : "watch.system")}<small>{t(key ? "push.info" : "watch.device")}</small></span>
          </label>}
          {key && system && <p><a href={route(lang,"privacy") + "#push"} target="_blank" rel="noopener">{t("push.privacy")}</a></p>}
          <button className="watch-start" type="button" disabled={starting} onClick={start}>
            {t(saved ? "watch.start" : "watch.save")}
          </button>
          {issue && <p role="alert">{t(issue === "full" ? "save.full" : "save.failed")}</p>}
        </>}
      </>}
    </details>
  </>;
}
