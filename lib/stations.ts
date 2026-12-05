import fs from "node:fs";
import path from "node:path";
import type { RouteEntry } from "./types";
import { getRoutes, getStations } from "./data";
import { shortStation, slugify } from "./routeSlug";
import LIVE_STATIONS from "../data/live-stations.json";

export interface StationPageData {
  name: string;
  fullName: string;
  slug: string;
  avg: number;
  arrivals: number;
  hasLive: boolean;
  connName: string | null;
  fromRoutes: RouteEntry[];
  toRoutes: RouteEntry[];
}

const LIVE = LIVE_STATIONS as unknown as Record<string, { eva: string; name: string }>;
export const NO_LONG_STATIONS = new Set([
  "Düsseldorf Flughafen",
  "Köln Messe/Deutz",
  "Stendal Hbf",
  "Wolfsburg Hbf",
]);

let cached: StationPageData[] | null = null;
let cachedBySlug: Map<string, StationPageData> | null = null;
let cachedSlugMap: Map<string, string> | null = null;

function loadConnectionsByShort(): Map<string, string> {
  const file = path.join(process.cwd(), "data", "connections.json");
  if (!fs.existsSync(file)) return new Map();
  const out = new Map<string, { name: string; runs: number }>();
  for (const s of (
    JSON.parse(fs.readFileSync(file, "utf8")) as { stations?: { name: string; runs: number }[] }
  ).stations ?? []) {
    const k = shortStation(s.name),
      cur = out.get(k);
    if (!cur || s.runs > cur.runs) out.set(k, { name: s.name, runs: s.runs });
  }
  return new Map([...out].map(([k, v]) => [k, v.name]));
}

function build(): StationPageData[] {
  if (cached) return cached;
  const merged = new Map<string, { fullName: string; topN: number; sumN: number; sumWeighted: number }>();
  for (const s of getStations().stations) {
    const k = shortStation(s.name),
      cur = merged.get(k);
    if (!cur) merged.set(k, { fullName: s.name, topN: s.n, sumN: s.n, sumWeighted: s.avg * s.n });
    else {
      cur.sumN += s.n;
      cur.sumWeighted += s.avg * s.n;
      if (s.n > cur.topN) {
        cur.topN = s.n;
        cur.fullName = s.name;
      }
    }
  }
  const connByShort = loadConnectionsByShort();
  const fromMap = new Map<string, RouteEntry[]>(),
    toMap = new Map<string, RouteEntry[]>(),
    names = new Set<string>();
  for (const r of getRoutes().routes) {
    names.add(r.from);
    names.add(r.to);
    (fromMap.get(r.from) ?? fromMap.set(r.from, []).get(r.from)!).push(r);
    (toMap.get(r.to) ?? toMap.set(r.to, []).get(r.to)!).push(r);
  }
  const byTrips = (a: RouteEntry, b: RouteEntry) => b.trips - a.trips || b.avg - a.avg;
  const list: StationPageData[] = [];
  for (const name of [...names].sort((a, b) => a.localeCompare(b, "de"))) {
    const st = merged.get(name);
    if (!st) continue;
    list.push({
      name,
      fullName: st.fullName,
      slug: slugify(name),
      avg: Math.round((st.sumWeighted / st.sumN) * 10) / 10,
      arrivals: st.sumN,
      hasLive: Object.hasOwn(LIVE, name) && !NO_LONG_STATIONS.has(name),
      connName: connByShort.get(name) ?? null,
      fromRoutes: [...(fromMap.get(name) ?? [])].sort(byTrips),
      toRoutes: [...(toMap.get(name) ?? [])].sort(byTrips),
    });
  }
  cached = list;
  cachedBySlug = new Map(list.map((s) => [s.slug, s]));
  cachedSlugMap = new Map(
    list.flatMap((s) => [
      [s.name, s.slug],
      [s.fullName, s.slug],
    ]),
  );
  return list;
}

export const getAllStations = () => build();
export const getAllStationSlugs = () => build().map((s) => s.slug);
export const getStationBySlug = (slug: string) => (build(), cachedBySlug!.get(slug) ?? null);
export const getStationSlugMap = () => (build(), cachedSlugMap!);
