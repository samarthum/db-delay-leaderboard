import fs from "node:fs";
import path from "node:path";
import { getCrossBorderRoute } from "./crossBorderRoutes";
import { getAllTrainSlugs, getRoutes, getUnitSlugs } from "./data";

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
