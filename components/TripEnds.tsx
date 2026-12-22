"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { DepartureSource, TrainAlertPanel } from "./DepartureAlerts";
import { ArrivalTarget } from "./ArrivalTarget";
import { JourneyEnd } from "./JourneyEnd";
import { LastWeek } from "./LastWeek";
import type { PageWeek } from "@/lib/last7";
import { useLiveFeed } from "./useLiveFeed";
import { usePageStops, useStops } from "./TrainStops";
import { publishLive } from "@/lib/liveShare";
import { fmt1, fmtDuration, fmtShare } from "@/lib/format";
import Link from "next/link";
import { route, type Lang } from "@/lib/i18n";
import { makeT, type Key } from "@/lib/t";

import { countryOf, hasHistory, type RawStop, type StopsIndex } from "@/lib/routeSearch";
import { shortStation } from "@/lib/routeSlug";
import { tripFromUrl, tripQuery, type TripParams } from "@/lib/trip";
import { RouteName } from "./Arrow";
import { claimFormHref, supportsDbClaim } from "@/lib/claimLink";
import { clockAfter, clockOf, dayWord, LiveNow } from "./LiveNow";
import { TrackedLink } from "./WhatNow";
import { Inbound, type InboundRun } from "./Inbound";

export interface TripEnd {
  pt: string;
  late: number | null;
  live: boolean;
  canc: boolean;
  plat: string | null;
  platChanged: boolean;
  src: "db" | "transitous";
  forecast?: boolean;
}
type TripAnswer =
  | {
      ok: true;
      train: string;
      run: {
        asOf: string;
        on: TripEnd | null;
        off: TripEnd | null;
        pd: string;
        pa: string;
        abroad: boolean;
        inbound?: InboundRun | null;
      } | null;
      next?: { pd: string; liveFrom: string; estimated?: boolean; daysKnown?: boolean } | null;
    }
  | { ok: false; error: string };

const SOURCE_SHORT: Record<string, string> = {
  NL: "Rijden de Treinen",
  BE: "Infrabel",
  CH: "opentransportdata.swiss",
};
const NAMED = new Set([
  "NL",
  "BE",
  "LU",
  "FR",
  "CH",
  "AT",
  "CZ",
  "PL",
  "DK",
  "SE",
  "IT",
  "HU",
  "SI",
  "HR",
  "SK",
]);
export const countryName = (cc: string, t: ReturnType<typeof makeT>) =>
  t(NAMED.has(cc) ? (`cc.${cc}` as Key) : "cc.other");
const clock = (m: number) =>
  `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}:${String((((m % 1440) + 1440) % 1440) % 60).padStart(2, "0")}`;

export function useTripParams(): TripParams | null | undefined {
  const [trip, setTrip] = useState<TripParams | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setTrip(tripFromUrl(window.location.search));
    read();
    window.addEventListener("popstate", read);
    window.addEventListener("gp:url", read);
    return () => {
      window.removeEventListener("popstate", read);
      window.removeEventListener("gp:url", read);
    };
  }, []);
  return trip;
}

export function tripRecords(
  idx: StopsIndex,
  train: string,
  on: string,
  off: string,
): { a: RawStop; b: RawStop; first: boolean } | null {
  const [type, num] = train.split(" ");
  const match = (s: RawStop, target: string) => {
    const n = idx.raw.stations[s[0]];
    return n === target || shortStation(n) === shortStation(target);
  };
  for (const tr of idx.raw.trains) {
    if (tr[0] !== type || tr[1] !== num) continue;
    const a = tr[2].find((s) => match(s, on) && s[1] !== null);
    const b = a ? tr[2].find((s) => match(s, off) && s[2] !== null && s[8] > a[8]) : undefined;
    if (a && b) return { a, b, first: tr[2][0] === a };
  }
  return null;
}

function useValidTrip(train: string) {
  const trip = useTripParams(), idx = useStops();
  const valid = !trip ? false : !idx ? null : Boolean(tripRecords(idx, train, trip.on, trip.off));
  return { trip, valid };
}

type StopHistory =
  | { kind: "data"; avg: number; latePct: number; cancPct: number | null; isArrAtDep: boolean }
  | { kind: "empty"; text: string };
function stopHistory(
  idx: StopsIndex,
  s: RawStop,
  end: "on" | "off",
  t: ReturnType<typeof makeT>,
  first = false,
): StopHistory {
  const cc = countryOf(idx, s[0]);
  if (cc && !hasHistory(idx, s[0]))
    return { kind: "empty", text: t("trip.histNoneShort", { country: countryName(cc, t) }) };
  if (end === "on" && s[2] === null) {
    const d = s[9];
    if (d && d[1] !== null && d[2] !== null)
      return { kind: "data", avg: d[2], latePct: d[1], cancPct: null, isArrAtDep: false };
    // A boarding-only intermediate stop has no public arrival either.
    if (!cc && !first) return { kind: "empty", text: t("wk.sr.unmeasured") };
    return { kind: "empty", text: cc ? t("trip.histFewShort") : t("trip.histStartShort") };
  }
  if (s[5] === null || s[6] === null) return { kind: "empty", text: t("trip.histFewShort") };
  return {
    kind: "data",
    avg: s[6],
    latePct: s[5],
    cancPct: cc && s[7] !== null && s[7] >= 5 ? s[7] : null,
    isArrAtDep: end === "on" && !cc,
  };
}

const reported = (e?: TripEnd | null) => Boolean(e && (e.canc || (e.live && e.late !== null)));

function ConnectionLink({ train, lang, at }: { train: string; lang: Lang; at?: string }) {
  const t = makeT(lang);
  return (
    <Link
      className="rowlink train-change"
      href={route(lang, "change") + "?t=" + encodeURIComponent(train) + (at ? "&at=" + encodeURIComponent(at) : "")}
      prefetch={false}
    >
      <span>{at ? t("cx.checkAt", { station: shortStation(at) }) : t("cx.checkTrain", { train })}</span>
    </Link>
  );
}

function TripEnds({ train, lang, trip, changes }: {
  train: string; lang: Lang; trip: TripParams; changes: string[];
}) {
  const t = makeT(lang), idx = useStops();
  const onTrainPage = Boolean(usePageStops());
  const recs = idx ? tripRecords(idx, train, trip.on, trip.off) : null;
  const apiOn = idx && recs ? idx.raw.stations[recs.a[0]] : null,
    apiOff = idx && recs ? idx.raw.stations[recs.b[0]] : null;
  const at = apiOff && changes.find((s) => s === apiOff || shortStation(s) === shortStation(apiOff));
  const ans = useLiveFeed<TripAnswer>(apiOn && apiOff
    ? `/api/live/?${new URLSearchParams({ train, on: apiOn, off: apiOff })}` : null);
  const reading = ans?.ok ? ans.run : null;
  const run = reading && (reported(reading.on) || reported(reading.off)) ? reading : null;
  const next = ans?.ok ? ans.next : null;
  useEffect(() => {
    if (!apiOn || !apiOff || !onTrainPage) return;
    // A boarding stop cancellation does not imply cancellation of the whole train.
    const arrival = run?.off;
    publishLive(train, run && !run.on?.canc && arrival && reported(arrival) ? {
      from: shortStation(apiOn), to: shortStation(apiOff),
      query: tripQuery({ on: apiOn, off: apiOff }),
      run: { found: true, pd: run.pd, pa: arrival.pt, lateArr: arrival.late, arrCanc: arrival.canc },
    } : null);
    return () => publishLive(train, null);
  }, [train, run, apiOn, apiOff, onTrainPage]);
  if (!idx || !recs) return null;
  const dwell = (s: RawStop) =>
    s[1] !== null && s[2] !== null && (s[1] - s[2] + 1440) % 1440 < 60 ? (s[1] - s[2] + 1440) % 1440 : 0;
  const offDur = recs.b[8] - (recs.a[8] + dwell(recs.a)),
    clockDur = ((((recs.b[2] as number) - (recs.a[1] as number)) % 1440) + 1440) % 1440;
  const durMin = !reading && clockDur > 0 && clockDur < 1440 && Math.abs(offDur - clockDur) <= 2 ? clockDur : 0;
  const ends: {
    key: "on" | "off";
    s: RawStop;
    planned: number;
    e: TripEnd | null;
    hist: StopHistory;
  }[] = [
    {
      key: "on",
      s: recs.a,
      planned: recs.a[1] as number,
      e: reading?.on ?? null,
      hist: stopHistory(idx, recs.a, "on", t, recs.first),
    },
    {
      key: "off",
      s: recs.b,
      planned: recs.b[2] as number,
      e: reading?.off ?? null,
      hist: stopHistory(idx, recs.b, "off", t),
    },
  ];

  const srcs = [
    ...new Set(
      ends
        .map((x) => countryOf(idx, x.s[0]))
        .filter((cc): cc is string =>
          Boolean(cc && (idx.raw.sources ?? []).includes(cc) && SOURCE_SHORT[cc]),
        ),
    ),
  ];
  const credits = [
    ...new Set([
      ...ends.flatMap(({ e }) => e && reported(e) ? [e.src === "db" ? "DB" : "Transitous"] : []),
      ...srcs.map((cc) => SOURCE_SHORT[cc]),
    ]),
  ];
  const failed = ans && !ans.ok && ans.error !== "disabled";
  const missing = (reading && !run) || failed;
  const nextDay = reading?.on && reading.off
    ? reading.off.pt.slice(0, 6) > reading.on.pt.slice(0, 6)
    : ends[1].planned < ends[0].planned;

  return (
    <section tabIndex={-1} className="livenow trip" aria-labelledby="trip-h" data-state={run ? "live" : "plan"}>
      <div className="tr-top">
        <p className="ln-head" id="trip-h">
          {run ? <span className="ln-dot" aria-hidden="true" /> : null}
          <span>{t("trip.title")}:</span>{" "}
          <span className="tr-route">
            <RouteName from={shortStation(trip.on)} to={shortStation(trip.off)} word={t("route.to")} />
          </span>
          {durMin > 0 ? <span className="tr-dur"> · {fmtDuration(durMin, lang)}</span> : null}
        </p>
        {onTrainPage ? (
          <div className="tr-acts">
            <button
              type="button"
              className="tr-act"
              onClick={() => window.dispatchEvent(new Event("gp:own-open"))}
            >
              {t("trip.change")}
            </button>
            <button
              type="button"
              className="tr-act"
              onClick={() => {
                window.history.pushState(null, "", window.location.pathname);
                window.dispatchEvent(new Event("gp:url"));
              }}
            >
              {t("trip.fullTrain")}
            </button>
          </div>
        ) : null}
      </div>
      {!ans ? <p className="tr-when" role="status">{t("check.loading")}</p> : null}
      {missing ? <p className="tr-when">{t(failed ? "live.unavailable" : "check.noLive")}</p> : null}
      {!reading && ans?.ok ? (
        <p className="tr-when">
          {next?.daysKnown
            ? t(next.estimated ? "train.possibleLeg" : "trip.liveNext", {
                day: dayWord(next.pd, lang, t),
                time: clockOf(next.pd),
                from: clockOf(next.liveFrom),
              })
            : t("trip.liveFrom", { time: clock(((recs.a[1] as number) - 180 + 1440) % 1440) })}
        </p>
      ) : null}
      {run?.inbound && run.on ? (
        <Inbound ib={run.inbound} dep={run.on.pt} depLate={run.on.live ? run.on.late : null} t={t} />
      ) : null}
      <p className="ln-head">{t(run ? "trip.colLive" : reading ? "trip.colPlan" : "check.usual")}</p>
      <div className="journey">
        {ends.map(({ key, s, planned, e }) => (
          <JourneyEnd key={key} t={t} end={key} station={shortStation(idx.raw.stations[s[0]])}
            planned={e?.pt ?? null} usualTime={clock(planned)}
            late={e?.late} platform={e?.plat} changed={e?.platChanged} cancelled={e?.canc}
            live={!!run} nextDay={key === "off" && nextDay}
            unavailable={reported(e) ? undefined : t("trip.liveNone")} />
        ))}
      </div>
      {run || credits.length > 0 ? (
        <p className="ln-src">
          {run ? t("trip.updated", { time: clockOf(run.asOf) }) : ""}
          {run && credits.length > 0 ? " · " : ""}
          {credits.join(" · ")}
        </p>
      ) : null}
      {onTrainPage && apiOn && apiOff && run?.off && !run.on?.canc &&
        <ArrivalTarget key={run.off.pt} lang={lang} from={shortStation(apiOn)} to={shortStation(apiOff)}
          planned={run.off.pt} cancelled={run.off.canc}
          late={run.off.live && (run.off.src !== "db" || run.off.forecast) ? run.off.late : null} />}
      {onTrainPage && apiOn && apiOff && run?.on?.src === "db" && !run.on.canc && run.on.late != null &&
        <DepartureSource station={apiOn} off={apiOff}
          departure={run.on.pt} asOf={run.asOf} late={run.on.late} />}
      {at ? <ConnectionLink train={train} lang={lang} at={at} /> : null}
      <div className="stop-history">
        <p className="ln-head">{t("trip.colUsual")}</p>
        {ends.map(({ key, s, hist }) => (
          <div className="ln-hist" key={key}>
            <span>{shortStation(idx.raw.stations[s[0]])}
              <small>{t(key === "off" || (hist.kind === "data" && hist.isArrAtDep) ? "live.arr" : "live.dep")}</small>
            </span>
            {hist.kind === "data" ? (
              <span>
                <b className="num">{hist.avg < 0
                  ? t("trip.histEarly", { x: fmt1(-hist.avg, lang) })
                  : t("list.avg", { x: fmt1(hist.avg, lang) })}</b>
                <small>{t("list.late15", { pct: fmtShare(hist.latePct, lang) })}</small>
                {hist.cancPct !== null ? <small>{t("trip.histCancShort", { canc: fmtShare(hist.cancPct, lang) })}</small> : null}
              </span>
            ) : <small>{hist.text}</small>}
          </div>
        ))}
      </div>
      {run && apiOn && apiOff && supportsDbClaim(train) &&
        (run.on?.canc || run.off?.canc || (run.off?.live && (run.off.late ?? 0) >= 60)) ? (
        <p className="tr-claim">
          <TrackedLink
            name="trip-claimform"
            href={claimFormHref(lang, {
              train,
              on: apiOn,
              off: apiOff,
              pd: run.pd,
              act:
                run.off?.live && !run.off.canc && run.off.late != null ? clockAfter(run.off.pt, run.off.late) : undefined,
              asOf: run.asOf,
            })}
          >
            {t("cf.link")}
          </TrackedLink>
        </p>
      ) : null}
    </section>
  );
}

export function TripOrLive({ train, lang, live, changes = [], trainPage, unavailable }: {
  train: string; lang: Lang; changes?: string[];
  trainPage?: boolean; unavailable?: boolean;
  live?: Omit<ComponentProps<typeof LiveNow>, "train" | "lang" | "enabled" | "trainPage">;
}) {
  const { trip, valid } = useValidTrip(train);
  // Keep the first reading mounted through hydration. Wait for the stop pair
  // before subscribing so a shared trip never starts a second, whole-run feed.
  const journey = trip && valid
    ? <TripEnds key={tripQuery(trip)} train={train} lang={lang} trip={trip} changes={changes} />
    : live ? <LiveNow train={train} lang={lang} trainPage={trainPage} {...live}
        enabled={trip !== undefined && valid !== null} />
    : unavailable ? <p className="ln-next ln-quiet">{makeT(lang)("live.none")}</p> : null;
  return (
    <>
      {trainPage ? <TrainAlertPanel train={train} lang={lang}>{journey}</TrainAlertPanel> : journey}
      {changes.length && !valid ? <ConnectionLink train={train} lang={lang} /> : null}
    </>
  );
}

export function TrainWeekHistory({
  train,
  initial,
  from,
  to,
  lang,
  compact,
  endsAbroad,
  startsAbroad,
}: {
  train: string;
  initial?: PageWeek;
  from: string;
  to: string;
  lang: Lang;
  compact?: boolean;
  endsAbroad: boolean;
  startsAbroad: boolean;
}) {
  const { trip, valid } = useValidTrip(train);
  if (valid === null) return null;
  return trip && valid ? (
    <>
      <LastWeek key={tripQuery(trip)} train={train} trip={trip} lang={lang} compact />
      <p className="tr-scope">{makeT(lang)("trip.wholeTrain", { train, from, to })}</p>
    </>
  ) : (
    <LastWeek key={train} train={train} lang={lang} origin={from} dest={to} initial={initial}
      compact={compact} endsAbroad={endsAbroad} startsAbroad={startsAbroad} />
  );
}
