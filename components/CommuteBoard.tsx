"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { compareArrivals, type ArrivalData, type ArrivalRoute } from "@/lib/arriveBy";
import { berlinMinute, dayStart, dbMinute, nextDeadline, optionsFor, steadyClock, validPlan, weekday,
  type Commute, type Direction, type Plans, type Service } from "@/lib/commutePlan";
import { route, type Lang } from "@/lib/i18n";
import { parseTimeParam, timeParam } from "@/lib/routePage";
import { tripQuery } from "@/lib/trip";
import { makeT } from "@/lib/t";
import { RouteName, Arrow } from "./Arrow";
import { useLiveFeed } from "./useLiveFeed";
import css from "./CommuteBoard.module.css";

const KEY = "zm-commute-v1";
export function readPlans(): Plans {
  const saved: Plans = {};
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    for (const dir of ["out","back"] as const) if (validPlan(data?.[dir])) saved[dir] = data[dir];
  } catch { /* Storage is optional. */ }
  return saved;
}
export function writePlan(dir: Direction, plan?: Commute) {
  const saved = readPlans();
  if (plan) saved[dir] = plan;
  else delete saved[dir];
  if (saved.out || saved.back) localStorage.setItem(KEY, JSON.stringify(saved));
  else localStorage.removeItem(KEY);
  return saved;
}

export function useClock() {
  const [now,set] = useState<number>();
  useEffect(() => {
    const sync = () => set(berlinMinute());
    sync();
    const id = setInterval(sync, 10000);
    document.addEventListener("visibilitychange",sync);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange",sync); };
  },[]);
  return now;
}

type Feed = {ok:true; asOf:string; alternatives:Service[]} | {ok:false; error:string};

export function CommuteBoard({lang, plan, pair, now, month, edit, initial}: {
  lang:Lang; plan:Commute; pair:ArrivalRoute; now:number | undefined; month:string; edit?:Direction; initial?:ArrivalData;
}) {
  const t = makeT(lang);
  // The static planner shows the weekday example for its default form.
  // Only the device clock can turn it into a dated or live recommendation.
  const target = now === undefined ? parseTimeParam(plan.time)! : nextDeadline(plan,now);
  const date = (m:number) => new Date(m*60000).toLocaleDateString(lang==="de"?"de-DE":"en-GB",
    { timeZone:"UTC", weekday:"short", month:"short", day:"numeric" });
  const day = now === undefined || weekday(target) < 5 ? "week" : "weekend";
  const previous = now === undefined || weekday(target-1440) < 5 ? "week" : "weekend";
  const live = now !== undefined && target - now <= 300;
  const stable = now === undefined || steadyClock(Math.max(now,target-300),target);
  const query = new URLSearchParams({from:pair.from,to:pair.to,commute:"1"});
  const feed = useLiveFeed<Feed>(live && stable ? "/api/live/?"+query : null);
  const [archive,setArchive] = useState<ArrivalData | null>(null);
  const [failed,setFailed] = useState("");
  const preset = initial?.slug === pair.slug && initial.month === month ? initial : null;
  useEffect(() => {
    if (preset) return;
    const c = new AbortController();
    fetch("/arrival-data/"+month+"-"+pair.slug+".json",{signal:c.signal})
      .then(async r => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (data.slug !== pair.slug || data.month !== month || !Array.isArray(data.rows)) throw Error();
        if (!c.signal.aborted) setArchive(data);
      }).catch(() => { if (!c.signal.aborted) setFailed(pair.slug); });
    return () => c.abort();
  },[month,pair.slug,preset]);
  const data = preset ?? (archive?.slug===pair.slug && archive.month===month ? archive : null);
  const fresh = now !== undefined && feed?.ok && Math.abs(dbMinute(feed.asOf)-now) <= 2;
  const {first,backup} = now === undefined ? {} : optionsFor(fresh ? feed.alternatives : [],now,target,plan.walk);
  const past = !live && data && compareArrivals(data.rows,target%1440,day,true,previous)
    .find(r => dayStart(target)+r.departure-plan.walk >= (now ?? 0));
  const example = past && dayStart(target)+past.departure-plan.walk;
  const trainLink = (train:string, trip?:Service["trip"]) => {
    const link = data?.links[train];
    return link ? <Link prefetch={false} href={route(lang,"train",link[0])+(trip ? tripQuery(trip) : link[1])}>{train}</Link> : train;
  };
  const dated = (m:number, text = timeParam(m)) =>
    dayStart(m) === dayStart(target) ? text : date(m)+" · "+text;
  const service = (s: NonNullable<typeof first>, alt=false) =>
    <div className={css.service}>
      {alt && <span className={css.label}>{t("work.backup")}</span>}
      {s.spare >= 0 && <strong className={alt ? css.alt : css.leave}>
        {s.leave===now ? t("work.now") : dated(s.leave,t("work.leave",{time:timeParam(s.leave)}))}
      </strong>}
      <p>{trainLink(s.train,s.trip)} · {dated(s.planned,t("work.depart",{time:timeParam(s.planned)}))}
        {s.dep!==s.planned && <> · {dated(s.dep,t("work.updated",{time:timeParam(s.dep)}))}</>}
        {s.plat && <> · {t(s.platChanged?"live.platNew":"live.plat",{p:s.plat})}</>}</p>
      <p>{t(s.ca?"work.forecast":"work.plan")} <b>{dated(s.arrival)}</b> · {t(!s.spare?"work.exact":s.spare>0?"work.spare":"work.miss",{n:Math.abs(s.spare)})}</p>
    </div>;
  return <section className={css.board} data-testid="commute-board">
    <div className={css.bar}>
      <h2><RouteName from={pair.from} to={pair.to} word={t("route.to")}/></h2>
      {edit && <Link href={route(lang,"work")+"#"+edit} prefetch={false}>{t("work.edit")}</Link>}
    </div>
    {now !== undefined && <p>{t("work.next",{day:date(target),time:plan.time})}</p>}
    {!stable || (now !== undefined && example && !steadyClock(example,target)) ? <p>{t("work.clock")}</p> : live ? <>
      {!feed ? <p role="status">{t("check.loading")}</p> : !fresh ? <p role="status">{t("work.error")}</p> : <>
        {first ? <>
          {first.spare < 0 && <p>{t("work.noFit",{time:plan.time})}</p>}
          {service(first)}
          {backup && service(backup,true)}
        </> : <p>{feed.alternatives.some(s=>!s.ca && (!s.pa || (s.ct && s.ct>s.pt))) ?
          t("work.noArrival") + ". " + t("work.none") : t("work.none")}</p>}
        <p className="basis">{t("work.live",{time:timeParam(dbMinute(feed.asOf))})}</p>
      </>}
    </> : <>
      {!data ? <p role="status">{t(failed===pair.slug?"by.failed":"by.load")}</p> : past && example ? <div className={css.service}>
        <p className="basis">{t("work.usual")}</p>
        <strong className={css.alt}>{trainLink(past.train)} · {dated(dayStart(target)+past.departure)} <Arrow/> {dated(dayStart(target)+past.arrival)}</strong>
        <p>{dated(example,t("work.example",{time:timeParam(example)}))}</p>
        <p>{t("work.history",{time:plan.time,hit:past.hit,total:past.total})}</p>
      </div> : <p>{t("work.historyEmpty")}</p>}
      {now !== undefined && <p className="basis">{t("work.later",{day:date(target-300),time:timeParam(target-300)})}</p>}
    </>}
    <div className={css.links}>
      <Link prefetch={false} href={route(lang,"route",pair.slug)}>{t("work.timetable")}</Link>
      <Link prefetch={false} href={route(lang,"arrive")+"#"+pair.slug+"&by="+plan.time+"&day="+(past && past.arrival<0 ? previous : day)+"&sort=rate"}>{t("work.compare")}</Link>
    </div>
  </section>;
}

// Only load the directory on home for people with a saved plan. When both
// directions are saved, use the next deadline and spend one live request.
export function useHomePlan() {
  const now = useClock();
  const [plans,setPlans] = useState<Plans>({});
  const [routes,setRoutes] = useState<ArrivalRoute[]>();
  useEffect(() => {
    const read = () => setPlans(readPlans());
    read();
    window.addEventListener("storage",read);
    window.addEventListener("pageshow",read);
    return () => { window.removeEventListener("storage",read); window.removeEventListener("pageshow",read); };
  },[]);
  const hasPlan = !!(plans.out || plans.back);
  useEffect(() => {
    if (!hasPlan) return;
    const c = new AbortController();
    fetch("/commute-routes.json",{signal:c.signal}).then(r => r.json())
      .then(data => {if (!c.signal.aborted) setRoutes(Array.isArray(data) ? data : []);})
      .catch(() => {if (!c.signal.aborted) setRoutes([]);});
    return () => c.abort();
  },[hasPlan]);
  if (now===undefined || !hasPlan) return null;
  const edit = plans.out && (!plans.back || nextDeadline(plans.out,now)<=nextDeadline(plans.back,now)) ? "out" : "back";
  const plan = plans[edit]!;
  return {edit,plan,now,ready:!!routes,pair:routes?.find(r=>r.slug===plan.slug)} as const;
}
