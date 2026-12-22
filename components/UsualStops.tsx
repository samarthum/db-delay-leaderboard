import Link from "next/link";
import { fmtDate } from "@/lib/format";
import { getPageStops, recentPlan } from "@/lib/data";
import { route, type Lang } from "@/lib/i18n";
import { clock, type RawStop } from "@/lib/routeSearch";
import { shortStation } from "@/lib/routeSlug";
import { getStationSlugMap } from "@/lib/stations";
import { makeT } from "@/lib/t";

// A train number can cover separate services. Never join a terminus to another
// origin, or turn a backwards clock into an invented overnight trip.
function timeline(stops: RawStop[], dated: boolean) {
  let previous = -Infinity;
  const rows = [];
  for (const [i, dep, arr, , , , , , offset] of stops) {
    const first = arr ?? dep;
    if (first === null) return null;
    if (dated) {
      // The weekly sequence already has absolute wall minutes. A one-sided
      // intermediate stop means boarding or alighting is restricted.
      rows.push({ i, arr: arr === null ? null : offset,
        dep: dep === null ? null : offset + (dep - first + 1440) % 1440 });
      continue;
    }
    if (rows.length && arr === null) return null;
    const start = first + Math.round((offset - first) / 1440) * 1440;
    const end = dep === null ? null : start + (dep - first + 1440) % 1440;
    if (start <= previous || Math.abs(offset - start) > 2 || (end !== null && end - start >= 60)) return null;
    rows.push({ i, arr: arr === null ? null : start, dep: end });
    previous = end ?? Infinity;
  }
  return rows;
}

export function UsualStops({ train, lang }: { train: string; lang: Lang }) {
  const { stations, trains } = getPageStops(train);
  const stops = trains[0]?.[2];
  if (!stops || stops.length < 2) return null;
  const t = makeT(lang), slugs = getStationSlugMap(), plan = recentPlan(train), rows = timeline(stops, !!plan);
  const station = (name: string) => {
    const label = shortStation(name), slug = slugs.get(name) ?? slugs.get(label);
    return slug ? <Link prefetch={false} href={route(lang, "station", slug)}>{label}</Link> : label;
  };
  const title = plan ? t("train.planStops", { date: fmtDate(plan.date, lang) }) : t(rows ? "train.usualStops" : "train.stations", { train });
  const start = rows?.[0].arr ?? rows?.[0].dep ?? 0;
  const time = (m: number | null) => m === null ? "–" : (
    <>{clock(m)}{Math.floor(m / 1440) > Math.floor(start / 1440) ? <small>{t("check.nextDay")}</small> : null}</>
  );
  return (
    <details className="fold usual-stops">
      <summary><span>{title}</span></summary>
      <div className="body">
        {rows ? (
          <>
            <p className="basis">{t("train.usualNote")}</p>
            <table aria-label={title}>
              <thead>
                <tr><th scope="col">{t("train.station")}</th><th scope="col">{t("live.arr")}</th><th scope="col">{t("live.dep")}</th></tr>
              </thead>
              <tbody>
                {rows.map(({ i, arr, dep }) => (
                  <tr key={i}>
                    <th scope="row">{station(stations[i])}</th>
                    <td>{time(arr)}</td>
                    <td>{time(dep)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <ul>{[...new Set(stations)].sort((a, b) => a.localeCompare(b, lang)).map((s) => (
            <li key={s}>{station(s)}</li>
          ))}</ul>
        )}
      </div>
    </details>
  );
}
