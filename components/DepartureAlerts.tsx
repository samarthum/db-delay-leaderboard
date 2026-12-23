"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { route, type Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import { clockOf } from "@/lib/liveClock";
import { minutes } from "@/lib/alternatives";
import { usePageStops } from "./TrainStops";
import { BellIcon } from "./TrainBell";
import { countAlert, useAlertSetup, type AlertFailure } from "@/lib/alertCounts";
import { enableNotifications, getPushKey, needsHomeScreen, setWatch, startPush,
  supportsNotifications, useWatch } from "@/lib/connectionWatch";

type Departure = { station:string; off?:string; departure:string; asOf:string; late:number };
type Train = {lang:Lang; train:string};
const Source = createContext<((value:Departure|null)=>void) | null>(null);

function eligible(d:Departure) {
  const delta = minutes(d.departure) - minutes(d.asOf);
  return delta <= 240 && delta > -120 && delta + d.late > 0;
}

// Feed the panel from the currently displayed live view, including selected stops.
// No second timetable lookup, and no stale departure after a segment switch.
export function DepartureSource({station,off,departure,asOf,late}:Departure) {
  const report = useContext(Source);
  useEffect(() => {
    report?.({station,off,departure,asOf,late});
    return () => report?.(null);
  },[report,station,off,departure,asOf,late]);
  return null;
}

function Action({lang,train,d,quick=false}:Train & {d:Departure;quick?:boolean}) {
  const t = makeT(lang), watch = useWatch();
  const [key,setKey] = useState<string|null>();
  const [state,setState] = useState<"idle"|"starting"|AlertFailure>("idle");
  const install = needsHomeScreen();
  const supported = supportsNotifications() && "PushManager" in window;
  useEffect(() => {
    if (install || !supported || watch) return;
    let active = true;
    void getPushKey().then(value => { if (active) setKey(value); });
    return () => {active=false;};
  },[install,supported,watch]);
  useAlertSetup(!quick && !watch, install, supported, key);
  const {station,off,departure} = d;
  const active = watch?.kind === "train" && watch.a === train && watch.station === station && watch.departure === departure;
  const start = async () => {
    if (!key || watch) return;
    if (quick) countAlert("saved");
    countAlert("attempt");
    setState("starting");
    const permission = await enableNotifications();
    const ok = permission === "granted" && await startPush({
      kind:"train",a:train,station,off,departure,lang,expires:0,device:"push",
    },key);
    const failure = permission === "granted" ? "failed" : permission;
    if (!ok) countAlert(failure);
    setState(ok ? "idle" : failure);
  };
  if (quick && (watch || install || !supported || !key)) return null;
  if (active) return <button className="tr-act" onClick={()=>setWatch(null)}>{t("watch.stop")}</button>;
  if (watch) return <p>{t("push.limit")}</p>;
  if (install) return <p>{t("push.ios")}</p>;
  if (!supported) return <p>{t("alarm.unsupported")}</p>;
  return <div className={quick ? "alarm-quick" : undefined}>
    {quick ? <small>{t("alarm.saved")}</small> : <p className="note">{t("depart.info")}{" "}
      <a href={route(lang,"privacy")+"#push"} target="_blank" rel="noopener">{t("alarm.privacy")}</a>
    </p>}
    {key === null || (state !== "idle" && state !== "starting") ?
      <p role="alert">{t(state === "blocked" ? "depart.blocked" : state === "dismissed" ? "depart.dismissed" : "depart.failed")}</p> : null}
    {key !== null && <button type="button" className={quick ? "tr-act" : "watch-start"} disabled={!key || state==="starting"} onClick={start}>
      {t(!key ? "check.loading" : state === "starting" ? "depart.starting" : quick &&
        d.departure.slice(0,6)===d.asOf.slice(0,6) ? "alarm.today" : "depart.start")}
    </button>}
  </div>;
}

export function SavedAlert({lang,train,...d}:Train & Departure) {
  return eligible(d) ? <Action key={d.station+d.departure} lang={lang} train={train} d={d} quick /> : null;
}

export function TrainAlertPanel({lang,train,children}: Train & {children:ReactNode}) {
  const t = makeT(lang), watch = useWatch();
  const ref = useRef<HTMLDetailsElement>(null);
  const stops = usePageStops()?.raw.trains.find(x => x[0]+" "+x[1]===train)?.[2];
  const choose = () => {
    const step = document.querySelector<HTMLElement>(".own-step");
    if (step) step.focus();
    else window.dispatchEvent(new Event("gp:own-open"));
  };
  const [open,setOpen] = useState(false);
  const [source,report] = useState<Departure|null>(null);
  const d = source && eligible(source) ? source : null;
  const active = d && watch?.kind==="train" && watch.a===train && watch.station===d.station && watch.departure===d.departure;
  useEffect(() => {
    const reveal = () => {
      const el = ref.current;
      if (!el) return;
      el.open = true;
      el.querySelector("summary")?.focus({preventScroll:true});
      el.scrollIntoView({block:"center"});
    };
    const hash = () => { if (location.hash==="#train-alert") reveal(); };
    hash();
    window.addEventListener("hashchange",hash);
    window.addEventListener("zm:alarm",reveal);
    return () => {
      window.removeEventListener("hashchange",hash);
      window.removeEventListener("zm:alarm",reveal);
    };
  },[train]);
  const date = d && new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB",{timeZone:"UTC"})
    .format(new Date(minutes(d.departure)*60000));
  return <>
    <Source.Provider value={report}>{children}</Source.Provider>
    <details ref={ref} id="train-alert" className="watch-controls departure-alerts" onToggle={e=>{
      setOpen(e.currentTarget.open);
      if (e.currentTarget.open) countAlert("open");
    }}>
      <summary>
        {d && <BellIcon size={18} />}
        {t(active ? "push.on" : d && !watch ? "alarm.setup" : "alarm.title")}
        {d && !active && <span className="num">{t("depart.scheduled", { time: clockOf(d.departure) })}</span>}
      </summary>
      {d && date && <p><b>{t("depart.plan",{train,station:d.station,date,time:clockOf(d.departure)})}</b></p>}
      {d && !watch && <p>{t("depart.help")}</p>}
      {d ? open && <Action key={d.station+d.departure} lang={lang} train={train} d={d} />
        : <p>{t("alarm.unavailable")}</p>}
      {!watch && stops && stops.length > 1 &&
        <button type="button" className="tr-act alarm-choose" onClick={choose}>{t("check.stops")}</button>}
      <p><a className="tl" href={route(lang,"alarm")}>{t("alarm.about")}</a></p>
    </details>
  </>;
}
