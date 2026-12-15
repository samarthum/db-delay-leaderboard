"use client";

import { useState } from "react";
import { route, type Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import { clockOf } from "@/lib/liveClock";
import { minutes } from "@/lib/alternatives";
import { enableNotifications, getPushKey, needsHomeScreen, setWatch, startPush,
  supportsNotifications, useWatch } from "@/lib/connectionWatch";

export function DepartureAlerts({lang,train,station,off,departure,asOf,late}: {
  lang: Lang; train: string; station: string; off?: string; departure: string; asOf: string; late: number;
}) {
  const t = makeT(lang), watch = useWatch();
  const [key,setKey] = useState<string | null>();
  const [state,setState] = useState<"idle"|"starting"|"failed">("idle");
  const delta = minutes(departure) - minutes(asOf);
  if (delta > 240 || delta <= -120 || delta + late <= 0) return null;
  const install = needsHomeScreen();
  if (!install && (!supportsNotifications() || !("PushManager" in window))) return null;
  const active = watch?.kind === "train" && watch.a === train && watch.station === station && watch.departure === departure;
  const date = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {timeZone:"UTC"})
    .format(new Date(minutes(departure) * 60000));
  const setup = async () => {
    if (install || key) return;
    setKey(undefined);
    setKey(await getPushKey());
  };
  const start = async () => {
    if (!key || watch) return;
    setState("starting");
    const ok = await enableNotifications() && await startPush({
      kind:"train",a:train,station,off,departure,lang,expires:0,device:"push",
    },key);
    setState(ok ? "idle" : "failed");
  };
  return <details className="watch-controls departure-alerts" onToggle={e => { if (e.currentTarget.open) void setup(); }}>
    <summary>{t(active ? "push.on" : "depart.title")}</summary>
    <p><b>{t("depart.plan",{train,station,date,time:clockOf(departure)})}</b></p>
    {active ? <button className="tr-act" onClick={() => setWatch(null)}>{t("watch.stop")}</button>
      : watch ? <p>{t("push.limit")}</p>
      : install ? <p>{t("push.ios")}</p>
      : <>
        <p>{t("depart.help")}</p>
        <p className="note">{t("depart.info")}{" "}
          <a href={route(lang,"privacy")+"#push"} target="_blank" rel="noopener">{t("push.privacy")}</a>
        </p>
        {key === null || state === "failed" ? <p role="alert">{t("depart.failed")}</p> : null}
        {key !== null && <button type="button" className="watch-start" disabled={!key || state === "starting"} onClick={start}>
          {t(!key ? "check.loading" : state === "starting" ? "depart.starting" : "depart.start")}
        </button>}
      </>}
  </details>;
}
