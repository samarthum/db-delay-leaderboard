import fs from "node:fs";
import path from "node:path";
import { getCrossBorderRoute, getCrossBorderRoutes } from "./crossBorderRoutes";
import { getAllTrainSlugs, getRoutes, getSearchTrain, getStats, getUnitSlugs } from "./data";
import { brandedTrainName } from "./flixtrain";
import { route, type Lang } from "./i18n";
import { routeSlug, shortStation } from "./routeSlug";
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
 *  station the same, e.g. RE 2 Hof - München now listed from München), a train relabelled with the same number and the
 *  same two end stations (EC 172 now RJ 172), or a route's other direction. */
export interface RetiredNext {
  slug: string;
  from: string;
  to: string;
  name?: string;
}
/** "Berlin Hauptbahnhof" and "Berlin Hbf" are one station. */
const sameStation = (a: string, b: string) => shortStation(a) === shortStation(b);
let byNumber: Map<string, string[]> | null = null;
export function getRetiredNext(kind: RetiredKind, e: RetiredEntry): RetiredNext | null {
  if (kind === "trains") {
    const num = (e.name ?? "").split(" ").at(-1) ?? "";
    if (!byNumber) {
      byNumber = new Map();
      for (const slug of getAllTrainSlugs()) {
        const n = slug.split("-").at(-1)!;
        (byNumber.get(n) ?? byNumber.set(n, []).get(n)!).push(slug);
      }
    }
    for (const slug of byNumber.get(num) ?? []) {
      const u = getSearchTrain(slug);
      if (u && String(u.num) === num && sameStation(u.origin, e.from) && sameStation(u.dest, e.to))
        return { slug, from: u.origin, to: u.dest, name: `${u.type} ${u.num}` };
    }
    return null;
  }
  if (kind === "lines") {
    const r = getStats().rankings.regional;
    const same = [...r.minutes, ...r.percent].filter(
      (u) => u.name === e.name && [u.origin, u.dest].some((s) => s === e.from || s === e.to),
    );
    const best = same.find((u) => [u.origin, u.dest].includes(e.from) && [u.origin, u.dest].includes(e.to)) ?? same[0];
    return best ? { slug: best.slug, from: best.origin, to: best.dest, name: best.name } : null;
  }
  const back = getRoutes().routes.find((x) => x.from === e.to && x.to === e.from);
  if (back) return { slug: back.slug, from: back.from, to: back.to };
  const abroad =
    getCrossBorderRoutes().find((x) => x.fromFull === e.to && x.toFull === e.from) ??
    getCrossBorderRoutes().find((x) => x.from === e.to && x.to === e.from);
  return abroad ? { slug: abroad.slug, from: abroad.from, to: abroad.to } : null;
}

/** The one sentence a retired page leads with (also its meta description). */
export function retiredLead(kind: RetiredKind, e: RetiredEntry, lang: Lang): string {
  const t = makeT(lang),
    next = kind === "routes" ? null : getRetiredNext(kind, e);
  if (next && kind === "trains") return t("retired.renamed", { name: brandedTrainName(next.name ?? "") });
  if (next) return t("retired.moved");
  if (kind === "routes") return t(e.abroad ? "retired.abroad" : "retired.route");
  return t("retired.runs");
}

/** The page title: a route's two stations, a line's name and ends (two RE 2 lines must not share a tab title), a train's name. */
export function retiredTitle(kind: RetiredKind, e: RetiredEntry, lang: Lang): string {
  const t = makeT(lang),
    from = shortStation(e.from),
    to = shortStation(e.to);
  if (kind === "routes") return `${from} ${t("route.to")} ${to}`;
  const name = brandedTrainName(e.name ?? "");
  return kind === "lines" && from !== to ? `${name} – ${from} ↔ ${to}` : name;
}

/** What the page's search box holds, and where pressing it should land while it still holds that: a train's two
 *  stations open their live route page when there is one, otherwise the home search lists the trains between them;
 *  a train that starts and ends at one station searches that station; a line searches its name. */
export function retiredSearch(kind: RetiredKind, e: RetiredEntry, lang: Lang): { value: string; href: string | null } {
  const t = makeT(lang),
    from = shortStation(e.from),
    to = shortStation(e.to);
  if (kind === "lines") return { value: e.name ?? from, href: null };
  if (kind === "trains" && from === to) return { value: from, href: null };
  const value = `${from} ${t("route.to")} ${to}`;
  if (kind === "routes") return { value, href: null };
  const slug = routeSlug(e.from, e.to);
  const live = getRoutes().routes.some((r) => r.slug === slug) || getCrossBorderRoute(slug) !== null;
  return { value, href: live ? route(lang, "route", slug) : null };
}
