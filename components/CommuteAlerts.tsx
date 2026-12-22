"use client";

import { useEffect, useState } from "react";
import { makeT, type Key } from "@/lib/t";
import { route, type Lang } from "@/lib/i18n";
import { commuteSpan, type Commute, type Direction } from "@/lib/commutePlan";
import { alertStatus, changed, readAlert, samePlan, startAlert, stopAlert, type Alert } from "@/lib/commuteWatch";
import { getPushKey, needsHomeScreen, supportsNotifications } from "@/lib/connectionWatch";
import { countAlert, useAlertSetup } from "@/lib/alertCounts";
import css from "./CommuteBoard.module.css";

export function CommuteAlerts({dir,lang,plan,saved,busy,setBusy}: {
  dir:Direction; lang:Lang; plan:Commute; saved?:Commute; busy:boolean; setBusy:(v:boolean)=>void;
}) {
  const t=makeT(lang);
  const [alert,setAlert]=useState<Alert|null>(null);
  const [usual,setUsual]=useState("");
  const [key,setKey]=useState<string|null>();
  const [message,setMessage]=useState<Key>();
  const [opened,setOpened]=useState(false);
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let version=0;
    const sync=async () => {
      if (document.hidden) return;
      const n=++version;
      const a=readAlert(dir);
      setReady(true);
      setAlert(a);
      if (!a) return;
      try {
        const active=await alertStatus(dir,a);
        if (n!==version) return;
        if (!active) {
          await stopAlert(dir,a);
          setMessage("smart.ended");
        } else setMessage(undefined);
      } catch { if (n===version) setMessage("smart.unknown"); }
    };
    void sync();
    const id=setInterval(sync,120000);
    window.addEventListener(changed,sync);
    window.addEventListener("storage",sync);
    document.addEventListener("visibilitychange",sync);
    return ()=>{
      version++;
      clearInterval(id);
      window.removeEventListener(changed,sync);
      window.removeEventListener("storage",sync);
      document.removeEventListener("visibilitychange",sync);
    };
  },[dir]);
  const install=ready && needsHomeScreen();
  const supported=ready && supportsNotifications() && "PushManager" in window;
  const eligible=samePlan(saved,plan);
  useEffect(()=>{
    if (opened && eligible && !alert && supported && !install) void getPushKey().then(setKey);
  },[opened,eligible,alert,supported,install]);
  useAlertSetup(opened && ready && eligible && !alert, install, supported, key);
  const start=async () => {
    if (!key || !eligible || busy || !commuteSpan(plan.time,usual)) return;
    setBusy(true);
    setMessage(undefined);
    countAlert("attempt");
    try {
      const result = await startAlert(dir,plan,usual,lang,key);
      countAlert(result);
      if (result !== "activated") setMessage(`depart.${result}`);
    } catch { countAlert("failed"); setMessage("depart.failed"); }
    finally { setBusy(false); }
  };
  const stop=async () => {
    if (!alert || busy) return;
    setBusy(true);
    try {
      await stopAlert(dir,alert);
      setMessage("smart.ended");
    } catch { setMessage("smart.stopError"); }
    finally { setBusy(false); }
  };
  const label=alert && t("smart.active", {time:alert.usual,date:new Date(alert.expires)
    .toLocaleDateString(lang==="de"?"de-DE":"en-GB",{timeZone:"Europe/Berlin",day:"numeric",month:"short"})});
  return <section className={css.alerts} data-testid="commute-alerts">
    <details className="disc" onToggle={e=>{
      setOpened(e.currentTarget.open);
      if (e.currentTarget.open) countAlert("open");
    }}>
      <summary>{message==="smart.unknown" ? t("smart.title") : label || t("smart.title")}</summary>
      {alert ? <button className="tr-act" type="button" disabled={busy} onClick={stop}>{t("smart.stop")}</button>
        : !opened ? null : !eligible ? <p>{t("smart.save")}</p> : install ? <p>{t("push.ios")}</p>
        : !supported ? <p>{t("alarm.unsupported")}</p> : <>
          <label>{t("smart.usual")}
            <input type="time" required value={usual} disabled={busy} onChange={e=>setUsual(e.target.value)}/>
          </label>
          {usual && !commuteSpan(plan.time,usual) && <p role="alert">{t("smart.range")}</p>}
          <p>{t("smart.short",{time:plan.time})}</p>
          <details className="disc">
            <summary>{t("smart.more")}</summary>
            <p>{t("smart.help")}</p><p className="basis">{t("smart.limits")}</p>
          </details>
          <p className="basis">{t("smart.consent")}{" "}
            <a className="tl" href={route(lang,"privacy")+"#push"} target="_blank" rel="noopener">{t("alarm.privacy")}</a>
          </p>
          {key===null ? <p role="alert">{t("depart.failed")}</p> :
            <button type="button" className="watch-start" disabled={busy || !key || !commuteSpan(plan.time,usual)}
              onClick={start}>{t(busy?"depart.starting":"smart.start")}</button>}
        </>}
    </details>
    {alert && <p className="basis">{t("smart.edit")}</p>}
    {message && <p role="status">{t(message)}</p>}
  </section>;
}
