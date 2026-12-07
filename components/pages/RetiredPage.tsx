import Link from "next/link";
import { brandedTrainName } from "@/lib/flixtrain";
import { route, type Lang } from "@/lib/i18n";
import type { RetiredEntry, RetiredKind } from "@/lib/retired";
import { shortStation } from "@/lib/routeSlug";
import { getStationSlugMap } from "@/lib/stations";
import { makeT } from "@/lib/t";
import { Arrow, RouteName } from "../Arrow";
import { NotFoundSearch } from "../NotFoundSearch";

/**
 * A page the 12-month window has dropped (lib/retired.ts): its name, one line on why there are no figures, the search
 * box filled with its two stations, and their station pages. noindex (retiredMetadata), not in the sitemap.
 */
export function RetiredPage({ kind, entry, lang }: { kind: RetiredKind; entry: RetiredEntry; lang: Lang }) {
  const t = makeT(lang),
    from = shortStation(entry.from),
    to = shortStation(entry.to),
    slugs = getStationSlugMap();
  const stations = [entry.from, entry.to]
    .map((name) => ({ name, slug: slugs.get(name) ?? slugs.get(shortStation(name)) ?? null }))
    .filter((s, i, all): s is { name: string; slug: string } => s.slug !== null && all.findIndex((x) => x.slug === s.slug) === i);
  return (
    <main id="main" className="container page">
      {kind === "routes" ? (
        <h1 className="h1" style={{ marginTop: 20 }}>
          <RouteName from={entry.from} to={entry.to} word={t("route.to")} />
        </h1>
      ) : (
        <>
          <h1 className="h1" style={{ marginTop: 20 }}>
            {brandedTrainName(entry.name ?? "")}
          </h1>
          <p className="basis" style={{ marginTop: 6, fontSize: 15 }}>
            {t(kind === "lines" ? "unit.where.line" : "unit.where.train", { o: from, d: to })}
          </p>
        </>
      )}
      <p className="lead" style={{ marginTop: 12, maxWidth: 560 }}>
        {t(kind === "routes" ? "retired.route" : "retired.runs")}
      </p>
      <div style={{ maxWidth: 560 }}>
        <NotFoundSearch
          action={route(lang, "home")}
          label={t("notfound.go")}
          placeholder={t("home.placeholder")}
          initial={`${from} ${t("route.to")} ${to}`}
        />
      </div>
      {stations.length ? (
        <ul className="linklist" style={{ marginTop: 28 }}>
          {stations.map((s) => (
            <li key={s.slug}>
              <Link href={route(lang, "station", s.slug)} prefetch={false}>
                <b>{s.name}</b>
                <Arrow />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
