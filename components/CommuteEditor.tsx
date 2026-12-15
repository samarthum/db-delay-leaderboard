"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ArrivalRoute } from "@/lib/arriveBy";
import { validPlan, type Commute, type Direction, type Plans } from "@/lib/commutePlan";
import { route, type Lang } from "@/lib/i18n";
import { parseTimeParam } from "@/lib/routePage";
import { makeT, type Key } from "@/lib/t";
import { CommuteBoard, readPlans, useClock, writePlan } from "./CommuteBoard";
import { CommuteAlerts } from "./CommuteAlerts";
import { readAlert, samePlan, stopAlert } from "@/lib/commuteWatch";
import css from "./CommuteBoard.module.css";

const weekdays = [0,1,2,3,4];

export function CommuteEditor({lang,routes,month}: {lang:Lang; routes:ArrivalRoute[]; month:string}) {
  const t = makeT(lang), now = useClock();
  const initial = routes.find(r => r.slug==="frankfurt-hbf-mannheim-hbf") ?? routes[0];
  const [plans,setPlans] = useState<Plans>({});
  const [drafts,setDrafts] = useState<Plans>({});
  const [dir,setDir] = useState<Direction>("out");
  const [p,set] = useState<Commute>({slug:initial.slug,time:"09:00",walk:15,days:weekdays});
  const [message,setMessage] = useState<Key>();
  const [busy,setBusy] = useState(false);
  const notice = useRef<HTMLParagraphElement>(null);
  const pair = routes.find(r => r.slug === p.slug);
  const reverse = pair && routes.find(r => r.from===pair.to && r.to===pair.from);
  const valid = validPlan(p) && pair;
  useEffect(() => {
    function restore() {
      const saved = readPlans();
      const [id,...params] = location.hash.slice(1).split("&");
      const q = new URLSearchParams(params.join("&"));
      const time = q.get("by");
      const pick = id==="back" || (!id && !saved.out && saved.back) ? "back" : "out";
      const chosen = id && id!=="back" && id!=="out";
      setPlans(saved);
      setDrafts({});
      setDir(pick);
      setMessage(undefined);
      set(!chosen && saved[pick] || {
        slug:chosen ? id : initial.slug,
        time:time && parseTimeParam(time)!==null ? time : pick==="out" ? "09:00":"18:00",
        days:q.get("day")==="weekend" ? [5,6] : q.get("day")==="all" ? [...weekdays,5,6] : weekdays, walk:15,
      });
    }
    restore();
    window.addEventListener("hashchange",restore);
    return () => window.removeEventListener("hashchange",restore);
  },[initial.slug]);

  function update(patch: Partial<Commute>) {
    set({...p,...patch});
    setMessage(undefined);
  }
  function change(d:Direction) {
    if (d===dir) return;
    setDrafts({...drafts,[dir]:p});
    setDir(d);
    setMessage(undefined);
    set(drafts[d] ?? plans[d] ?? {...p,slug:reverse?.slug ?? "",time:d==="out"?"09:00":"18:00"});
    history.replaceState(history.state,"","#"+d);
  }
  async function persist(remove=false) {
    if (busy || (!remove && !valid)) return;
    const alert=readAlert(dir);
    if (alert && (remove || !samePlan(alert.plan,p))) {
      setBusy(true);
      try { await stopAlert(dir,alert); }
      catch { setMessage("smart.stopError"); return; }
      finally { setBusy(false); }
    }
    try {
      setPlans(writePlan(dir,remove ? undefined : p));
      setMessage(remove?"work.removed":"work.saved");
      history.replaceState(history.state,"","#"+dir);
      if (!remove) requestAnimationFrame(() => notice.current?.scrollIntoView({block:"center"}));
    } catch { setMessage("work.failed"); }
  }

  return <>
    <form className={css.editor} inert={busy} onSubmit={e=>{e.preventDefault();void persist();}}>
      <div className="seg c2" role="group" aria-label={t("work.title")}>
        {(["out","back"] as const).map(d =>
          <button key={d} type="button" aria-pressed={dir===d} onClick={()=>change(d)}>{t(`work.${d}`)}</button>)}
      </div>
      {!pair && <p role="status">{t("work.notFound")}</p>}
      <div className={css.twocol}>
        <label>{t("by.from")}
          <select required value={pair?.from ?? ""} onChange={e=>{
            const choices=routes.filter(r=>r.from===e.target.value);
            update({slug:(choices.find(r=>r.to===pair?.to)??choices[0]).slug});
          }}>
            {!pair && <option value="" disabled>–</option>}
            {[...new Set(routes.map(r=>r.from))].map(s=><option key={s}>{s}</option>)}
          </select>
        </label>
        <label>{t("by.to")}
          <select required value={p.slug} onChange={e=>update({slug:e.target.value})}>
            {!pair && <option value="" disabled>–</option>}
            {routes.filter(r=>r.from===pair?.from).map(r=><option key={r.slug} value={r.slug}>{r.to}</option>)}
          </select>
        </label>
        <label>{t("by.deadline")}
          <input required type="time" value={p.time} onChange={e=>update({time:e.target.value})}/>
        </label>
        <label>{t("work.walk")}
          <input type="number" inputMode="numeric" min="0" max="120" required
            value={Number.isNaN(p.walk)?"":p.walk} onChange={e=>update({walk:e.target.valueAsNumber})}/>
        </label>
      </div>
      <fieldset>
        <legend>{t("work.days")}</legend>
        <div className={css.days}>
          {Array.from({length:7},(_,i)=>{
            const day = new Date(Date.UTC(2026,0,5+i));
            const label = (weekday:"long"|"short")=>day.toLocaleDateString(lang==="de"?"de-DE":"en-GB",{timeZone:"UTC",weekday});
            const checked = p.days.includes(i);
            return <button type="button" aria-pressed={checked} aria-label={label("long")} key={i}
              onClick={()=>update({days:checked?p.days.filter(d=>d!==i):[...p.days,i]})}>{label("short").replace(".","")}</button>;
          })}
        </div>
      </fieldset>
      {!p.days.length && <p role="alert">{t("work.required")}</p>}
      <div className={css.actions}>
        <button className={css.save} type="submit" disabled={!valid}>{t("work.save")}</button>
        {plans[dir] && <button className="tr-act" type="button" onClick={()=>persist(true)}>{t("work.remove")}</button>}
      </div>
      <p role="status" ref={notice} className="basis">{message && t(message)}
        {message==="work.saved" && <> <Link className="tl" href={route(lang,"home")}>{t("work.goHome")}</Link></>}
      </p>
    </form>
    <CommuteAlerts key={dir} dir={dir} lang={lang} plan={p} saved={plans[dir]} busy={busy} setBusy={setBusy}/>
    {valid && now!==undefined && <CommuteBoard plan={p} pair={valid} now={now} month={month} lang={lang}/>}
  </>;
}
