import fs from "node:fs";
import path from "node:path";
import { getCrossBorderRoute, getCrossBorderRoutes } from "./crossBorderRoutes";
import { getAllTrainSlugs, getRoutes, getStats, getUnitSlugs } from "./data";
import { brandedTrainName } from "./flixtrain";
import type { Lang } from "./i18n";
import { shortStation } from "./routeSlug";
import { makeT } from "./t";

/**
 * Train, line and route pages that the 12-month window has dropped (data/retired.json, kept by scripts/retired.mjs
 * after each refresh). Their addresses keep a quiet noindex page instead of a 404: search engines, bookmarks and
 * "Your trains" still point at them. A slug that is live again is built from the data as usual and never shows here.
 */
export type RetiredKind = "trains" | "lines" | "routes";
export interface RetiredEntry {
  name?: string;
  from: string;
  to: string;
  until: string;
  /** A cross-border route (from the timetable abroad, not the 4,000-trip rule). */
  abroad?: boolean;
}
type RetiredFile = Record<RetiredKind, Record<string, RetiredEntry>>;

let cached: RetiredFile | null = null;
const file = (): RetiredFile => {
  if (cached) return cached;
  const p = path.join(process.cwd(), "data", "retired.json");
  cached = fs.existsSync(p)
    ? (JSON.parse(fs.readFileSync(p, "utf8")) as RetiredFile)
    : { trains: {}, lines: {}, routes: {} };
  return cached;
};

let live: Record<"trains" | "lines", Set<string>> | null = null;
const isLive = (kind: RetiredKind, slug: string) => {
  live ??= { trains: new Set(getAllTrainSlugs()), lines: new Set(getUnitSlugs("regional")) };
  return kind === "routes"
    ? getRoutes().routes.some((r) => r.slug === slug) || getCrossBorderRoute(slug) !== null
    : live[kind].has(slug);
};

/** Slugs to build a retired page for: in the file and not live in the current data. */
export const getRetiredSlugs = (kind: RetiredKind): string[] =>
  Object.keys(file()[kind] ?? {}).filter((slug) => !isLive(kind, slug));

export const getRetired = (kind: RetiredKind, slug: string): RetiredEntry | null =>
  isLive(kind, slug) ? null : (file()[kind]?.[slug] ?? null);

/** A live page that carries on where the retired one stopped: a regional line whose slug changed (same name, one end
 *  station the same, e.g. RE 2 Hof - München now listed from München), or a route's other direction. */
export interface RetiredNext {
  slug: string;
  from: string;
  to: string;
  name?: string;
}
export function getRetiredNext(kind: RetiredKind, e: RetiredEntry): RetiredNext | null {
  if (kind === "lines") {
    const r = getStats().rankings.regional;
    const same = [...r.minutes, ...r.percent].filter(
      (u) => u.name === e.name && [u.origin, u.dest].some((s) => s === e.from || s === e.to),
    );
    const best = same.find((u) => [u.origin, u.dest].includes(e.from) && [u.origin, u.dest].includes(e.to)) ?? same[0];
    return best ? { slug: best.slug, from: best.origin, to: best.dest, name: best.name } : null;
  }
  if (kind === "routes") {
    const back = getRoutes().routes.find((x) => x.from === e.to && x.to === e.from);
    if (back) return { slug: back.slug, from: back.from, to: back.to };
    const abroad = getCrossBorderRoutes().find((x) => x.fromFull === e.to && x.toFull === e.from) ??
      getCrossBorderRoutes().find((x) => x.from === e.to && x.to === e.from);
    return abroad ? { slug: abroad.slug, from: abroad.from, to: abroad.to } : null;
  }
  return null;
}

/** The one sentence a retired page leads with (also its meta description). */
export const retiredLead = (kind: RetiredKind, e: RetiredEntry) =>
  kind === "lines" && getRetiredNext(kind, e)
    ? ("retired.moved" as const)
    : kind === "routes"
      ? e.abroad
        ? ("retired.abroad" as const)
        : ("retired.route" as const)
      : ("retired.runs" as const);

/** The page title: a route's two stations, a line's name and ends (two RE 2 lines must not share a tab title), a train's name. */
export function retiredTitle(kind: RetiredKind, e: RetiredEntry, lang: Lang): string {
  const t = makeT(lang),
    from = shortStation(e.from),
    to = shortStation(e.to);
  if (kind === "routes") return `${from} ${t("route.to")} ${to}`;
  const name = brandedTrainName(e.name ?? "");
  return kind === "lines" && from !== to ? `${name} – ${from} ↔ ${to}` : name;
}
