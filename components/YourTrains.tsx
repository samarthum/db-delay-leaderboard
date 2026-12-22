"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { delayColor, LATE, liveColor } from "@/lib/colors";
import { fmt1 } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { CommuteBoard, useHomePlan } from "./CommuteBoard";
import { nextDeadline } from "@/lib/commutePlan";
import { onSavedChange, readSaved, toggleSaved, type Saved } from "@/lib/saved";
import { readRecent } from "@/lib/recent";
import { loadRouteTable, runSearch } from "@/lib/searchClient";
import { unitName } from "@/lib/searchCore";
import { shortStation } from "@/lib/routeSlug";
import { makeT, type T } from "@/lib/t";
import { tripFromUrl, type TripParams } from "@/lib/trip";
import type { LiveTrain } from "./LiveBoard";
import { clockAfter, clockOf, dayWord, liveName, useLiveAnswer } from "./LiveNow";
import { useLiveFeed } from "./useLiveFeed";
import { loadPairGroup } from "@/lib/changeTrains";
import { readSlow, WALK_FAST, WALK_SLOW } from "@/lib/connections";
import { liveStation, useLiveChange } from "@/lib/liveChange";
import { clock } from "@/lib/routeSearch";
import { parseTimeParam } from "@/lib/routePage";
import { changeHeadline } from "./ConnectionToday";
import { SavedAlert } from "./DepartureAlerts";
import type { TripEnd } from "./TripEnds";

interface Row {
  kind: Saved["kind"];
  href: string;
  title: string;
  sub: string;
  live?: string;
}
export const nb = (s: string) => s.replace(/ (Hbf|\d)/g, "\u00a0$1").replace(/ → /g, "\u00a0→\u00a0");

function useUsual(r: Row): number | null {
  const [avg, setAvg] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    if (r.kind === "route") {
      const slug = /\/(?:route|strecke)\/([^/]+)\//.exec(r.href)?.[1];
      if (slug)
        loadRouteTable().then(
          (tb) => on && setAvg(tb[slug]?.a ?? null),
          () => undefined,
        );
    } else {
      runSearch(r.title).then(
        (o) => {
          const m = o.matches.filter((u) => unitName(u) === r.title);
          if (on) setAvg(m.length === 1 ? m[0].avg : null);
        },
        () => undefined,
      );
    }
    return () => {
      on = false;
    };
  }, [r.kind, r.href, r.title]);
  return avg;
}

const Usual = ({ avg, lang }: { avg: number | null; lang: Lang }) =>
  avg === null ? null : (
    <span className="yt-avg">
      <em style={{ ["--c" as string]: delayColor(avg) }}>
        {makeT(lang)("list.avg", { x: fmt1(Math.max(0, avg), lang) })}
      </em>
      <small>{makeT(lang)("yt.usualLabel")}</small>
    </span>
  );
const St = ({
  text,
  minutes,
  canc,
  small = false,
}: {
  text: string;
  minutes: number | null | undefined;
  canc: boolean;
  small?: boolean;
}) => (
  <span
    className={`yt-st${canc || (minutes ?? 0) > 0 ? "" : " yt-quiet"}${small ? " yt-arr" : ""}`}
    style={{ ["--c" as string]: canc ? LATE : liveColor(minutes) }}
  >
    {text}
  </span>
);
const arrText = (
  t: T,
  to: string,
  pa: string | null | undefined,
  lateArr: number | null | undefined,
  arrCanc: boolean,
) =>
  arrCanc
    ? t("live.arrCanc", { to: nb(to) })
    : (lateArr ?? 0) > 0 && pa
      ? t("yt.arrLateAt", { to: nb(to), time: clockAfter(pa, lateArr ?? 0), n: lateArr ?? 0 })
      : t("live.now.arrOn", { to: nb(to) });
const depText = (t: T, pd: string, late: number | null | undefined, canc: boolean | undefined) =>
  canc
    ? t("live.canc")
    : (late ?? 0) > 0
      ? t("yt.depLateAt", { time: clockAfter(pd, late ?? 0), n: late ?? 0 })
      : t("yt.depOn");

type TripRowAnswer =
  | { ok: true; run: { asOf: string; on: TripEnd | null; off: TripEnd | null; pd: string; pa: string } | null }
  | { ok: false; error: string };

function TripTrainRow({ r, trip, lang, live, saved }: { saved:boolean; r: Row; trip: TripParams; lang: Lang; live: boolean }) {
  const t = makeT(lang),
    ans = useLiveFeed<TripRowAnswer>(live && r.live
      ? `/api/live/?${new URLSearchParams({ train: r.live, on: trip.on, off: trip.off })}`
      : null);
  const run = ans?.ok ? ans.run : null,
    down = Boolean(ans && !ans.ok && (ans.error === "busy" || ans.error === "upstream"));
  const dep = run?.on && ((run.on.live && run.on.late !== null) || run.on.canc) ? run.on : null,
    arr = run?.off && ((run.off.live && run.off.late !== null) || run.off.canc) ? run.off : null;
  return (
    <li>
      <Link href={r.href} prefetch={false}>
        <span className="yt-main">
          <b>{nb(r.title)}</b>
          <small>{dep && !dep.canc ? clockOf(dep.pt)+" · " : ""}{nb(r.sub)}</small>
        </span>
        {dep || arr ? (
          <span className="yt-live">
            {dep ? (
              <St text={depText(t, dep.pt, dep.late, dep.canc)} minutes={dep.late} canc={dep.canc} />
            ) : null}
            {dep?.canc ? <span className="yt-hint">{t("yt.cancHint")}</span> : null}
            {dep && !dep.canc && !dep.platChanged && dep.plat &&
              <span className="yt-st yt-plat">{t("live.plat", {p:dep.plat})}</span>}
            {dep?.platChanged && dep.plat && !dep.canc ? (
              <span className="yt-st yt-plat">{t("live.platChanged", { p: dep.plat })}</span>
            ) : null}
            {arr && !dep?.canc ? (
              <St
                text={arrText(t, shortStation(trip.off), arr.pt, arr.late, arr.canc)}
                minutes={arr.late}
                canc={arr.canc}
                small
              />
            ) : null}
            {arr?.canc && !dep?.canc ? <span className="yt-hint">{t("yt.cancHint")}</span> : null}
          </span>
        ) : down ? (
          <span className="yt-live">
            <span className="yt-down">{t("yt.liveDown")}</span>
          </span>
        ) : null}
      </Link>
      {saved && r.live && run?.asOf && dep?.src === "db" && !dep.canc && dep.late != null &&
        <SavedAlert train={r.live} station={trip.on} off={trip.off} departure={dep.pt} asOf={run.asOf} late={dep.late} lang={lang} />}
    </li>
  );
}

function WholeTrainRow({ r, lang, live, saved }: { saved:boolean; r: Row; lang: Lang; live: boolean }) {
  const t = makeT(lang),
    usual = useUsual(r),
    { live: a, next, error } = useLiveAnswer(live && r.live ? r.live : null);
  const down = error === "busy" || error === "upstream",
    on = a && !a.run.borderUnknown ? a.run : null;
  const sub = a
    ? t("yt.today", { time: clockOf(a.run.pd), from: nb(a.from) })
    : next
      ? t(next.next.estimated ? "train.possible" : "yt.next", { day: dayWord(next.next.pd, lang, t), time: clockOf(next.next.pd) })
      : r.sub;
  return (
    <li>
      <Link href={r.href} prefetch={false}>
        <span className="yt-main">
          <b>{nb(r.title)}</b>
          <small>{sub}</small>
        </span>
        <Usual avg={usual} lang={lang} />
        {on && a ? (
          <span className="yt-live">
            <St text={depText(t, on.pd, on.late, on.canc)} minutes={on.late} canc={Boolean(on.canc)} />
            {on.canc ? <span className="yt-hint">{t("yt.cancHint")}</span> : null}
            {!on.canc && !on.platChanged && on.plat &&
              <span className="yt-st yt-plat">{t("live.plat", {p:on.plat})}</span>}
            {on.platChanged && on.plat && !on.canc ? (
              <span className="yt-st yt-plat">{t("live.platChanged", { p: on.plat })}</span>
            ) : null}
            {!on.canc && on.pa && (on.arrLive !== false || on.arrCanc) ? (
              <St
                text={arrText(t, a.to, on.pa, on.lateArr, Boolean(on.arrCanc))}
                minutes={on.lateArr}
                canc={Boolean(on.arrCanc)}
                small
              />
            ) : null}
            {on.arrCanc && !on.canc ? <span className="yt-hint">{t("yt.cancHint")}</span> : null}
          </span>
        ) : down ? (
          <span className="yt-live">
            <span className="yt-down">{t("yt.liveDown")}</span>
          </span>
        ) : null}
      </Link>
      {saved && r.live && a && on?.asOf && !on.canc && on.late != null &&
        <SavedAlert train={r.live} station={a.from} departure={on.pd} asOf={on.asOf} late={on.late} lang={lang} />}
    </li>
  );
}

function RouteRow({ r, lang, live }: { r: Row; lang: Lang; live: boolean }) {
  const t = makeT(lang),
    usual = useUsual(r),
    [from, to] = r.title.split(" → ");
  const data = useLiveFeed<{ ok: true; asOf: string; trains: LiveTrain[] } | { ok: false; error: string }>(
    live && from && to ? `/api/live/?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}` : null,
  );
  const pinned = parseTimeParam(new URLSearchParams(r.href.split("?")[1]).get("t"));
  const first = data?.ok ? data.trains.find((x) => x.pd >= data.asOf &&
    (pinned === null ? !x.canc : clockOf(x.pd) === clock(pinned))) : null,
    down = data && !data.ok && (data.error === "busy" || data.error === "upstream");
  return (
    <li>
      <Link href={r.href} prefetch={false}>
        <span className="yt-main">
          <b>{nb(r.title)}</b>
          <small>
            {first
              ? t("yt.routeNext", { time: clockOf(first.pd), train: `${first.cat}\u00a0${first.n}` })
              : r.sub}
          </small>
        </span>
        <Usual avg={usual} lang={lang} />
        {first ? (
          <span className="yt-live">
            <St text={depText(t, first.pd, first.late, first.canc)} minutes={first.late} canc={first.canc} />
            {!first.canc && first.pa ? (
              <St
                text={arrText(t, liveName(to), first.pa, first.lateArr, first.arrCanc)}
                minutes={first.lateArr}
                canc={first.arrCanc}
                small
              />
            ) : null}
          </span>
        ) : down ? (
          <span className="yt-live">
            <span className="yt-down">{t("yt.liveDown")}</span>
          </span>
        ) : null}
      </Link>
    </li>
  );
}

function ChangeRow({ r, lang, live }: { r: Row; lang: Lang; live: boolean }) {
  const t = makeT(lang), params = new URLSearchParams(r.href.split("?")[1]),
    incoming = params.get("t") ?? "", station = params.get("at") ?? "", next = params.get("n") ?? "";
  const [times, setTimes] = useState<{ arrival: number; departure: number } | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let active = true;
    loadPairGroup(incoming).then((file) => {
      if (!active) return;
      const at = file[incoming]?.s?.[station], row = at?.b.find(([name]) => name === next);
      if (row) setTimes({ arrival: at.t, departure: row[4] });
      else setMissing(true);
    }, () => { if (active) setMissing(true); });
    return () => { active = false; };
  }, [incoming, station, next]);
  const { run, unavailable } = useLiveChange(live ? liveStation(station) : null, incoming,
    times?.arrival ?? null, next, times?.departure ?? null);
  const walk = readSlow() ? WALK_SLOW : WALK_FAST;
  const forecast = run && (run.a || run.b) ? changeHeadline(run, incoming, next, walk, lang) : null;
  return (
    <li>
      <Link href={r.href} prefetch={false}>
        <span className="yt-main">
          <b>{nb(r.title)}</b>
          <small>{r.sub}</small>
        </span>
        {times ? (
          <span className="yt-avg num">
            {clock(times.arrival)}–{clock(times.departure)}
            <small>{t("check.usual")}</small>
          </span>
        ) : null}
        {forecast || unavailable || missing ? (
          <span className="yt-live">
            {forecast ? <strong>{forecast}</strong> : <span className="yt-down">{t("cx.live.unknown")}</span>}
          </span>
        ) : null}
      </Link>
    </li>
  );
}

export function YourTrains({ lang, month }: { lang: Lang; month: string }) {
  const commute = useHomePlan();
  const t = makeT(lang),
    [saved, setSaved] = useState<Saved[]>([]),
    [editing, setEditing] = useState(false),
    [failed, setFailed] = useState(false),
    [recent, setRecent] = useState<Row[]>([]);
  useEffect(() => {
    const read = () => {
      const s = readSaved(lang),
        seen = new Set(s.map((x) => x.href));
      setSaved(s);
      if (!s.length) setEditing(false);
      setRecent(
        readRecent(lang)
          .filter((x) => !seen.has(x.href))
          .slice(0, 3)
          .map((x) => ({
            kind: /\/(route|strecke)\//.test(x.href) ? "route" : "train",
            href: x.href,
            title: x.title,
            sub: x.sub ?? "",
            live: x.live,
          })),
      );
    };
    read();
    return onSavedChange(read);
  }, [lang]);
  if (!commute && saved.length === 0 && recent.length === 0) return null;
  let liveLeft = commute && nextDeadline(commute.plan,commute.now)-commute.now <= 300 ? 3 : 4,
    routeLive = 1;
  const list = (rows: Row[]) => (
    <ul>
      {rows.map((r) => {
        if (r.kind === "change")
          return <ChangeRow key={r.href} r={r} lang={lang} live={liveLeft-- > 0} />;
        if (r.kind === "route")
          return <RouteRow key={r.href} r={r} lang={lang} live={routeLive-- > 0 && liveLeft-- > 0} />;
        const live = Boolean(r.live) && liveLeft-- > 0,
          qIdx = r.href.indexOf("?"),
          trip = qIdx >= 0 ? tripFromUrl(r.href.slice(qIdx)) : null;
        return trip ? (
          <TripTrainRow saved={rows === saved} key={r.href} r={r} trip={trip} lang={lang} live={live} />
        ) : (
          <WholeTrainRow saved={rows === saved} key={r.href} r={r} lang={lang} live={live} />
        );
      })}
    </ul>
  );
  return (
    <div className="yt-wrap" data-commute={commute?.pair ? "active" : undefined}>
      {commute && (commute.pair ?
        <CommuteBoard {...commute} pair={commute.pair} lang={lang} month={month}/> :
        commute.ready && <Link className="more" href={route(lang,"work")+"#"+commute.edit}>{t("work.notFound")}</Link>)}
      {saved.length > 0 ? (
        <section className="yt" aria-labelledby="yt-h">
          <h2 id="yt-h">
            {t("save.title")}
            <button type="button" className="own-reset" aria-expanded={editing}
              onClick={() => { setEditing(!editing); setFailed(false); }}>
              {t(editing ? "save.done" : "save.manage")}
            </button>
          </h2>
          {failed ? <p role="alert">{t("save.failed")}</p> : null}
          {editing ? (
            <ul>
              {saved.map((r) => (
                <li className="yt-edit" key={r.href}>
                  <span className="yt-main"><b>{r.title}</b><small>{r.sub}</small></span>
                  <button type="button" className="own-reset"
                    aria-label={t("save.removeItem", { name: r.title + " " + r.sub })}
                    onClick={() => setFailed(toggleSaved(lang, r) === "failed")}>
                    {t("save.remove")}
                  </button>
                </li>
              ))}
            </ul>
          ) : list(saved)}
        </section>
      ) : null}
      {recent.length > 0 ? (
        <section className="yt" aria-labelledby="yt-r">
          <h2 id="yt-r">{t("yt.recent")}</h2>
          {list(recent)}
        </section>
      ) : null}
    </div>
  );
}
