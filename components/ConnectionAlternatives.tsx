import Link from "next/link";
import { bookingUrl } from "@/lib/booking";
import { route, type Lang } from "@/lib/i18n";
import type { LiveChange } from "@/lib/liveChange";
import { clockOf } from "@/lib/liveClock";
import { makeT } from "@/lib/t";
import { tripQuery } from "@/lib/trip";
import { useAlternatives, minutes } from "@/lib/alternatives";

export function ConnectionAlternatives({ lang, run, from, train, next, walk, to, pick, locked }: {
  lang: Lang; run: LiveChange; from: string; train: string; next: string; walk: number;
  to: string | undefined; locked?: boolean; pick: (to: string) => void;
}) {
  const stops = run.b?.stops ?? [];
  const result = useAlternatives(run, from, to, train, next, walk);
  if (!result) return null;
  const { options, board, later, now } = result;
  const t = makeT(lang);
  if (!to) return <p className="note">{t("cx.alt.unsupported")}</p>;
  const db = bookingUrl(from, to);

  return (
    <section className="cx-alt" aria-labelledby="cx-alt-heading">
      <h2 id="cx-alt-heading">
        {!locked && stops.length > 1 ? (
          <label className="cx-dest">
            {t("cx.alt.to")}
            <select value={to} onChange={e => pick(e.target.value)}>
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
