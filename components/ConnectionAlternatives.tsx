import Link from "next/link";
import { useState } from "react";
import { bookingUrl } from "@/lib/booking";
import { route, type Lang } from "@/lib/i18n";
import type { LiveChange, LiveSide } from "@/lib/liveChange";
import { clockOf } from "@/lib/liveClock";
import { makeT } from "@/lib/t";
import { tripQuery, type TripParams } from "@/lib/trip";
import { localMinutes } from "@/lib/upcomingWindow";
import { useLiveFeed } from "./useLiveFeed";

type Departure = Pick<LiveSide, "pt" | "ct" | "plat" | "platChanged"> & { train: string; trip?: TripParams };
type Board = { ok: true; asOf: string; alternatives: Departure[] } | { ok: false; error: string };

// DB timestamps are Berlin wall times including the service date. Keep the date
// when comparing late evening arrivals with departures after midnight.
function minutes(s: string) {
  return Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(6, 8), +s.slice(8)) / 60000;
}

export function ConnectionAlternatives({ lang, run, from, train, next, walk }: {
  lang: Lang; run: LiveChange; from: string; train: string; next: string; walk: number;
}) {
  const { a, b, spare } = run;
  const [picked, setPicked] = useState("");
  const stops = b?.stops ?? [];
  const to = stops.includes(picked) ? picked : stops.at(-1);
  const needed = a && !a.canc && b && (b.canc || (spare !== null && spare < walk));
  const arrival = a ? minutes(a.ct || a.pt) : 0;
  const later = arrival > minutes(run.asOf) + 120;
  const query = needed && to && !later ? new URLSearchParams({ from, to, alternatives: "1" }) : null;
  const board = useLiveFeed<Board>(query ? `/api/live/?${query}` : null);
  if (!needed) return null;
  const t = makeT(lang);
  if (!to) return <p className="note">{t("cx.alt.unsupported")}</p>;

  const asOf = board?.ok && board.asOf > run.asOf ? board.asOf : run.asOf;
  // Two cached DB readings can both predate the current minute. Account for
  // that gap, including midnight, without trusting a badly set device clock.
  const reported = minutes(asOf);
  const elapsed = (localMinutes() - reported % 1440 + 1440) % 1440;
  const now = reported + (elapsed <= 3 ? elapsed : 0);
  const options = board?.ok ? board.alternatives?.filter(d => {
    const departure = minutes(d.ct || d.pt);
    return d.train !== train && d.train !== next && departure > now && departure >= arrival + walk;
  }).slice(0, 3) : null;
  const db = bookingUrl(from, to);

  return (
    <section className="cx-alt" aria-labelledby="cx-alt-heading">
      <h2 id="cx-alt-heading">
        {stops.length > 1 ? (
          <label className="cx-dest">
            {t("cx.alt.to")}
            <select value={to} onChange={e => setPicked(e.target.value)}>
              {stops.map(s => <option key={s}>{s}</option>)}
            </select>
          </label>
        ) : <>{t("cx.alt.to")} {to}</>}
      </h2>
      {!later && <p className="cx-alt-scope">{t("cx.alt.scope")}</p>}
      <div role="status">
        {options?.length ? options.map(d => {
          const dep = d.ct || d.pt;
          return (
            <Link key={d.train + d.pt} className="cx-time"
              href={route(lang, "home") + "?q=" + encodeURIComponent(d.train) + tripQuery(d.trip, true)} prefetch={false}>
              <b>{d.train}</b>
              <span>
                {d.plat && <strong>{t(d.platChanged ? "live.platNew" : "live.plat", { p: d.plat })}</strong>}
                <small>{t(d.ct ? "cx.alt.estimate" : "cx.alt.plan")}</small>
              </span>
              <span className="num">
                {Math.floor(minutes(dep) / 1440) > Math.floor(now / 1440) && <small>{t("live.next.tomorrow")}</small>}
                {dep !== d.pt && <s>{clockOf(d.pt)}</s>}
                <b>{clockOf(dep)}</b>
              </span>
            </Link>
          );
        }) : <p className="note">{t(later ? "cx.alt.later" : !board ? "check.loading"
          : !options ? "cx.live.unknown" : "cx.alt.none")}</p>}
      </div>
      <div className="cx-alt-foot">
        {board?.ok && options && <span>{t("cx.alt.updated", { time: clockOf(board.asOf) })}</span>}
        {db && <a href={db}>{t("cx.alt.db")}</a>}
      </div>
    </section>
  );
}
