"use client";

import { useEffect, useState } from "react";
import { LATE, liveColor } from "@/lib/colors";
import { fmtDate } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import {
  daysSince,
  loadTrainWeek,
  summarise,
  weekdayOf,
  type Day,
  type End,
  type PageWeek,
} from "@/lib/last7";
import { claimFormHref, supportsDbClaim } from "@/lib/claimLink";
import { shortStation } from "@/lib/routeSlug";
import type { TripParams } from "@/lib/trip";
import { makeT, type Key, type T } from "@/lib/t";
import { TrackedLink } from "./WhatNow";

const dayHead = (iso: string, t: T, lang: Lang) => ({
  wd: t(`wds.${weekdayOf(iso)}` as Key),
  d: `${Number(iso.slice(8, 10))}${lang === "de" ? "." : ""}`,
});
const sameStop = (a: string | null | undefined, b: string | undefined) =>
  Boolean(a && b && shortStation(a).toLowerCase().trim() === shortStation(b).toLowerCase().trim());

function endOf(
  day: Day,
  which: 0 | 1,
  t: T,
): {
  kind: "min" | "canc" | "none" | "gap" | "unmeasured" | "elsewhere";
  n?: number;
  text: string;
  sr: string;
} {
  if (day === null) return { kind: "none", text: "\u00a0", sr: t("wk.sr.noRun") };
  if (day === "?") return { kind: "gap", text: "?", sr: t("wk.sr.gap") };
  if (day === "x") return { kind: "canc", text: "\u00a0", sr: t("wk.sr.canc") };
  const v: End = day[which],
    star = day.length > 2 && day[2 + which] ? "*" : "";
  if (v === "x") return { kind: "canc", text: star || "\u00a0", sr: t("wk.sr.canc") };
  if (v === null) return { kind: "unmeasured", text: "–" + star, sr: t("wk.sr.unmeasured") };
  const n = Math.max(0, v),
    sr = n > 0 ? t("wk.sr.late", { n }) : t("live.onTime");
  return star
    ? {
        kind: "elsewhere",
        n,
        text: String(n) + star,
        sr: `${sr}, ${(day as [End, End, string | null, string | null])[2 + which]}`,
      }
    : { kind: "min", n, text: String(n), sr };
}

function Row({
  cells,
  which,
  label,
  days,
  t,
  lang,
}: {
  cells: Day[];
  which: 0 | 1;
  label: string;
  days: string[];
  t: T;
  lang: Lang;
}) {
  return (
    <>
      <tr className="wk-label">
        <th colSpan={days.length} scope="colgroup">
          {label}
        </th>
      </tr>
      <tr className="wk-marks">
        {cells.map((c, i) => {
          const e = endOf(c, which, t),
            color =
              e.kind === "min" || e.kind === "elsewhere"
                ? liveColor(e.n)
                : e.kind === "canc"
                  ? LATE
                  : undefined,
            h = dayHead(days[i], t, lang);
          return (
            <td key={days[i]} className={`wk-cell wk-${e.kind}`}>
              <span
                className="wk-mark"
                style={color ? { ["--c" as string]: color } : undefined}
                aria-hidden="true"
              >
                {e.kind === "canc" ? (
                  <svg viewBox="0 0 10 10" width="10" height="10">
                    <path d="M2 2 8 8M8 2 2 8" stroke="#fff" strokeWidth="1.8" />
                  </svg>
                ) : null}
              </span>
              <span className="wk-v" aria-hidden="true">
                {e.text}
              </span>
              <span className="visually-hidden">
                {h.wd} {h.d}: {e.sr}
              </span>
            </td>
          );
        })}
      </tr>
    </>
  );
}

export function LastWeek({
  train,
  initial,
  trip,
  compact = false,
  lang,
  origin: pageOrigin,
  dest: pageDest,
  endsAbroad = false,
  startsAbroad = false,
}: {
  train: string;
  initial?: PageWeek;
  trip?: TripParams;
  compact?: boolean;
  lang: Lang;
  origin?: string;
  dest?: string;
  endsAbroad?: boolean;
  startsAbroad?: boolean;
}) {
  const t = makeT(lang),
    [data, setData] = useState<PageWeek | undefined>(initial);
  useEffect(() => {
    let alive = true;
    if (initial) setData({ ...initial, age: daysSince(initial.index.asOf) });
    loadTrainWeek(train, trip, initial).then(
      (r) => {
        if (alive && r) {
          setData({ ...r, age: daysSince(r.index.asOf) });
        }
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [train, trip, initial]);
  if (!data || data.age > 7) return null;
  const { age } = data;
  const stale = age > 3,
    { index, week } = data;
  const first = fmtDate(index.days[0], lang).replace(/\s\d{4}$/, ""),
    firstWd = `${t(`wds.${weekdayOf(index.days[0])}` as Key)}${lang === "de" ? "," : ""} ${first}`;
  const last = fmtDate(index.asOf, lang).replace(/\s\d{4}$/, ""),
    asOf = `${t(`wds.${weekdayOf(index.asOf)}` as Key)}${lang === "de" ? "," : ""} ${last}`;
  const head = (
    <h3 className="wk-h" id={`wk-${train.replace(/\s/g, "-")}`}>
      {stale ? t("wk.titleStale", { date: asOf }) : t("wk.title")}
    </h3>
  );
  const tripTitle = trip && t("wk.trip", { from: shortStation(trip.on), to: shortStation(trip.off) });
  if (trip && !week)
    return (
      <section className="wk" aria-label={tripTitle}>
        {head}
        <p className="wk-asof">{firstWd} – {asOf}</p>
        <p className="wk-sum">{t("wk.missing")}</p>
      </section>
    );
  if (!week)
    return endsAbroad ? null : (
      <section className="wk" aria-label={t("wk.title")}>
        {head}
        <p className="wk-sum">{t("wk.noRun", { train, first: firstWd, last: asOf })}</p>
      </section>
    );
  if (endsAbroad && pageDest && !sameStop(week.d, pageDest)) return null;
  const showDep = !(startsAbroad && pageOrigin && !sameStop(week.o, pageOrigin)),
    s = summarise(week.c);
  const kinds = new Set(
    week.c.flatMap((c) => (showDep ? [endOf(c, 0, t).kind, endOf(c, 1, t).kind] : [endOf(c, 1, t).kind])),
  );
  const dest = week.d ? shortStation(week.d) : "",
    origin = week.o ? shortStation(week.o) : "";
  const avg =
      s.arrAvg === null
        ? ""
        : Math.round(s.arrAvg) >= 1
          ? t("wk.avg", { n: Math.round(s.arrAvg) })
          : t("wk.avgUnder"),
    one = Math.max(0, Math.round(s.arrAvg ?? 0));
  const sum = !dest
    ? ""
    : s.arrDays === 0
      ? t("wk.sumNone", { st: dest })
      : s.arrDays === 1
        ? one > 0
          ? t("wk.sum1", { st: dest, n: one })
          : t("wk.sum1On", { st: dest })
        : t(s.late15 === 0 ? "wk.sum0" : "wk.sum", { st: dest, avg, k: s.late15, n: s.arrDays });
  const canc = [
    s.cancelled === 0 ? "" : s.cancelled === 1 ? t("wk.canc1") : t("wk.cancN", { n: s.cancelled }),
    s.elsewhere === 0 ? "" : s.elsewhere === 1 ? t("wk.else1") : t("wk.elseN", { n: s.elsewhere }),
  ]
    .filter(Boolean)
    .join(" ");
  const other: string[] = [];
  week.c.forEach((c, i) => {
    if (!Array.isArray(c) || c.length <= 2) return;
    const x = c as [End, End, string | null, string | null],
      h = dayHead(index.days[i], t, lang),
      day = `${h.wd} ${h.d}`;
    if (showDep && x[2] && origin)
      other.push(t("wk.otherStart", { day, st: shortStation(x[2]), usual: origin }));
    if (x[3] && dest) other.push(t("wk.otherEnd", { day, st: shortStation(x[3]), usual: dest }));
  });
  // Days a rider to the train's last stop could claim for: 60+ min late there, or cancelled.
  const claimDays = week.d && !trip && supportsDbClaim(train)
    ? index.days.filter((d, i) => {
        const c = week.c[i];
        if (c === "x") return true;
        if (!Array.isArray(c) || (c.length > 2 && c[3])) return false;
        return c[1] === "x" || (typeof c[1] === "number" && c[1] >= 60);
      })
    : [];
  const chart = (
    <>
      <table className="wk-table">
        <caption className="visually-hidden">{t("wk.caption", { train, first, last })}</caption>
        <thead>
          <tr>
            {index.days.map((d) => {
              const h = dayHead(d, t, lang);
              return (
                <th key={d} scope="col" className="wk-day">
                  <span>{h.wd}</span> {h.d}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {showDep ? (
            <Row
              cells={week.c}
              which={0}
              label={origin ? t("wk.dep", { st: origin }) : t("live.dep")}
              days={index.days}
              t={t}
              lang={lang}
            />
          ) : null}
          <Row
            cells={week.c}
            which={1}
            label={dest ? t("wk.arr", { st: dest }) : t("live.arr")}
            days={index.days}
            t={t}
            lang={lang}
          />
        </tbody>
      </table>
      {other.length ? <p className="wk-fine">{t("wk.other", { list: other.join("; ") })}</p> : null}
      {trip ? <p className="wk-fine">{t("wk.serviceDay")}</p> : null}
      <p className="wk-key" aria-hidden="true">
        <span className="wk-k">
          {t("wk.key.min")}
          {(
            [
              [3, "1–5"],
              [8, "6–14"],
              [20, "15+"],
              [0, t("wk.key.zero")],
            ] as const
          ).map(([v, l]) => (
            <span key={l} className="wk-sw">
              <span className="wk-mark wk-km" style={{ ["--c" as string]: liveColor(v) }} />
              {l}
            </span>
          ))}
        </span>
        {kinds.has("canc") ? (
          <span className="wk-k">
            <span className="wk-mark wk-km" style={{ ["--c" as string]: LATE }}>
              <svg viewBox="0 0 10 10" width="8" height="8">
                <path d="M2 2 8 8M8 2 2 8" stroke="#fff" strokeWidth="1.8" />
              </svg>
            </span>{" "}
            {t("wk.key.canc")}
          </span>
        ) : null}
        {kinds.has("none") ? (
          <span className="wk-k wk-kh">
            <span className="wk-mark wk-km wk-hollow" />
            <span>{t("wk.key.none")}</span>
          </span>
        ) : null}
        {kinds.has("unmeasured") ? <span className="wk-k">{t("wk.key.unmeasured")}</span> : null}
        {kinds.has("gap") ? <span className="wk-k">{t("wk.key.gap")}</span> : null}
        {kinds.has("elsewhere") ? <span className="wk-k">{t("wk.key.else")}</span> : null}
      </p>
    </>
  );
  const fold = compact && (s.incomplete > 0 || s.arrDays < 4 || stale);
  return (
    <section className="wk" data-trip={trip ? true : undefined} aria-labelledby={`wk-${train.replace(/\s/g, "-")}`}>
      {head}
      {stale ? <p className="wk-stale">{t("wk.stale", { n: age })}</p> : null}
      {!stale && <p className="wk-asof">{t("wk.asOf", { first: firstWd, date: asOf })}</p>}
      <p className="wk-sum">
        {trip && s.arrDays >= 2 ? <><b>{tripTitle}</b><br />{avg}</> : sum}
        {canc ? ` ${canc}` : ""}
      </p>
      {trip && s.arrDays >= 2 ? (
        <p className="wk-asof">{t("wk.thresholds", { n: s.arrDays, six: s.late6, fifteen: s.late15 })}</p>
      ) : null}
      {fold ? (
        <details className="week-fold">
          <summary>{t("check.days")}{s.incomplete ? <small>{t("check.gaps")}</small> : null}</summary>
          {chart}
        </details>
      ) : chart}
      {claimDays.length ? (
        <p className="wk-claim">
          <span className="visually-hidden">{t("wk.claim", { st: dest })}</span>
          <span aria-hidden="true" title={t("wk.claim", { st: dest })}>{t("wk.shortForm", {st:dest})}</span>{" "}
          {claimDays.map((d, i) => {
            const h = dayHead(d, t, lang);
            return (
              <span key={d}>
                {i ? ", " : ""}
                <TrackedLink name="week-claimform" href={claimFormHref(lang, { train, off: week.d!, date: d })}>
                  {`${h.wd} ${h.d}`}
                </TrackedLink>
              </span>
            );
          })}
        </p>
      ) : null}
    </section>
  );
}
