import { useEffect, useState } from "react";
import { makeT } from "@/lib/t";
import type { Lang } from "@/lib/i18n";
import type { LiveChange } from "@/lib/liveChange";
import { clockOf } from "@/lib/liveClock";
import { minutes } from "@/lib/alternatives";
import { isSaved, onSavedChange, toggleSaved, type Saved } from "@/lib/saved";
import { enableNotifications, setWatch, supportsNotifications, useWatch, watchHref } from "@/lib/connectionWatch";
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
  const [starting, setStarting] = useState(false);
  const [issue, setIssue] = useState<"failed" | "full" | null>(null);
  useEffect(() => {
    const sync = () => setSaved(isSaved(lang, item.href));
    sync();
    return onSavedChange(sync);
  }, [lang, item.href]);

  const { a, b } = run;
  const active = watch && watchHref(watch) === item.href ? watch : null;
  const stops = b?.stops ?? [];
  const selected = active?.to ?? picked;
  const to = stops.includes(selected) ? selected : stops.at(-1);
  const pick = (stop: string) => {
    setPicked(stop);
    if (active) setWatch({ ...active, to: stop, sent: undefined });
  };
  const board = <ConnectionAlternatives {...{lang, run, from, train, next, walk, to, pick}} />;
  if (!a || !b || !to || a.canc || b.canc || (a.ct || a.pt) <= run.asOf || (b.ct || b.pt) <= run.asOf) return board;
  const date = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {timeZone:"UTC"})
    .format(new Date(minutes(b.pt) * 60000));
  const canNotify = supportsNotifications();
  const start = async () => {
    if (!isSaved(lang, item.href)) {
      const result = toggleSaved(lang, item);
      if (result !== true) { setIssue(result || "failed"); return; }
    }
    setStarting(true);
    // Expire at the end of the API window for this scheduled arrival.
    const delta = (ta - minutes(run.asOf) % 1440 + 1440) % 1440;
    const expires = Date.now() + ((delta > 240 ? delta - 1440 : delta) + 60) * 60000;
    const device = system ? await enableNotifications() ? "on" : "blocked" : "off";
    if (!setWatch({lang, station, a:train, b:next, ta, tb, arrival:a.pt, departure:b.pt, to, expires, device}))
      setIssue("failed");
    setStarting(false);
  };
  const risk = run.spare !== null && run.spare < walk;
  return <>
    {board}
    <details className="watch-controls">
      <summary>{active ? t(active.device === "on" ? "watch.on" : "watch.only") : t("watch.title")}</summary>
      {watch && !active ? <p>{t("watch.other", {a:watch.a})}</p> : <>
        <p>{t("watch.help")}</p>
        {active?.device === "blocked" && <p role="status">{t("watch.blocked")}</p>}
        <p><b>{t("watch.plan", {date, time:clockOf(b.pt), to})}</b></p>
        {!risk && stops.length > 1 && <label className="cx-dest">{t("watch.to")}
          <select value={to} onChange={e => pick(e.target.value)}>
            {stops.map(s => <option key={s}>{s}</option>)}
          </select>
        </label>}
        {active ? <button className="tr-act" onClick={() => setWatch(null)}>{t("watch.stop")}</button> : <>
          {canNotify && <label className="watch-system">
            <input type="checkbox" checked={system} onChange={e => setSystem(e.target.checked)} />
            <span>{t("watch.system")}<small>{t("watch.device")}</small></span>
          </label>}
          <button className="watch-start" type="button" disabled={starting} onClick={start}>
            {t(saved ? "watch.start" : "watch.save")}
          </button>
          {issue && <p role="alert">{t(issue === "full" ? "save.full" : "save.failed")}</p>}
        </>}
      </>}
    </details>
  </>;
}
