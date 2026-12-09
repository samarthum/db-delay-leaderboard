"use client";

import { useEffect, useState, type ReactNode } from "react";
import { delayColor, LATE, liveColor } from "@/lib/colors";
import { fmt1, fmtDuration, fmtShare } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { makeT, type Key } from "@/lib/t";
import { loadStops } from "@/lib/searchClient";
import { countryOf, hasHistory, type RawStop, type StopsIndex } from "@/lib/routeSearch";
import { shortStation } from "@/lib/routeSlug";
import { tripFromUrl, type TripParams } from "@/lib/trip";
import { RouteName } from "./Arrow";
import { claimFormHref } from "@/lib/claimLink";
import { clockAfter, clockOf, dayWord } from "./LiveNow";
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
      next?: { pd: string; liveFrom: string; daysKnown?: boolean } | null;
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
): { a: RawStop; b: RawStop } | null {
  const [type, num] = train.split(" ");
  const match = (s: RawStop, target: string) => {
    const n = idx.raw.stations[s[0]];
    return n === target || shortStation(n) === shortStation(target);
  };
  for (const tr of idx.raw.trains) {
    if (tr[0] !== type || tr[1] !== num) continue;
    const a = tr[2].find((s) => match(s, on) && s[1] !== null);
    const b = a ? tr[2].find((s) => match(s, off) && s[2] !== null && s[8] > a[8]) : undefined;
    if (a && b) return { a, b };
  }
  return null;
}

function useValidTrip(train: string) {
  const trip = useTripParams(),
    [valid, setValid] = useState<boolean | null>(null);
  useEffect(() => {
    if (!trip) {
      setValid(false);
      return;
    }
    let on = true;
    setValid(null);
    loadStops().then(
      (idx) => on && setValid(Boolean(tripRecords(idx, train, trip.on, trip.off))),
      () => on && setValid(false),
    );
    return () => {
      on = false;
    };
  }, [trip, train]);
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
): StopHistory {
  const cc = countryOf(idx, s[0]);
  if (cc && !hasHistory(idx, s[0]))
    return { kind: "empty", text: t("trip.histNoneShort", { country: countryName(cc, t) }) };
  if (end === "on" && s[2] === null) {
    const d = s[9];
    return d && d[1] !== null && d[2] !== null
      ? { kind: "data", avg: d[2], latePct: d[1], cancPct: null, isArrAtDep: false }
      : { kind: "empty", text: cc ? t("trip.histFewShort") : t("trip.histStartShort") };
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

function statusText(e: TripEnd, t: ReturnType<typeof makeT>) {
  if (e.canc) return { text: t("live.canc"), color: LATE, quiet: false };
  if (!e.live) return { text: t("trip.liveNone"), color: "var(--rule)", quiet: true };
  const n = e.late ?? 0;
  return {
    text: n > 0 ? t("live.lateAt", { n, time: clockAfter(e.pt, n) }) : t("live.onTime"),
    color: liveColor(n),
    quiet: n <= 0,
  };
}

export function TripEnds({ train, lang, trip }: { train: string; lang: Lang; trip: TripParams }) {
  const t = makeT(lang),
    [idx, setIdx] = useState<StopsIndex | null>(null),
    [ans, setAns] = useState<TripAnswer | null>(null),
    [onTrainPage, setOnTrainPage] = useState(false);
  useEffect(() => {
    setOnTrainPage(/^\/(?:de\/zug|train)\//.test(window.location.pathname));
  }, []);
  useEffect(() => {
    let on = true;
    loadStops().then(
      (x) => on && setIdx(x),
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, []);
  const recs = idx ? tripRecords(idx, train, trip.on, trip.off) : null;
  const apiOn = idx && recs ? idx.raw.stations[recs.a[0]] : null,
    apiOff = idx && recs ? idx.raw.stations[recs.b[0]] : null;

  useEffect(() => {
    if (!apiOn || !apiOff) return;
    let alive = true,
      timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const j = (await (
          await fetch(`/api/live/?${new URLSearchParams({ train, on: apiOn, off: apiOff })}`)
        ).json()) as TripAnswer;
        if (alive) setAns(j);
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
  }, [train, apiOn, apiOff]);

  if (!idx || !recs) return null;
  const run = ans?.ok ? ans.run : null,
    next = ans?.ok ? (ans.next ?? null) : null,
    liveOff = ans && !ans.ok && ans.error === "disabled";
  const dwell = (s: RawStop) =>
    s[1] !== null && s[2] !== null && (s[1] - s[2] + 1440) % 1440 < 60 ? (s[1] - s[2] + 1440) % 1440 : 0;
  const offDur = recs.b[8] - (recs.a[8] + dwell(recs.a)),
    clockDur = ((((recs.b[2] as number) - (recs.a[1] as number)) % 1440) + 1440) % 1440;
  const durMin = clockDur > 0 && clockDur < 1440 && Math.abs(offDur - clockDur) <= 2 ? clockDur : 0;
  const ends: {
    key: "on" | "off";
    s: RawStop;
    planned: number;
    e: TripEnd | null;
    label: Key;
    hist: StopHistory;
  }[] = [
    {
      key: "on",
      s: recs.a,
      planned: recs.a[1] as number,
      e: run?.on ?? null,
      label: "live.dep",
      hist: stopHistory(idx, recs.a, "on", t),
    },
    {
      key: "off",
      s: recs.b,
      planned: recs.b[2] as number,
      e: run?.off ?? null,
      label: "live.arr",
      hist: stopHistory(idx, recs.b, "off", t),
    },
  ];
  const offHist = ends[1].hist,
    abroadHere = ends.some((x) => countryOf(idx, x.s[0]) !== null);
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
      ...(run ? [abroadHere ? "DB, Transitous" : "DB"] : abroadHere ? ["Transitous"] : []),
      ...srcs.map((cc) => SOURCE_SHORT[cc]),
    ]),
  ];
  const expectTime =
    !run && offHist.kind === "data" && offHist.avg >= 1
      ? clock((recs.b[2] as number) + Math.round(offHist.avg))
      : null;

  return (
    <section className="livenow trip" aria-labelledby="trip-h" data-state={run ? "live" : "plan"}>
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
      {!run && ans?.ok && !liveOff ? (
        <p className="tr-when">
          {next?.daysKnown
            ? t("trip.liveNext", {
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
      <div className="tr-cols" aria-hidden="true">
        <span>{run ? t("trip.colLive") : t("trip.colPlan")}</span>
        <span>{t("trip.colUsual")}</span>
      </div>
      <div className="tr-legs">
        {ends.map(({ key, s, planned, e, label, hist }) => {
          const st = e ? statusText(e, t) : null,
            plat = e?.plat && !e.canc ? t("live.plat", { p: e.plat }) : "";
          return (
            <div className="ln-leg" key={key} data-end={key}>
              <div className={hist.kind === "data" ? "tr-row" : "tr-row tr-row-empty"}>
                <div className="tr-left">
                  <p className="ln-where">
                    <span className="visually-hidden">{t(label)} </span>
                    <b className="tr-clock num">{e ? clockOf(e.pt) : clock(planned)}</b>{" "}
                    <span className="tr-st">{shortStation(idx.raw.stations[s[0]])}</span>
                    {plat ? <span className="ln-plat"> · {plat}</span> : null}
                  </p>
                </div>
                <div className="ln-hist">
                  {hist.kind === "data" ? (
                    <>
                      <span className="visually-hidden">{t("trip.colUsual")}: </span>
                      <b className="tr-avg num" style={{ ["--c" as string]: delayColor(hist.avg) }}>
                        {hist.avg < 0
                          ? t("trip.histEarly", { x: fmt1(-hist.avg, lang) })
                          : t("list.avg", { x: fmt1(hist.avg, lang) })}
                      </b>
                      <small className="tr-sub">
                        {t("list.late15", { pct: fmtShare(hist.latePct, lang) })}
                      </small>
                      {hist.cancPct !== null ? (
                        <small className="tr-sub">
                          {t("trip.histCancShort", { canc: fmtShare(hist.cancPct, lang) })}
                        </small>
                      ) : null}
                    </>
                  ) : (
                    <small className="tr-empty">{hist.text}</small>
                  )}
                </div>
              </div>
              {e?.platChanged && e.plat && !e.canc ? (
                <p className="ln-platnew">{t("live.platChanged", { p: e.plat })}</p>
              ) : null}
              {st ? (
                <p
                  className={
                    !e?.live && !e?.canc
                      ? "ln-status ln-unknown"
                      : st.quiet
                        ? "ln-status ln-quietst"
                        : "ln-status"
                  }
                  style={{ ["--c" as string]: st.color }}
                >
                  {st.text}
                </p>
              ) : run ? (
                <p className="ln-status ln-unknown">{t("trip.liveNone")}</p>
              ) : null}
            </div>
          );
        })}
      </div>
      {expectTime ? <p className="tr-expect">{t("trip.expectArr", { time: expectTime })}</p> : null}
      {run && apiOn && apiOff && (run.on?.canc || run.off?.canc || (run.off?.live && (run.off.late ?? 0) >= 60)) ? (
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
      {run || credits.length > 0 ? (
        <p className="ln-src">
          {run ? t("trip.updated", { time: clockOf(run.asOf) }) : ""}
          {run && credits.length > 0 ? " · " : ""}
          {credits.join(" · ")}
        </p>
      ) : null}
    </section>
  );
}

export function TripOrLive({ train, lang, fallback }: { train: string; lang: Lang; fallback: ReactNode }) {
  const { trip, valid } = useValidTrip(train);
  if (trip === undefined || (trip && valid === null)) return null;
  return trip && valid ? <TripEnds train={train} lang={lang} trip={trip} /> : <>{fallback}</>;
}

export function WholeTrainDivider({
  train,
  from,
  to,
  lang,
}: {
  train: string;
  from: string;
  to: string;
  lang: Lang;
}) {
  const { trip, valid } = useValidTrip(train);
  return trip && valid ? (
    <p className="tr-scope">{makeT(lang)("trip.wholeTrain", { train, from, to })}</p>
  ) : null;
}
