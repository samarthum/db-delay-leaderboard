"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LATE, liveColor } from "@/lib/colors";
import { fmt1 } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { FLIX_RIGHTS_ID, isFlixTrain } from "@/lib/flixtrain";
import { publishLive } from "@/lib/liveShare";
import { makeT } from "@/lib/t";
import { WhatNow, whatNowTier } from "./WhatNow";
import { Inbound, type InboundRun } from "./Inbound";

export interface LiveRun {
  found: boolean;
  state?: "soon" | "running" | "arrived" | "cancelled";
  pd: string;
  late?: number | null;
  canc?: boolean;
  plat?: string | null;
  platChanged?: boolean;
  pa?: string | null;
  lateArr?: number | null;
  arrLive?: boolean;
  arrCanc?: boolean;
  abroadDest?: boolean;
  asOf?: string;
  abroad?: { from: string | null; pd: string; late: number | null; live: boolean; canc: boolean } | null;
  borderUnknown?: boolean;
  inbound?: InboundRun | null;
}
export interface NextRun {
  pd: string;
  liveFrom: string;
}
type Answer =
  | { ok: true; from: string; to: string; run: LiveRun | null; next?: NextRun | null }
  | { ok: false; error: string };

const FULL_NAME: Record<string, string> = { Frankfurt: "Frankfurt (Oder)" };
export const liveName = (name: string) => FULL_NAME[name] ?? name;
export const clockOf = (stamp: string) => `${stamp.slice(6, 8)}:${stamp.slice(8, 10)}`;
export function clockAfter(stamp: string, n: number): string {
  const m = (Number(stamp.slice(6, 8)) * 60 + Number(stamp.slice(8, 10)) + n) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export const useLiveRun = (train: string | null) => useLiveAnswer(train).live;

export function useLiveAnswer(train: string | null) {
  const [live, setLive] = useState<{ run: LiveRun; from: string; to: string } | null>(null);
  const [next, setNext] = useState<{ next: NextRun; from: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!train) return;
    let alive = true,
      timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const j = (await (await fetch(`/api/live/?train=${encodeURIComponent(train)}`)).json()) as Answer;
        if (!alive) return;
        if (j.ok) {
          setLive(j.run?.found ? { run: j.run, from: liveName(j.from), to: liveName(j.to) } : null);
          setNext(!j.run && j.next ? { next: j.next, from: liveName(j.from) } : null);
          setError(null);
        } else setError(j.error);
      } catch {}
      clearTimeout(timer);
      if (alive && document.visibilityState === "visible") timer = setTimeout(load, 60_000);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void load();
      }
    };
    void load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [train]);
  return { live, next, error };
}

export function dayWord(stamp: string, lang: Lang, t: ReturnType<typeof makeT>): string {
  const d = Date.UTC(
    2000 + Number(stamp.slice(0, 2)),
    Number(stamp.slice(2, 4)) - 1,
    Number(stamp.slice(4, 6)),
  );
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Berlin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  const k = Math.round((d - Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day))) / 86400000);
  return k === 0
    ? t("live.next.today")
    : k === 1
      ? t("live.next.tomorrow")
      : new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
          weekday: "long",
          timeZone: "UTC",
        }).format(new Date(d));
}

export function statusOf(run: LiveRun, t: ReturnType<typeof makeT>) {
  if (run.canc) return { text: t("live.canc"), color: LATE, quiet: false };
  const n = run.late ?? 0;
  return {
    text: n > 0 ? t("live.lateAt", { n, time: clockAfter(run.pd, n) }) : t("live.onTime"),
    color: liveColor(n),
    quiet: n <= 0,
  };
}

export function arrivalOf(run: LiveRun, to: string, t: ReturnType<typeof makeT>) {
  if (run.canc) return null;
  if (run.arrCanc) return { text: t("live.arrCanc", { to }), color: LATE, known: true, quiet: false };
  if (!run.pa) return { text: t("live.arrUnknown"), color: "var(--rule)", known: false, quiet: true };
  if (run.arrLive === false)
    return { text: t("trip.liveNone"), color: "var(--rule)", known: false, quiet: true };
  const n = run.lateArr ?? 0;
  return {
    text: n > 0 ? t("live.lateAt", { n, time: clockAfter(run.pa, n) }) : t("live.onTime"),
    color: liveColor(n),
    known: true,
    quiet: n <= 0,
  };
}

export function LiveNow({
  train,
  lang,
  quiet = false,
  dest,
  origin,
  usualAvg,
  abroadUsualAvg,
  whatNow = false,
}: {
  train: string;
  lang: Lang;
  quiet?: boolean;
  dest?: string;
  origin?: string;
  usualAvg?: number;
  abroadUsualAvg?: number;
  whatNow?: boolean;
}) {
  const t = makeT(lang),
    { live: a, next, error } = useLiveAnswer(train);
  useEffect(() => {
    publishLive(train, a);
    return () => publishLive(train, null);
  }, [train, a]);
  if (!a && next)
    return (
      <p className="ln-next" aria-label={t("live.now.title")}>
        {t("live.next", {
          day: dayWord(next.next.pd, lang, t),
          time: clockOf(next.next.pd),
          from: next.from,
        })}{" "}
        <span>{t("live.next.when", { time: clockOf(next.next.liveFrom) })}</span>
      </p>
    );
  if (!a)
    return !quiet || !error || error === "disabled" ? null : (
      <p className="ln-next ln-quiet">{error === "unknown" ? t("live.none") : t("live.unavailable")}</p>
    );
  const { run, from, to } = a,
    wn = whatNow && whatNowTier(train, run) !== null,
    s = statusOf(run, t),
    arr = arrivalOf(run, to, t);
  const ab = run.abroad?.from ? run.abroad : null;
  const abText = ab
    ? t(
        ab.canc
          ? "live.abroad.canc"
          : !ab.live
            ? "live.abroad.none"
            : (ab.late ?? 0) > 0
              ? "live.abroad.late"
              : "live.abroad.on",
        { from: ab.from!, time: clockOf(ab.pd), n: ab.late ?? 0 },
      )
    : null;
  const plat = run.plat && !run.canc && !run.platChanged ? t("live.plat", { p: run.plat }) : "";
  const othersHref = `${route(lang, "home")}?${new URLSearchParams({ q: `${clockOf(run.pd)} ${from} ${lang === "de" ? "nach" : "to"} ${to}`, r: "1" })}`;
  // Where to claim for a cancelled run: DB's guide for DB trains, the hub's Flix fold for FlixTrain, nothing for WESTbahn.
  const claimHref = isFlixTrain(train)
      ? `${route(lang, "flixtrain")}#${FLIX_RIGHTS_ID}`
      : /^WB\s/i.test(train)
        ? null
        : route(lang, "compensation"),
    beyond = run.arrCanc
      ? t("live.arrCancNote", { to })
      : dest && dest !== to
        ? t("live.beyond", { dest, to })
        : null;
  const liveDelay =
    !run.canc && !run.borderUnknown && run.pa && run.arrLive !== false && !run.arrCanc && run.lateArr != null
      ? run.lateArr
      : null;
  const cmpAvg = run.abroadDest ? abroadUsualAvg : usualAvg;
  const vsText =
    cmpAvg && cmpAvg > 0 && liveDelay && liveDelay > 0
      ? t(
          liveDelay - Math.round(cmpAvg) >= 4
            ? "live.vsWorse"
            : liveDelay - Math.round(cmpAvg) <= -4
              ? "live.vsBetter"
              : "live.vsUsual",
          { avg: fmt1(cmpAvg, lang) },
        )
      : null;
  return (
    <section className="livenow" aria-label={t("live.now.title")} data-state={run.state}>
      <p className="ln-head">
        <span className="ln-dot" aria-hidden="true" />
        {t("live.now.title")}
      </p>
      {run.inbound && run.state !== "running" && run.state !== "arrived" ? (
        <Inbound
          ib={run.inbound}
          dep={ab ? ab.pd : run.pd}
          depLate={ab ? (ab.live ? ab.late : null) : run.late}
          t={t}
        />
      ) : null}
      {abText ? <p className="ln-abroad">{abText}</p> : null}
      <div className="ln-leg">
        <p className="ln-where">
          <span className="ln-lab">{t("live.dep")}</span> <b>{clockOf(run.pd)}</b> {from}
          {plat ? <span className="ln-plat"> · {plat}</span> : null}
        </p>
        {origin && origin !== from && !run.abroad ? (
          <p className="ln-beyond">{t("live.startsHere", { from, origin })}</p>
        ) : null}
        {run.platChanged && run.plat && !run.canc ? (
          <p className="ln-platnew">{t("live.platChanged", { p: run.plat })}</p>
        ) : null}
        {run.borderUnknown ? (
          <p className="ln-status ln-unknown">{t("live.arrUnknown")}</p>
        ) : (
          <p
            className={s.quiet ? "ln-status ln-quietst" : "ln-status"}
            style={{ ["--c" as string]: s.color }}
          >
            {s.text}
          </p>
        )}
        {run.canc && !wn ? (
          <p className="ln-after">
            <Link href={othersHref} prefetch={false}>
              {t("live.others", { from, to })}
            </Link>
            {claimHref ? (
              <Link href={claimHref} prefetch={false}>
                {t("live.claim")}
              </Link>
            ) : null}
          </p>
        ) : null}
      </div>
      {arr ? (
        <div className="ln-leg">
          <p className="ln-where">
            <span className="ln-lab">{t("live.arr")}</span> {run.pa ? <b>{clockOf(run.pa)}</b> : null} {to}
          </p>
          <p
            className={!arr.known ? "ln-status ln-unknown" : arr.quiet ? "ln-status ln-quietst" : "ln-status"}
            style={{ ["--c" as string]: arr.color }}
          >
            {arr.text}
          </p>
          {beyond ? <p className="ln-beyond">{beyond}</p> : null}
        </div>
      ) : null}
      {run.arrCanc && !run.canc && !wn ? (
        <p className="ln-after">
          <Link href={othersHref} prefetch={false}>
            {t("live.others", { from, to })}
          </Link>
          {claimHref ? (
            <Link href={claimHref} prefetch={false}>
              {t("live.claim")}
            </Link>
          ) : null}
        </p>
      ) : null}
      {vsText && !wn ? <p className="ln-vs">{vsText}</p> : null}
      {wn ? <WhatNow train={train} run={run} from={from} to={to} lang={lang} /> : null}
      <p className="ln-src">
        {t("live.now.src", { time: run.asOf ? clockOf(run.asOf) : "" })}
        {ab || run.abroadDest ? ` ${t("live.abroad.src")}` : ""}
      </p>
    </section>
  );
}
