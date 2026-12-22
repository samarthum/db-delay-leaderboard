"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import { useLiveFeed } from "./useLiveFeed";
import Link from "next/link";
import { clockAfter, clockOf } from "@/lib/liveClock";
import { DepartureSource } from "./DepartureAlerts";
import { ArrivalTarget } from "./ArrivalTarget";
import { JourneyEnd } from "./JourneyEnd";
import { RunStops } from "./RunStops";
import { fmt1, fmtDate } from "@/lib/format";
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
  supportsCalls?: boolean;
  arrPlat?: string | null;
  arrPlatChanged?: boolean;
  abroadDest?: boolean;
  asOf?: string;
  upcoming?: string;
  abroad?: { from: string | null; pd: string; late: number | null; live: boolean; canc: boolean } | null;
  borderUnknown?: boolean;
  inbound?: InboundRun | null;
}
export interface NextRun {
  pd: string;
  liveFrom: string;
  estimated?: boolean;
}
type Answer =
  | { ok: true; from: string; to: string; run: LiveRun | null; next?: NextRun | null }
  | { ok: false; error: string };

const FULL_NAME: Record<string, string> = { Frankfurt: "Frankfurt (Oder)" };
export const liveName = (name: string) => FULL_NAME[name] ?? name;
export { clockAfter, clockOf };

export function useLiveAnswer(train: string | null) {
  const j = useLiveFeed<Answer>(train ? `/api/live/?train=${encodeURIComponent(train)}` : null);
  return useMemo(() => ({
    live: j?.ok && j.run?.found ? { run: j.run, from: liveName(j.from), to: liveName(j.to) } : null,
    next: j?.ok && !j.run && j.next ? { next: j.next, from: liveName(j.from) } : null,
    error: !j ? null : !j.ok ? j.error : !j.run?.found && !j.next ? "missing" : null,
  }), [j]);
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

export function LiveNow({
  train,
  lang,
  enabled,
  loading,
  quiet = false,
  dest,
  origin,
  usualDest,
  usualAvg,
  abroadUsualAvg,
  trainPage = false,
  whatNow = false,
}: {
  train: string;
  lang: Lang;
  enabled: boolean;
  loading?: ReactNode;
  quiet?: boolean;
  dest?: string;
  origin?: string;
  usualDest?: string;
  usualAvg?: number;
  abroadUsualAvg?: number;
  trainPage?: boolean;
  whatNow?: boolean;
}) {
  const t = makeT(lang),
    { live: a, next, error } = useLiveAnswer(enabled ? train : null);
  useEffect(() => {
    publishLive(train, a);
    return () => publishLive(train, null);
  }, [train, a]);
  if (!a && next)
    return (
      <p className="ln-next" aria-label={t("live.now.title")}>
        {t(next.next.estimated ? "train.expectedRun" : "live.next", {
          day: dayWord(next.next.pd, lang, t),
          time: clockOf(next.next.pd),
          from: next.from,
        })}{" "}
        <span>{t(next.next.estimated ? "train.liveTime" : "live.next.when", { time: clockOf(next.next.liveFrom) })}</span>
      </p>
    );
  if (!a) {
    if (trainPage && !error) return loading;
    if ((!quiet && !trainPage) || !error || error === "disabled") return null;
    return (
      <p className="ln-next ln-quiet">{error === "unknown" ? t("live.none") : t("live.unavailable")}</p>
    );
  }
  const { run, from, to } = a,
    wn = whatNow && whatNowTier(train, run) !== null,
    arrivalMissing = !run.pa ? t("live.arrUnknown") : run.arrLive === false ? t("trip.liveNone") : undefined;
  const departureDate = `20${run.pd.slice(0, 2)}-${run.pd.slice(2, 4)}-${run.pd.slice(4, 6)}`;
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
    !beyond && (!usualDest || usualDest === to) && cmpAvg && cmpAvg > 0 && liveDelay && liveDelay > 0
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
        {trainPage ? fmtDate(departureDate, lang) : t("live.now.title")}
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
      <div className="journey">
        <JourneyEnd t={t} end="on" station={from} planned={run.pd}
          late={run.late} cancelled={run.canc} platform={run.plat} changed={run.platChanged}
          unavailable={run.borderUnknown ? t("live.arrUnknown") : undefined} />
        {!run.canc ? (
          <JourneyEnd t={t} end="off" station={to} planned={run.pa ?? null}
            late={run.lateArr} cancelled={run.arrCanc} cancelText={t("live.arrCanc", { to })}
            platform={run.arrPlat} changed={run.arrPlatChanged}
            nextDay={Boolean(run.pa && run.pa.slice(0, 6) > run.pd.slice(0, 6))}
            unavailable={arrivalMissing} />
        ) : null}
      </div>
      {trainPage && run.upcoming && <p className="ln-beyond">{t("check.upcoming")} · {run.upcoming}</p>}
      {origin && origin !== from && !run.abroad ? (
        <p className="ln-beyond">{t("live.startsHere", { from, origin })}</p>
      ) : null}
      {!run.canc && beyond ? <p className="ln-beyond">{beyond}</p> : null}
      {(run.canc || run.arrCanc) && !wn ? (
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
      {trainPage && run.asOf && run.pa && !run.borderUnknown && !run.canc && run.state !== "arrived" &&
        <ArrivalTarget key={run.pd + to} lang={lang} from={from} to={to} planned={run.pa}
          late={run.arrLive === false ? null : run.lateArr ?? null} cancelled={run.arrCanc} />}
      {trainPage && run.asOf && !run.borderUnknown && !run.canc && run.late != null &&
        <DepartureSource station={from}
          departure={run.pd} asOf={run.asOf} late={run.late} />}
      {trainPage && run.supportsCalls ? (
        <RunStops train={train} departure={run.pd} from={from} lang={lang} />
      ) : null}
    </section>
  );
}
