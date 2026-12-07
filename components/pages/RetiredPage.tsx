import Link from "next/link";
import { brandedTrainName } from "@/lib/flixtrain";
import { route, type Lang } from "@/lib/i18n";
import { getRetiredNext, retiredLead, retiredSearch, type RetiredEntry, type RetiredKind } from "@/lib/retired";
import { shortStation } from "@/lib/routeSlug";
import { getStationSlugMap } from "@/lib/stations";
import { makeT } from "@/lib/t";
import { Arrow, RouteName } from "../Arrow";
import { NotFoundSearch } from "../NotFoundSearch";

/**
 * A page the 12-month window has dropped (lib/retired.ts): its name, one line on why there are no figures, the search
 * box filled with its two stations, and their station pages. A line whose slug moved, or a train relabelled with the
 * same number and ends, links its live page instead of the search box; a route links its other direction when live. noindex (retiredMetadata), not in the sitemap.
 */
export function RetiredPage({ kind, entry, lang }: { kind: RetiredKind; entry: RetiredEntry; lang: Lang }) {
  const t = makeT(lang),
    from = shortStation(entry.from),
    to = shortStation(entry.to),
    loop = from === to,
    next = getRetiredNext(kind, entry),
    search = retiredSearch(kind, entry, lang),
    slugs = getStationSlugMap();
  // Names in older data can be spelled out ("Berlin Hauptbahnhof"); the station list uses "Hbf".
  const slugOf = (name: string) => {
    for (const n of [name, shortStation(name), name.replace(/Hauptbahnhof/g, "Hbf")]) {
      const s = slugs.get(n) ?? slugs.get(shortStation(n));
      if (s) return s;
    }
    return null;
  };
  const stations = (loop ? [entry.from] : [entry.from, entry.to])
    .map((name) => ({ name, slug: slugOf(name) }))
    .filter((s, i, all): s is { name: string; slug: string } => s.slug !== null && all.findIndex((x) => x.slug === s.slug) === i);
  const links: { href: string; label: React.ReactNode }[] = [];
  if (next && kind !== "routes")
    links.push({
      href: route(lang, kind === "lines" ? "line" : "train", next.slug),
      label: (
        <>
          <b>{brandedTrainName(next.name ?? "")}</b>
          <small>{t(kind === "lines" ? "unit.where.line" : "unit.where.train", { o: shortStation(next.from), d: shortStation(next.to) })}</small>
        </>
      ),
    });
  if (next && kind === "routes")
    links.push({ href: route(lang, "route", next.slug), label: <b>{t("route.reverse", { to, from })}</b> });
  for (const s of stations) links.push({ href: route(lang, "station", s.slug), label: <b>{shortStation(s.name)}</b> });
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
          {loop ? null : (
            <p className="basis" style={{ marginTop: 6, fontSize: 15 }}>
              {t(kind === "lines" ? "unit.where.line" : "unit.where.train", { o: from, d: to })}
            </p>
          )}
        </>
      )}
      <p className="lead" style={{ marginTop: 12, maxWidth: 560 }}>
        {retiredLead(kind, entry, lang)}
      </p>
      {kind !== "routes" && next ? null : (
        <div style={{ maxWidth: 560 }}>
          <NotFoundSearch
            action={route(lang, "home")}
            label={t("notfound.go")}
            placeholder={t("home.placeholder")}
            initial={search.value}
            href={search.href}
          />
        </div>
      )}
      {links.length ? (
        <ul className="linklist" style={{ marginTop: 28 }}>
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} prefetch={false}>
                <span>{l.label}</span>
                <Arrow />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
