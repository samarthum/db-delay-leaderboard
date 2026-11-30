"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { RouteTrain } from "@/lib/types";
import { delayColor, lateShareColor } from "@/lib/colors";
import { fmt1, fmtShare } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { parseTimeParam, timeParam } from "@/lib/routePage";
import { clock } from "@/lib/routeSearch";
import { makeT } from "@/lib/t";

const SHOWN = 10;

/** One row per train: departure over arrival, the train, its 15+ min share. `href` is null when the train has no page. */
export interface TrainRow {
  t: RouteTrain;
  href: string | null;
  /** Validated ?on=&off= suffix for this train on this route, applied after hydration so SSR HTML stays canonical. */
  tripSuffix?: string;
}

const avgOf = (tr: RouteTrain): number | null => (tr[6] === undefined ? null : tr[6]);

function Rows({ rows, lang, hydrated }: { rows: TrainRow[]; lang: Lang; hydrated: boolean }) {
  const t = makeT(lang);
  return (
    <>
      {rows.map(({ t: tr, href, tripSuffix }) => {
        const name = `${tr[0]} ${tr[1]}`;
        return (
          <tr key={name + tr[2]} className={tr[4] === null ? "few ro" : "tap"}>
            <td className="time">
              {clock(tr[2])}
              <span>{clock(tr[3])}</span>
            </td>
            <td className="tn">{href ? <Link href={href + (hydrated && tripSuffix ? tripSuffix : "")} prefetch={false}>{name}</Link> : name}</td>
            <td className="bar">
              {tr[4] === null ? null : avgOf(tr) !== null ? (
                <span>
                  <i style={{ width: `${Math.max(2, Math.min(100, (100 * Math.max(0, avgOf(tr) as number)) / 45))}%`, background: delayColor(avgOf(tr) as number) }} />
                </span>
              ) : (
                <span>
                  <i style={{ width: `${tr[4]}%`, background: lateShareColor(tr[4]) }} />
                </span>
              )}
            </td>
            <td className="v">
              {tr[4] === null ? (
                <small>{t("route.trains.few")}</small>
              ) : avgOf(tr) !== null ? (
                <>
                  {t("list.avg", { x: fmt1(Math.max(0, avgOf(tr) as number), lang) })}
                  <small className="wrap">{t("list.late15", { pct: fmtShare(tr[4], lang) })}</small>
                </>
              ) : (
                fmtShare(tr[4], lang)
              )}
            </td>
          </tr>
        );
      })}
    </>
  );
}

function Table({ rows, lang, head, hydrated }: { rows: TrainRow[]; lang: Lang; head?: boolean; hydrated: boolean }) {
  const t = makeT(lang);
  return (
    <table className="bt tt">
      <colgroup>
        <col style={{ width: 72 }} />
        <col style={{ width: 78 }} />
        <col />
        <col style={{ width: 92 }} />
      </colgroup>
      {head ? (
        <thead>
          <tr>
            <th>{t("route.th.dep")}</th>
            <th>{t("route.th.train")}</th>
            <th />
            <th className="r">{t("route.th.late")}</th>
          </tr>
        </thead>
      ) : null}
      <tbody>
        <Rows rows={rows} lang={lang} hydrated={hydrated} />
      </tbody>
    </table>
  );
}

/** Current Berlin clock as "HH:MM". */
function berlinNowClock(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return `${p.hour}:${p.minute}`;
}

/**
 * "Which train do I take?": the route's trains in departure order, or most punctual first. One toggle swaps the
 * order in place; ten rows show, the rest open under them. Also includes a compact departure-time picker that opens
 * NearTime (?t=HH:MM) at the top of the route page.
 */
export function TrainList({ rows, lang }: { rows: TrainRow[]; lang: Lang }) {
  const t = makeT(lang);
  const [best, setBest] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [timeVal, setTimeVal] = useState("");
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    // Hydrate ?on=&off= only in the browser so SSR HTML keeps clean canonical /train/[slug]/ links for crawlers.
    setHydrated(true);
    const sync = () => {
      const m = parseTimeParam(new URLSearchParams(window.location.search).get("t"));
      setTimeVal(m !== null ? clock(m) : "");
    };
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("gp:url", sync);
    return () => {
      clearTimeout(debounce.current);
      window.removeEventListener("popstate", sync);
      window.removeEventListener("gp:url", sync);
    };
  }, []);

  function commitTime(val: string, scroll: boolean) {
    clearTimeout(debounce.current);
    const m = parseTimeParam(val);
    if (m === null) return;
    window.history.replaceState(null, "", `${window.location.pathname}?t=${timeParam(m)}`);
    window.dispatchEvent(new Event("gp:url"));
    if (scroll) requestAnimationFrame(() => document.querySelector(".near")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function onTimeChange(val: string) {
    setTimeVal(val);
    clearTimeout(debounce.current);
    if (!val) return;
    debounce.current = setTimeout(() => commitTime(val, false), 350);
  }

  const list = best
    ? [...rows].sort((a, b) => (a.t[4] === null ? 1 : 0) - (b.t[4] === null ? 1 : 0) || (avgOf(a.t) ?? a.t[4] ?? 0) - (avgOf(b.t) ?? b.t[4] ?? 0) || a.t[2] - b.t[2])
    : rows;
  const shown = list.slice(0, SHOWN);
  const rest = list.slice(SHOWN);
  return (
    <>
      <div className="rt-bar">
        <div className="seg c2 tight" role="group" aria-label={t("route.sort.label")}>
          <button type="button" aria-pressed={!best} onClick={() => setBest(false)}>
            {t("route.sort.time")}
          </button>
          <button type="button" aria-pressed={best} onClick={() => setBest(true)}>
            {t("route.sort.best")}
          </button>
        </div>
        <div className="rt-time">
          <label htmlFor="rt-time-in">{t("route.timePick")}</label>
          <input
            id="rt-time-in"
            type="time"
            className="rt-input num"
            value={timeVal}
            onChange={(e) => onTimeChange(e.target.value)}
            onBlur={(e) => commitTime(e.target.value, false)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitTime((e.target as HTMLInputElement).value, true);
            }}
          />
          <button
            type="button"
            className="tr-act"
            onClick={() => {
              const now = berlinNowClock();
              setTimeVal(now);
              commitTime(now, true);
            }}
          >
            {t("route.timeNow")}
          </button>
        </div>
      </div>
      <Table rows={shown} lang={lang} head hydrated={hydrated} />
      {rest.length > 0 ? (
        <details className="disc" key={best ? "b" : "t"}>
          <summary>{t("route.trains.more", { n: rows.length })}</summary>
          <Table rows={rest} lang={lang} hydrated={hydrated} />
        </details>
      ) : null}
    </>
  );
}
