"use client";

import { pageview } from "@vercel/analytics";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import type { CrossBorderTrainRow } from "@/lib/crossBorderRoutes";
import type { RouteTrain } from "@/lib/types";
import { delayColor, LATE, lateShareColor, liveColor } from "@/lib/colors";
import { fmt1, fmtDuration, fmtShare } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { isCompleteTime, parseTimeInput, parseTimeParam, timeParam } from "@/lib/routePage";
import { clock, clockGap } from "@/lib/routeSearch";
import { makeT } from "@/lib/t";
import { localMinutes, upcomingWindow } from "@/lib/upcomingWindow";
import { Arrow } from "./Arrow";
import { useSharedBoard } from "./LiveBoard";
import { clockAfter, clockOf, useLiveAnswer } from "./LiveNow";

export interface TrainRow {
  t: RouteTrain;
  href: string | null;
  tripSuffix?: string;
}
export interface NearRow {
  name: string;
  href: string | null;
  tripSuffix?: string;
  dep: number;
  arr: number;
  late: number | null;
  avg: number | null;
}

export function OutLink({
  href,
  name,
  className,
  children,
}: {
  href: string;
  name: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      className={className}
      href={href}
      rel="nofollow noopener"
      target="_blank"
      onClick={() =>
        pageview({
          route: `/out/${name}/[page]`,
          path: `/out/${name}${location.pathname.replace(/\/$/, "")}`,
        })
      }
    >
      {children}
    </a>
  );
}

const berlinMin = () => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Berlin",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return Number(p.hour) * 60 + Number(p.minute);
};
const avgOf = (tr: RouteTrain) => (tr[6] === undefined ? null : tr[6]);

function ClockIcon() {
  return (
    <svg
      className="rt-clock"
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2.5" />
    </svg>
  );
}

function TimeControl({
  id,
  label,
  value,
  onChange,
  onCommit,
  onClear,
  actionLabel,
  actionClassName,
  onAction,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  onCommit: (next: string, scroll: boolean) => void;
  onClear?: () => void;
  actionLabel: string;
  actionClassName?: string;
  onAction: () => void;
}) {
  const step = (delta: number) => {
    const cur = parseTimeInput(value);
    const base = cur !== null ? cur : Math.round(berlinMin() / 15) * 15;
    const next = clock((base + delta + 1440) % 1440);
    onChange(next);
    onCommit(next, false);
  };
  return (
    <div className="rt-time">
      <label className="rt-time-field" htmlFor={id}>
        <ClockIcon />
        <span className="rt-time-lbl" aria-hidden="true">
          {label}
        </span>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          maxLength={5}
          placeholder="--:--"
          aria-label={label}
          className="rt-input num"
          value={value}
          onChange={(e) => {
            const v = e.target.value.replace(/[^0-9:.]/g, "").slice(0, 5);
            onChange(v);
            if (!v && onClear) onClear();
          }}
          onBlur={(e) => onCommit(e.target.value, false)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onCommit((e.target as HTMLInputElement).value, true);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              step(15);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              step(-15);
            }
          }}
        />
      </label>
      <button
        type="button"
        className={`rt-time-act${actionClassName ? ` ${actionClassName}` : ""}`}
        onClick={onAction}
      >
        {actionLabel}
      </button>
    </div>
  );
}

function Table({
  rows,
  lang,
  head,
  hydrated,
}: {
  rows: TrainRow[];
  lang: Lang;
  head?: boolean;
  hydrated: boolean;
}) {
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
        {rows.map(({ t: tr, href, tripSuffix }) => {
          const name = `${tr[0]} ${tr[1]}`,
            avg = avgOf(tr);
          return (
            <tr key={name + tr[2]} className={tr[4] === null ? "few ro" : "tap"}>
              <td className="time">
                {clock(tr[2])}
                <span>{clock(tr[3])}</span>
              </td>
              <td className="tn">
                {href ? (
                  <Link href={href + (hydrated && tripSuffix ? tripSuffix : "")} prefetch={false}>
                    {name}
                  </Link>
                ) : (
                  name
                )}
              </td>
              <td className="bar">
                {tr[4] === null ? null : avg !== null ? (
                  <span>
                    <i
                      style={{
                        width: `${Math.max(2, Math.min(100, (100 * Math.max(0, avg)) / 45))}%`,
                        background: delayColor(avg),
                      }}
                    />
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
                ) : avg !== null ? (
                  <>
                    {t("list.avg", { x: fmt1(Math.max(0, avg), lang) })}
                    <small className="wrap">{t("list.late15", { pct: fmtShare(tr[4], lang) })}</small>
                  </>
                ) : (
                  fmtShare(tr[4], lang)
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function TrainList({ rows, lang }: { rows: TrainRow[]; lang: Lang }) {
  const t = makeT(lang),
    [best, setBest] = useState(false),
    [hydrated, setHydrated] = useState(false),
    [nowMin, setNowMin] = useState<number | null>(null),
    [earlierClicks, setEarlierClicks] = useState(0),
    [timeVal, setTimeVal] = useState(""),
    [pickedMin, setPickedMin] = useState<number | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    setHydrated(true);
    setNowMin(localMinutes());
    const sync = () => {
      const m = parseTimeParam(new URLSearchParams(window.location.search).get("t"));
      setTimeVal(m !== null ? clock(m) : "");
      setPickedMin(m);
      setEarlierClicks(0);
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
  const commitTime = (val: string, scroll: boolean) => {
    clearTimeout(debounce.current);
    const m = parseTimeInput(val);
    if (m === null) {
      if (!val.trim()) {
        if (window.location.search.includes("t=")) {
          window.history.replaceState(null, "", window.location.pathname);
          window.dispatchEvent(new Event("gp:url"));
        }
      }
      return;
    }
    const formatted = clock(m);
    setTimeVal(formatted);
    window.history.replaceState(null, "", `${window.location.pathname}?t=${timeParam(m)}`);
    window.dispatchEvent(new Event("gp:url"));
    if (scroll)
      requestAnimationFrame(() =>
        document.querySelector(".near")?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
  };
  const list = best
    ? [...rows].sort(
        (a, b) =>
          (a.t[4] === null ? 1 : 0) - (b.t[4] === null ? 1 : 0) ||
          (avgOf(a.t) ?? a.t[4] ?? 0) - (avgOf(b.t) ?? b.t[4] ?? 0) ||
          a.t[2] - b.t[2],
      )
    : rows;
  const anchorMin = pickedMin ?? nowMin,
    winSlice =
      hydrated && !best && anchorMin !== null
        ? upcomingWindow(
            rows.map((r) => r.t[2]),
            anchorMin,
            6,
            earlierClicks,
          )
        : { baseStart: 0, start: 0, hiddenEarlier: 0, nextStep: 0, allPassed: false };
  const end = Math.min(list.length, winSlice.baseStart + 10),
    shown = list.slice(winSlice.start, end),
    rest = list.slice(end);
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
        <TimeControl
          id="rt-time-in"
          label={t("route.timePick")}
          value={timeVal}
          onChange={(v) => {
            setTimeVal(v);
            clearTimeout(debounce.current);
            if (isCompleteTime(v)) debounce.current = setTimeout(() => commitTime(v, false), 350);
          }}
          onCommit={commitTime}
          onClear={() => {
            clearTimeout(debounce.current);
            if (window.location.search.includes("t=")) {
              window.history.replaceState(null, "", window.location.pathname);
              window.dispatchEvent(new Event("gp:url"));
            }
          }}
          actionLabel={t("route.timeNow")}
          onAction={() => {
            const now = clock(berlinMin());
            setTimeVal(now);
            commitTime(now, true);
          }}
        />
      </div>
      {winSlice.hiddenEarlier > 0 ? (
        <button
          type="button"
          className="rt-earlier"
          aria-label={t("rt.earlierAria", { n: winSlice.hiddenEarlier })}
          onClick={() => setEarlierClicks((c) => c + 1)}
        >
          <Arrow up />
          <span>{t("rt.earlier", { n: winSlice.hiddenEarlier })}</span>
        </button>
      ) : null}
      <Table rows={shown} lang={lang} head hydrated={hydrated} />
      {rest.length > 0 ? (
        <details className="disc" key={best ? "b" : "t"}>
          <summary>
            {winSlice.hiddenEarlier > 0
              ? t("rt.later", { n: rest.length })
              : t("route.trains.more", { n: rows.length })}
          </summary>
          <Table rows={rest} lang={lang} hydrated={hydrated} />
        </details>
      ) : null}
    </>
  );
}

export function CrossBorderTrainList({
  trains,
  fromFull,
  toFull,
  lang,
}: {
  trains: CrossBorderTrainRow[];
  fromFull: string;
  toFull: string;
  lang: Lang;
}) {
  const t = makeT(lang),
    [nowMin, setNowMin] = useState<number | null>(null),
    [earlierClicks, setEarlierClicks] = useState(0);
  useEffect(() => {
    setNowMin(localMinutes());
  }, []);
  const winSlice =
    nowMin !== null
      ? upcomingWindow(
          trains.map((tr) => tr.dep),
          nowMin,
          4,
          earlierClicks,
        )
      : { baseStart: 0, start: 0, hiddenEarlier: 0, nextStep: 0, allPassed: false };
  const shown = trains.slice(winSlice.start);
  return (
    <>
      {winSlice.hiddenEarlier > 0 ? (
        <button
          type="button"
          className="rt-earlier"
          aria-label={t("rt.earlierAria", { n: winSlice.hiddenEarlier })}
          onClick={() => setEarlierClicks((c) => c + 1)}
        >
          <Arrow up />
          <span>{t("rt.earlier", { n: winSlice.hiddenEarlier })}</span>
        </button>
      ) : null}
      <table className="bt tt">
        <colgroup>
          <col style={{ width: 78 }} />
          <col />
          <col style={{ width: 92 }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{t("route.th.dep")}</th>
            <th scope="col">{t("route.th.train")}</th>
            <th scope="col" className="r">
              {t("route.th.late")}
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((tr) => {
            const qs = new URLSearchParams(
              tr.slug ? { on: fromFull, off: toFull } : { q: tr.name, on: fromFull, off: toFull },
            );
            const href = `${tr.slug ? route(lang, "train", tr.slug) : route(lang, "home")}?${qs}`;
            return (
              <tr key={tr.name} className="tap">
                <td className="time">
                  <Link href={href} className="tt-cell" prefetch={false}>
                    {clock(tr.dep)}
                    <span>{clock(tr.arr)}</span>
                  </Link>
                </td>
                <td className="tn">
                  <Link href={href} className="tt-cell tt-train" prefetch={false}>
                    <b>{tr.name}</b>
                    <span className="tt-sub">{fmtDuration(tr.durMin, lang)}</span>
                  </Link>
                </td>
                <td className="v">
                  <Link
                    href={href}
                    className="tt-cell"
                    style={{ color: tr.avg !== null ? delayColor(tr.avg) : undefined }}
                    prefetch={false}
                  >
                    {tr.avg !== null ? (
                      t("list.avg", { x: fmt1(Math.max(0, tr.avg), lang) })
                    ) : (
                      <small>–</small>
                    )}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

export function NearTime({
  rows,
  from,
  to,
  lang,
}: {
  rows: NearRow[];
  from: string;
  to: string;
  lang: Lang;
}) {
  const t = makeT(lang),
    [time, setTime] = useState<number | null>(null),
    [draft, setDraft] = useState("");
  useEffect(() => {
    const read = () => {
      const m = parseTimeParam(new URLSearchParams(window.location.search).get("t"));
      setTime(m);
      setDraft(m !== null ? clock(m) : "");
    };
    read();
    window.addEventListener("popstate", read);
    window.addEventListener("gp:url", read);
    return () => {
      window.removeEventListener("popstate", read);
      window.removeEventListener("gp:url", read);
    };
  }, []);
  const board = useSharedBoard();
  const byGap =
    time === null
      ? []
      : [...rows].sort((a, b) => clockGap(a.dep, time) - clockGap(b.dep, time) || a.dep - b.dep);
  const hit = byGap[0] ?? null,
    onBoard = Boolean(hit && board?.trains.some((x) => `${x.cat} ${x.n}` === hit.name));
  const {
    live: own,
    next: ownNext,
    error: ownErr,
  } = useLiveAnswer(hit && board && !onBoard ? hit.name : null);
  if (time === null) return null;
  const rel = (m: number) => (((m - time + 720) % 1440) + 1440) % 1440;
  const near = byGap.slice(0, 5).sort((a, b) => rel(a.dep) - rel(b.dep));
  const fromBoard =
    hit && board
      ? board.trains.find(
          (x) =>
            `${x.cat} ${x.n}` === hit.name &&
            Number(x.pd.slice(6, 8)) * 60 + Number(x.pd.slice(8, 10)) === hit.dep,
        )
      : null;
  const ownRun =
    own && hit && !own.run.borderUnknown && own.from === from && clockOf(own.run.pd) === clock(hit.dep)
      ? own
      : null;
  const live =
    fromBoard ??
    (ownRun
      ? {
          cat: "",
          n: "",
          pd: ownRun.run.pd,
          late: ownRun.run.late ?? null,
          canc: Boolean(ownRun.run.canc),
          plat: null,
          platChanged: false,
          pa: ownRun.to === to ? (ownRun.run.pa ?? null) : null,
          lateArr: ownRun.to === to ? (ownRun.run.lateArr ?? null) : null,
          arrCanc: ownRun.to === to && Boolean(ownRun.run.arrCanc),
        }
      : null);
  return (
    <section className="sec near" aria-labelledby="near">
      <div className="near-head">
        <h2 id="near">{t("route.near.title", { time: clock(time) })}</h2>
        <div className="near-ctrls">
          <TimeControl
            label={t("route.timePick")}
            value={draft}
            onChange={(v) => {
              setDraft(v);
              const m = parseTimeInput(v);
              if (m !== null && isCompleteTime(v)) {
                window.history.replaceState(null, "", `${window.location.pathname}?t=${timeParam(m)}`);
                window.dispatchEvent(new Event("gp:url"));
              }
            }}
            onCommit={(v) => {
              const m = parseTimeInput(v);
              if (m !== null) {
                setDraft(clock(m));
                window.history.replaceState(null, "", `${window.location.pathname}?t=${timeParam(m)}`);
                window.dispatchEvent(new Event("gp:url"));
              } else {
                setDraft(clock(time));
              }
            }}
            actionLabel={t("route.timeClear")}
            actionClassName="tr-act"
            onAction={() => {
              window.history.replaceState(null, "", window.location.pathname);
              window.dispatchEvent(new Event("gp:url"));
            }}
          />
        </div>
      </div>
      <table className="bt tt">
        <colgroup>
          <col style={{ width: 72 }} />
          <col style={{ width: 84 }} />
          <col />
          <col style={{ width: 92 }} />
        </colgroup>
        <tbody>
          {near.map((r) => {
            const href = r.href
                ? r.href + (r.tripSuffix ?? "")
                : `${route(lang, "home")}?q=${encodeURIComponent(r.name)}`,
              mine = r === hit,
              leaves = r.dep - berlinMin();
            return (
              <Fragment key={r.name + r.dep}>
                <tr className={`tap${mine ? " near-hit" : ""}`} aria-current={mine || undefined}>
                  <td className="time">
                    {clock(r.dep)}
                    <span>{clock(r.arr)}</span>
                  </td>
                  <td className="tn">
                    <Link href={href} prefetch={false}>
                      {r.name}
                    </Link>
                  </td>
                  <td className="bar">
                    {r.late === null || r.avg === null ? null : (
                      <span>
                        <i
                          style={{
                            width: `${Math.max(2, Math.min(100, (100 * Math.max(0, r.avg)) / 45))}%`,
                            background: delayColor(r.avg),
                          }}
                        />
                      </span>
                    )}
                  </td>
                  <td className="v">
                    {r.late === null ? (
                      <small>{t("route.trains.few")}</small>
                    ) : r.avg !== null ? (
                      <>
                        {t("list.avg", { x: fmt1(Math.max(0, r.avg), lang) })}
                        <small className="wrap">{t("list.late15", { pct: fmtShare(r.late, lang) })}</small>
                      </>
                    ) : (
                      <small className="wrap">{t("list.late15", { pct: fmtShare(r.late, lang) })}</small>
                    )}
                  </td>
                </tr>
                {mine && !live && board && !onBoard ? (
                  <tr className="near-liverow">
                    <td colSpan={4}>
                      <span className="near-today">{t("route.near.today2")}</span>
                      <span className="near-quiet">
                        {leaves > 120
                          ? t("route.near.later", { time: clock(r.dep - 120) })
                          : own && leaves < 0
                            ? t("route.near.otherEnds", { train: r.name, from: own.from, to: own.to })
                            : ownNext
                              ? t("live.next.when", { time: clockOf(ownNext.next.liveFrom) })
                              : ownErr === "unknown"
                                ? t("live.none")
                                : ownErr === "busy" || ownErr === "upstream"
                                  ? t("live.unavailable")
                                  : t("route.near.tap")}
                      </span>
                    </td>
                  </tr>
                ) : null}
                {mine && live ? (
                  <tr className="near-liverow">
                    <td colSpan={4}>
                      <span className="near-today">{t("route.near.today2")}</span>
                      <span
                        style={{ ["--c" as string]: live.canc ? LATE : liveColor(live.late) }}
                        className="near-st"
                      >
                        {live.canc
                          ? t("live.canc")
                          : (live.late ?? 0) > 0
                            ? t("yt.depLateAt", {
                                n: live.late ?? 0,
                                time: clockAfter(live.pd, live.late ?? 0),
                              })
                            : t("yt.depOn")}
                      </span>
                      {!live.canc && (live.arrCanc || live.pa) ? (
                        <span
                          className="near-st"
                          style={{ ["--c" as string]: live.arrCanc ? LATE : liveColor(live.lateArr) }}
                        >
                          {live.arrCanc
                            ? t("live.arrCanc", { to })
                            : (live.lateArr ?? 0) > 0
                              ? live.pa
                                ? t("yt.arrLateAt", {
                                    to,
                                    n: live.lateArr ?? 0,
                                    time: clockAfter(live.pa, live.lateArr ?? 0),
                                  })
                                : t("live.now.arrLate", { to, n: live.lateArr ?? 0 })
                              : t("live.now.arrOn", { to })}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
