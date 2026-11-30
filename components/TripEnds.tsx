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
import { clockAfter, clockOf, dayWord } from "./LiveNow";

/** One end of today's trip as /api/live/?train=&on=&off= sends it (stamps are Berlin wall clock, yyMMddHHmm). */
export interface TripEnd {
  pt: string;
  late: number | null;
  live: boolean;
  canc: boolean;
  plat: string | null;
  platChanged: boolean;
  src: "db" | "transitous";
}
interface TripNext {
  pd: string;
  liveFrom: string;
  daysKnown?: boolean;
}
type TripAnswer =
  | {
      ok: true;
      train: string;
      run: { asOf: string; on: TripEnd | null; off: TripEnd | null; pd: string; pa: string; abroad: boolean } | null;
      next?: TripNext | null;
    }
  | { ok: false; error: string };

const REFRESH_MS = 60_000;
const SOURCE_SHORT: Record<string, string> = { NL: "Rijden de Treinen", BE: "Infrabel", CH: "opentransportdata.swiss" };

/** The visitor's own trip on a train page or search card: on/off stops from the address (?on=&off=). undefined until read. */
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

/** The stop records for `on` and `off` on this train, in running order, or null. */
export function tripRecords(idx: StopsIndex, train: string, on: string, off: string): { a: RawStop; b: RawStop } | null {
  const [type, num] = train.split(" ");
  const name = (s: RawStop) => idx.raw.stations[s[0]];
  const match = (s: RawStop, target: string) => {
    const n = name(s);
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

const NAMED = new Set(["NL", "BE", "LU", "FR", "CH", "AT", "CZ", "PL", "DK", "SE", "IT", "HU", "SI", "HR", "SK"]);
export function countryName(cc: string, t: ReturnType<typeof makeT>): string {
  return t(NAMED.has(cc) ? (`cc.${cc}` as Key) : "cc.other");
}

type StopHistory =
  | { kind: "data"; avg: number; latePct: number; cancPct: number | null; isArrAtDep: boolean }
  | { kind: "empty"; text: string };

function stopHistory(idx: StopsIndex, s: RawStop, end: "on" | "off", t: ReturnType<typeof makeT>): StopHistory {
  const cc = countryOf(idx, s[0]);
  if (cc && !hasHistory(idx, s[0])) return { kind: "empty", text: t("trip.histNoneShort", { country: countryName(cc, t) }) };
  // Where the train starts there is no arrival: abroad the departure figures, in Germany none (arrivals only).
  if (end === "on" && s[2] === null) {
    const d = s[9];
    if (d && d[1] !== null && d[2] !== null) return { kind: "data", avg: d[2], latePct: d[1], cancPct: null, isArrAtDep: false };
    return { kind: "empty", text: cc ? t("trip.histFewShort") : t("trip.histStartShort") };
  }
  if (s[5] === null || s[6] === null) return { kind: "empty", text: t("trip.histFewShort") };
  const cancPct = cc && s[7] !== null && s[7] >= 5 ? s[7] : null;
  return { kind: "data", avg: s[6], latePct: s[5], cancPct, isArrAtDep: end === "on" && !cc };
}

function statusText(e: TripEnd, t: ReturnType<typeof makeT>): { text: string; color: string; quiet: boolean } {
  if (e.canc) return { text: t("live.canc"), color: LATE, quiet: false };
  if (!e.live) return { text: t("trip.liveNone"), color: "var(--rule)", quiet: true };
  const n = e.late ?? 0;
  return { text: n > 0 ? t("live.lateAt", { n, time: clockAfter(e.pt, n) }) : t("live.onTime"), color: liveColor(n), quiet: n <= 0 };
}

const clock = (m: number) => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, "0")}:${String(((m % 1440) + 1440) % 1440 % 60).padStart(2, "0")}`;

/**
 * "Your trip": a printed-timetable leg view for the stops you get on and off at, on either side of the border.
 * Each stop shows its planned clock time, live status when running (DB in Germany, Transitous abroad), and a
 * scannable historical delay figure on the right instead of prose walls.
 */
export function TripEnds({ train, lang, trip }: { train: string; lang: Lang; trip: TripParams }) {
  const t = makeT(lang);
  const [idx, setIdx] = useState<StopsIndex | null>(null);
  const [ans, setAns] = useState<TripAnswer | null>(null);
  const [onTrainPage, setOnTrainPage] = useState(false);

  useEffect(() => {
    setOnTrainPage(/^\/(?:de\/zug|train)\//.test(window.location.pathname));
  }, []);

  useEffect(() => {
    let on = true;
    loadStops().then((x) => on && setIdx(x), () => undefined);
    return () => {
      on = false;
    };
  }, []);

  const recs = idx ? tripRecords(idx, train, trip.on, trip.off) : null;
  // Send canonical stops.json station names to /api/live/ so short URL forms (e.g. "Frankfurt Hbf") match live too.
  const apiOn = idx && recs ? idx.raw.stations[recs.a[0]] : null;
  const apiOff = idx && recs ? idx.raw.stations[recs.b[0]] : null;

  useEffect(() => {
    if (!apiOn || !apiOff) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const r = await fetch(`/api/live/?${new URLSearchParams({ train, on: apiOn, off: apiOff }).toString()}`);
        const j = (await r.json()) as TripAnswer;
        if (alive) setAns(j);
      } catch {
        /* offline or no function on this host */
      }
      clearTimeout(timer);
      if (alive && document.visibilityState === "visible") timer = setTimeout(load, REFRESH_MS);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void load();
      }
    };
    void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [train, apiOn, apiOff]);

  if (!idx || !recs) return null;

  const run = ans && ans.ok ? ans.run : null;
  const next = ans && ans.ok ? ans.next ?? null : null;
  const liveOff = ans && !ans.ok && ans.error === "disabled";

  const dwell = (s: RawStop) => (s[1] !== null && s[2] !== null && (s[1] - s[2] + 1440) % 1440 < 60 ? (s[1] - s[2] + 1440) % 1440 : 0);
  const offDur = recs.b[8] - (recs.a[8] + dwell(recs.a));
  const clockDur = ((((recs.b[2] as number) - (recs.a[1] as number)) % 1440) + 1440) % 1440;
  // Only show duration when per-stop mode times and median offsets agree (avoids mixed-variant contradictions).
  const durMin = clockDur > 0 && clockDur < 1440 && Math.abs(offDur - clockDur) <= 2 ? clockDur : 0;

  const ends: { key: "on" | "off"; s: RawStop; planned: number; e: TripEnd | null; label: Key; hist: StopHistory }[] = [
    { key: "on", s: recs.a, planned: recs.a[1] as number, e: run ? run.on : null, label: "live.dep", hist: stopHistory(idx, recs.a, "on", t) },
    { key: "off", s: recs.b, planned: recs.b[2] as number, e: run ? run.off : null, label: "live.arr", hist: stopHistory(idx, recs.b, "off", t) },
  ];

  const offHist = ends[1].hist;
  const abroadHere = ends.some((x) => countryOf(idx, x.s[0]) !== null);
  const srcs = ends
    .map((x) => countryOf(idx, x.s[0]))
    .filter((cc): cc is string => Boolean(cc && (idx.raw.sources ?? []).includes(cc) && SOURCE_SHORT[cc]))
    .filter((cc, i, all) => all.indexOf(cc) === i);
  const credits = [
    ...(run ? [abroadHere ? "DB, Transitous" : "DB"] : abroadHere ? ["Transitous"] : []),
    ...srcs.map((cc) => SOURCE_SHORT[cc]),
  ].filter((x, i, a) => a.indexOf(x) === i);

  const liveFromMin = ((recs.a[1] as number) - 180 + 1440) % 1440;
  // When not live, show the typical arrival clock time based on historical average; when live, the live row already shows expected clock time.
  const expectTime = !run && offHist.kind === "data" && offHist.avg >= 1 ? clock((recs.b[2] as number) + Math.round(offHist.avg)) : null;

  function clearTrip() {
    window.history.pushState(null, "", window.location.pathname);
    window.dispatchEvent(new Event("gp:url"));
  }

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
            <button type="button" className="tr-act" onClick={() => window.dispatchEvent(new Event("gp:own-open"))}>
              {t("trip.change")}
            </button>
            <button type="button" className="tr-act" onClick={clearTrip}>
              {t("trip.fullTrain")}
            </button>
          </div>
        ) : null}
      </div>

      {!run && ans && ans.ok && !liveOff ? (
        <p className="tr-when">
          {next && next.daysKnown
            ? t("trip.liveNext", { day: dayWord(next.pd, lang, t), time: clockOf(next.pd), from: clockOf(next.liveFrom) })
            : t("trip.liveFrom", { time: clock(liveFromMin) })}
        </p>
      ) : null}

      <div className="tr-cols" aria-hidden="true">
        <span>{run ? t("trip.colLive") : t("trip.colPlan")}</span>
        <span>{t("trip.colUsual")}</span>
      </div>

      <div className="tr-legs">
        {ends.map(({ key, s, planned, e, label, hist }) => {
          const st = e ? statusText(e, t) : null;
          const name = shortStation(idx.raw.stations[s[0]]);
          const plat = e && e.plat && !e.canc ? t("live.plat", { p: e.plat }) : "";
          return (
            <div className="ln-leg" key={key} data-end={key}>
              <div className={hist.kind === "data" ? "tr-row" : "tr-row tr-row-empty"}>
                <div className="tr-left">
                  <p className="ln-where">
                    <span className="visually-hidden">{t(label)} </span>
                    <b className="tr-clock num">{e ? clockOf(e.pt) : clock(planned)}</b> <span className="tr-st">{name}</span>
                    {plat ? <span className="ln-plat"> · {plat}</span> : null}
                  </p>
                </div>
                <div className="ln-hist">
                  {hist.kind === "data" ? (
                    <>
                      <span className="visually-hidden">{t("trip.colUsual")}: </span>
                      <b className="tr-avg num" style={{ ["--c" as string]: delayColor(hist.avg) }}>
                        {hist.avg < 0 ? t("trip.histEarly", { x: fmt1(-hist.avg, lang) }) : t("list.avg", { x: fmt1(hist.avg, lang) })}
                      </b>
                      <small className="tr-sub">{t("list.late15", { pct: fmtShare(hist.latePct, lang) })}</small>
                      {hist.cancPct !== null ? <small className="tr-sub">{t("trip.histCancShort", { canc: fmtShare(hist.cancPct, lang) })}</small> : null}
                    </>
                  ) : (
                    <small className="tr-empty">{hist.text}</small>
                  )}
                </div>
              </div>
              {e && e.platChanged && e.plat && !e.canc ? <p className="ln-platnew">{t("live.platChanged", { p: e.plat })}</p> : null}
              {st ? (
                <p className={!e?.live && !e?.canc ? "ln-status ln-unknown" : st.quiet ? "ln-status ln-quietst" : "ln-status"} style={{ ["--c" as string]: st.color }}>
                  {st.text}
                </p>
              ) : run ? (
                <p className="ln-status ln-unknown">{t("trip.liveNone")}</p>
              ) : null}
            </div>
          );
        })}
      </div>

      {expectTime ? (
        <p className="tr-expect">{t("trip.expectArr", { time: expectTime })}</p>
      ) : null}

      {run || credits.length > 0 ? (
        <p className="ln-src">
          {run ? `${t("trip.updated", { time: clockOf(run.asOf) })}` : ""}
          {run && credits.length > 0 ? " · " : ""}
          {credits.join(" · ")}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The trip block when the address names two stops of this train, else `fallback` (the train's own live box from its
 * first to its last German station). Nothing until the address and, for a trip, the stop data are read.
 */
export function TripOrLive({ train, lang, fallback }: { train: string; lang: Lang; fallback: ReactNode }) {
  const trip = useTripParams();
  const [valid, setValid] = useState<boolean | null>(null);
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
  if (trip === undefined || (trip && valid === null)) return null;
  if (trip && valid) return <TripEnds train={train} lang={lang} trip={trip} />;
  return <>{fallback}</>;
}

/**
 * Subtle scope divider shown above "The last 7 days" and "How late it has run" ONLY when a custom ?on=&off= trip leg
 * is active, so it is immediately clear where "Your trip" ends and whole-train figures begin.
 */
export function WholeTrainDivider({ train, from, to, lang }: { train: string; from: string; to: string; lang: Lang }) {
  const t = makeT(lang);
  const trip = useTripParams();
  const [valid, setValid] = useState(false);
  useEffect(() => {
    if (!trip) {
      setValid(false);
      return;
    }
    let on = true;
    loadStops().then(
      (idx) => on && setValid(Boolean(tripRecords(idx, train, trip.on, trip.off))),
      () => on && setValid(false),
    );
    return () => {
      on = false;
    };
  }, [trip, train]);
  if (!trip || !valid) return null;
  return <p className="tr-scope">{t("trip.wholeTrain", { train, from, to })}</p>;
}
