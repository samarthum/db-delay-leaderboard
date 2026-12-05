"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { delayColor, LATE, liveColor } from "@/lib/colors";
import { fmt1 } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { onSavedChange, readSaved } from "@/lib/saved";
import { readRecent } from "@/lib/recent";
import { loadRouteTable, runSearch } from "@/lib/searchClient";
import { unitName } from "@/lib/searchCore";
import { shortStation } from "@/lib/routeSlug";
import { makeT, type T } from "@/lib/t";
import { tripFromUrl, type TripParams } from "@/lib/trip";
import type { LiveTrain } from "./LiveBoard";
import { clockAfter, clockOf, dayWord, liveName, useLiveAnswer } from "./LiveNow";
import type { TripEnd } from "./TripEnds";

interface Row {
  kind: "train" | "route";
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
  | { ok: true; run: { on: TripEnd | null; off: TripEnd | null; pd: string; pa: string } | null }
  | { ok: false; error: string };

function TripTrainRow({ r, trip, lang, live }: { r: Row; trip: TripParams; lang: Lang; live: boolean }) {
  const t = makeT(lang),
    usual = useUsual(r),
    [ans, setAns] = useState<TripRowAnswer | null>(null);
  useEffect(() => {
    if (!live || !r.live) return;
    let on = true;
    fetch(`/api/live/?${new URLSearchParams({ train: r.live, on: trip.on, off: trip.off })}`)
      .then((x) => x.json())
      .then((j: TripRowAnswer) => on && setAns(j))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [live, r.live, trip.on, trip.off]);
  const run = ans?.ok ? ans.run : null,
    down = Boolean(ans && !ans.ok && (ans.error === "busy" || ans.error === "upstream"));
  const dep = run?.on && (run.on.live || run.on.canc) ? run.on : null,
    arr = run?.off && (run.off.live || run.off.canc) ? run.off : null;
  return (
    <li>
      <Link href={r.href} prefetch={false}>
        <span className="yt-main">
          <b>{nb(r.title)}</b>
          <small>{nb(r.sub)}</small>
        </span>
        <Usual avg={usual} lang={lang} />
        {dep || arr ? (
          <span className="yt-live">
            {dep ? (
              <St text={depText(t, dep.pt, dep.late, dep.canc)} minutes={dep.late} canc={dep.canc} />
            ) : null}
            {dep?.canc ? <span className="yt-hint">{t("yt.cancHint")}</span> : null}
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
    </li>
  );
}

function WholeTrainRow({ r, lang, live }: { r: Row; lang: Lang; live: boolean }) {
  const t = makeT(lang),
    usual = useUsual(r),
    { live: a, next, error } = useLiveAnswer(live && r.live ? r.live : null);
  const down = error === "busy" || error === "upstream",
    on = a && !a.run.borderUnknown ? a.run : null;
  const sub = a
    ? t("yt.today", { time: clockOf(a.run.pd), from: nb(a.from) })
    : next
      ? t("yt.next", { day: dayWord(next.next.pd, lang, t), time: clockOf(next.next.pd) })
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
    </li>
  );
}

function RouteRow({ r, lang, live }: { r: Row; lang: Lang; live: boolean }) {
  const t = makeT(lang),
    usual = useUsual(r),
    [from, to] = r.title.split(" → ");
  const [first, setFirst] = useState<LiveTrain | null>(null),
    [down, setDown] = useState(false);
  useEffect(() => {
    if (!live || !from || !to) return;
    let on = true;
    fetch(`/api/live/?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .then((x) => x.json())
      .then((j: { ok: boolean; error?: string; asOf?: string; trains?: LiveTrain[] }) => {
        if (!on) return;
        if (j.ok && j.trains)
          setFirst(j.trains.find((x) => !x.canc && x.pd >= (j.asOf ?? "")) ?? j.trains[0] ?? null);
        else if (j.error === "busy" || j.error === "upstream") setDown(true);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [from, to, live]);
  return (
    <li>
      <Link href={r.href} prefetch={false}>
        <span className="yt-main">
          <b>{nb(r.title)}</b>
          <small>
            {!/[?&]t=/.test(r.href) && first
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

export function YourTrains({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    [saved, setSaved] = useState<Row[]>([]),
    [recent, setRecent] = useState<Row[]>([]);
  useEffect(() => {
    const read = () => {
      const s = readSaved(lang),
        seen = new Set(s.map((x) => x.href));
      setSaved(s.map((x) => ({ kind: x.kind, href: x.href, title: x.title, sub: x.sub, live: x.live })));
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
  if (saved.length === 0 && recent.length === 0) return null;
  let liveLeft = 4,
    routeLive = 1;
  const list = (rows: Row[]) => (
    <ul>
      {rows.map((r) => {
        if (r.kind === "route")
          return <RouteRow key={r.href} r={r} lang={lang} live={routeLive-- > 0 && liveLeft-- > 0} />;
        const live = Boolean(r.live) && liveLeft-- > 0,
          qIdx = r.href.indexOf("?"),
          trip = qIdx >= 0 ? tripFromUrl(r.href.slice(qIdx)) : null;
        return trip ? (
          <TripTrainRow key={r.href} r={r} trip={trip} lang={lang} live={live} />
        ) : (
          <WholeTrainRow key={r.href} r={r} lang={lang} live={live} />
        );
      })}
    </ul>
  );
  return (
    <div className="yt-wrap">
      {saved.length > 0 ? (
        <section className="yt" aria-labelledby="yt-h">
          <h2 id="yt-h">{t("save.title")}</h2>
          {list(saved)}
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
