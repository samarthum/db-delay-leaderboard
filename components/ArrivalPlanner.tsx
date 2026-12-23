"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useState } from "react";
import { compareArrivals, nearbyTimes, type ArrivalData, type ArrivalRoute, type DayGroup } from "@/lib/arriveBy";
import { compareEarlier } from "@/lib/earlier";
import { successColor } from "@/lib/colors";
import { fmtInt, fmtShare, fmtShare1 } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { parseTimeParam, timeParam } from "@/lib/routePage";
import { absoluteUrl, portraitPath } from "@/lib/site";
import { makeT } from "@/lib/t";
import { Arrow, RouteName } from "./Arrow";
import { ShareButton } from "./ShareButton";
import css from "./ArrivalPlanner.module.css";

type Choice = { slug: string; time: string; day: DayGroup; reliable: boolean };

function fragment({ slug, time, day, reliable }: Choice) {
  return `#${slug}&by=${time}&day=${day}${reliable ? "&sort=rate" : ""}`;
}

export function ArrivalPlanner({ routes, initial, lang }: {
  routes: ArrivalRoute[];
  initial: ArrivalData;
  lang: Lang;
}) {
  const t = makeT(lang);
  const earlier = !!initial.matched;
  const defaultTime = earlier ? 600 : 540;
  const [choice, setChoice] = useState<Choice>({ slug: initial.slug, time: timeParam(defaultTime), day: earlier ? "week" : "all", reliable: false });
  const [loaded, setLoaded] = useState<ArrivalData | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { slug, time, day, reliable } = choice;

  // Keep the canonical planner address independent of personal choices. Route links,
  // browser history, shared links and language changes all use the same fragment.
  useLayoutEffect(() => {
    function restore() {
      const [id, ...params] = location.hash.slice(1).split("&");
      const q = new URLSearchParams(params.join("&"));
      const group = q.get("day");
      setChoice({
        slug: earlier && id === "study" ? initial.slug : id || initial.slug,
        time: timeParam(parseTimeParam(q.get("by")) ?? defaultTime),
        day: group === "week" || group === "weekend" || group === "all" ? group : earlier ? "week" : "all",
        reliable: !earlier && q.get("sort") === "rate",
      });
    }
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, [initial.slug, earlier, defaultTime]);

  const selected = routes.find(r => r.slug === slug);
  const current = selected ?? routes.find(r => r.slug === initial.slug)!;
  const destinations = routes.filter(r => r.from === current.from);
  const reverse = routes.find(r => r.from === current.to && r.to === current.from);
  const data = slug === initial.slug ? initial : loaded?.slug === slug ? loaded : null;
  const deadline = parseTimeParam(time);
  const comparison = data?.matched && deadline !== null ? compareEarlier(data.rows, data.matched, deadline, day) : null;
  const pair = comparison?.result;
  const results = comparison ? pair?.services ?? [] :
    data && deadline !== null ? compareArrivals(data.rows, deadline, day, reliable) : [];
  const nearby = comparison ? comparison.nearby : data && deadline !== null && !results.length ? nearbyTimes(data.rows, deadline, day) : [];
  const title = t("by.link", { from: current.from, to: current.to, time });

  useEffect(() => {
    if (!selected || data) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const response = await fetch(`/${earlier ? "earlier" : "arrival"}-data/${initial.month}-${slug}.json`, { signal });
        if (!response.ok) throw new Error("Missing route");
        const file: ArrivalData = await response.json();
        if (file.slug !== slug || file.month !== initial.month || !Array.isArray(file.rows) ||
            earlier !== Array.isArray(file.matched))
          throw new Error("Stale route");
        if (!signal.aborted) setLoaded(file);
      } catch {
        if (!signal.aborted) setError(slug);
      }
    }
    load();
    return () => controller.abort();
  }, [selected, slug, initial.month, data, attempt, earlier]);

  function update(patch: Partial<Choice>) {
    const next = { ...choice, ...patch };
    if (patch.slug) setError("");
    setChoice(next);
    if (next.time) history.replaceState(history.state, "", fragment(next));
  }

  return (
    <section className={css.planner} aria-label={t(earlier ? "early.title" : "by.open")}>
      <div className={css.stations}>
        <label>{t("by.from")}
          <select value={current.from} onChange={e => {
            const choices = routes.filter(r => r.from === e.target.value);
            update({ slug: (choices.find(r => r.to === current.to) ?? choices[0]).slug });
          }}>
            {[...new Set(routes.map(r => r.from))].map(s => <option key={s}>{s}</option>)}
          </select>
        </label>
        <button type="button" aria-label={t("by.swap")} disabled={!reverse}
          onClick={() => reverse && update({ slug: reverse.slug })}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M3 8h17l-5-5M21 16H4l5 5" />
          </svg>
        </button>
        <label>{t("by.to")}
          <select value={selected ? slug : ""} onChange={e => update({ slug: e.target.value })}>
            {!selected && <option value="" disabled>–</option>}
            {destinations.map(r => <option key={r.slug} value={r.slug}>{r.to}</option>)}
          </select>
        </label>
      </div>
      <div className={css.when}>
        <div>
          <label htmlFor="by-time">{t("by.deadline")}</label>
          <div className={css.time}>
            <button type="button" aria-label={t("by.earlier")} onClick={() => update({ time: timeParam((deadline ?? defaultTime) - 15) })}>−</button>
            <input id="by-time" type="time" required value={time} onChange={e => update({ time: e.target.value })}
              onBlur={() => { if (!time) update({ time: timeParam(defaultTime) }); }} />
            <button type="button" aria-label={t("by.later")} onClick={() => update({ time: timeParam((deadline ?? defaultTime) + 15) })}>+</button>
          </div>
        </div>
        <div>
          <span id="by-days">{t("by.days")}</span>
          <div className="seg c3" role="group" aria-labelledby="by-days">
            {(["all", "week", "weekend"] as const).map(d =>
              <button key={d} type="button" aria-pressed={day === d} onClick={() => update({ day: d })}>{t(`by.${d}`)}</button>)}
          </div>
        </div>
      </div>
      {!earlier && <p className="basis">{t("by.note")}</p>}
      <div role="status" aria-live="polite">
        {!selected ? <p>{t("by.unavailable")}</p> : !data ? error === slug ? (
          <p>{t("by.failed")} <button type="button" onClick={() => { setError(""); setAttempt(a => a + 1); }}>{t("by.retry")}</button></p>
        ) : <p>{t("by.load")}</p> : deadline === null ? null : (
          <>
            <h2>{t("by.result", { to: current.to, time })}</h2>
            {pair && <div className="basis">{t("early.same", { n: pair.total })}</div>}
            {!results.length && <p>{t(earlier ? "early.empty" : "by.empty", { time })}</p>}
          </>
        )}
      </div>
      {nearby.length > 0 && (
        <div className={css.nearby}>
          {t("by.try")}
          <div className={nearby.length === 2 ? "seg c2" : "seg"}>
            {nearby.map(m => <button type="button" key={m} onClick={() => update({ time: timeParam(m) })}>
              {timeParam(m)}
            </button>)}
          </div>
        </div>
      )}
      {data && results.length > 0 && (
        <>
          {!earlier && <div className={css.sort}>
            <span>{t("by.times")}</span>
            <select aria-label={t("by.sort")} value={reliable ? "rate" : "latest"}
              onChange={e => update({ reliable: e.target.value === "rate" })}>
              <option value="latest">{t("by.latest")}</option>
              <option value="rate">{t("by.reliable")}</option>
            </select>
          </div>}
          <ol className={css.results}>
            {results.map(r => {
              const link = data.links[r.train];
              return (
                <li key={`${r.train}-${r.departure}-${r.arrival}`}>
                  <div className={css.service}>
                    <strong>{timeParam(r.departure)} <Arrow /> {timeParam(r.arrival)}</strong>
                    <span>{link ? <Link prefetch={false} href={route(lang, "train", link[0]) + link[1]}>{r.train}</Link> : r.train}
                    </span>
                    {r.departure < 0 && <span>{t(r.arrival < 0 ? "by.both" : "by.before")}</span>}
                  </div>
                  <div className={css.outcome}>
                    <strong>{r.rate >= 99.5 && r.hit < r.total ? fmtShare1(r.rate, lang) : fmtShare(r.rate, lang)}</strong>
                    <span>{t(earlier ? "early.days" : "by.hit", { ok: fmtInt(r.hit, lang), total: fmtInt(r.total, lang) })}</span>
                    {r.cancelled > 0 && <span>{t("by.canc", { n: fmtInt(r.cancelled, lang) })}</span>}
                  </div>
                  <div className={css.track}><div style={{ width: r.rate + "%", background: successColor(r.rate) }} /></div>
                </li>
              );
            })}
          </ol>
          {pair && <>
            <dl className={css.exclusive}>
              {[pair.onlyA, pair.onlyB].map((n, i) => <div key={i}>
                <dt>{t(i === 0 ? "early.onlyA" : "early.onlyB")}</dt>
                <dd>{t(n === 1 ? "early.one" : "early.many", { n })}</dd>
              </div>)}
            </dl>
            <p className="basis">{t("by.note")}</p>
          </>}
          <ShareButton lang={lang} title={title} text={title}
            image={earlier ? portraitPath(initial.month, "earlier-train", lang) : undefined}
            url={absoluteUrl(route(lang, earlier ? "earlier" : "arrive") + fragment(choice))} label={t("by.share")} />
        </>
      )}
      {selected?.paired && deadline !== null && <Link className="more" prefetch={false}
        href={route(lang, earlier ? "arrive" : "earlier") + fragment({ ...choice, reliable: false })}>
        {t(earlier ? "by.short" : "early.link")} <Arrow />
      </Link>}
      {!earlier && selected?.commute && deadline !== null && <Link className="more" prefetch={false}
        href={route(lang,"work")+fragment(choice)}>{t("work.link")} <Arrow/></Link>}
      {selected && <Link className="more" prefetch={false} href={route(lang, "route", slug)}>
        <RouteName from={current.from} to={current.to} word={t("route.to")} />
      </Link>}
      <details className="disc">
        <summary>{t(earlier ? "early.method" : "by.method")}</summary>
        <p>{t(earlier ? "early.rules" : "by.rules")}</p>
        <p>{t(earlier ? "early.sample" : "by.count")}</p>
        <Link className="more" href={route(lang, "method")} prefetch={false}>Deutsche Bahn · piebro/deutsche-bahn-data</Link>
      </details>
    </section>
  );
}
