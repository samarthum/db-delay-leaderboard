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
// Station IDs for which DB's Timetables /plan endpoint omits long-distance trains (same list as lib/liveChange.ts & api/live.js).
export const NO_LONG_STATIONS = new Set(["Düsseldorf Flughafen", "Köln Messe/Deutz", "Stendal Hbf", "Wolfsburg Hbf"]);

let cached: StationPageData[] | null = null;
let cachedBySlug: Map<string, StationPageData> | null = null;
let cachedSlugMap: Map<string, string> | null = null;

function loadConnectionsByShort(): Map<string, string> {
  const file = path.join(process.cwd(), "data", "connections.json");
  const out = new Map<string, { name: string; runs: number }>();
  if (!fs.existsSync(file)) return new Map();
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as { stations?: { name: string; runs: number }[] };
  for (const s of raw.stations ?? []) {
    const key = shortStation(s.name);
    const cur = out.get(key);
    if (!cur || s.runs > cur.runs) out.set(key, { name: s.name, runs: s.runs });
  }
  return new Map([...out.entries()].map(([k, v]) => [k, v.name]));
}

function build(): StationPageData[] {
  if (cached) return cached;
  const routes = getRoutes().routes;
  const stations = getStations().stations;
  // Some large hubs have multiple EVA rows in stations.json (e.g. Berlin Hbf tief/hoch, München Hbf): merge them so
  // the station headline truly covers all arrivals at that station.
  const merged = new Map<string, { fullName: string; topN: number; sumN: number; sumWeighted: number }>();
  for (const s of stations) {
    const key = shortStation(s.name);
    const cur = merged.get(key);
    if (!cur) {
      merged.set(key, { fullName: s.name, topN: s.n, sumN: s.n, sumWeighted: s.avg * s.n });
    } else {
      cur.sumN += s.n;
      cur.sumWeighted += s.avg * s.n;
      if (s.n > cur.topN) {
        cur.topN = s.n;
        cur.fullName = s.name;
      }
    }
  }
  const connByShort = loadConnectionsByShort();
  const fromMap = new Map<string, RouteEntry[]>();
  const toMap = new Map<string, RouteEntry[]>();
  const names = new Set<string>();
  for (const r of routes) {
    names.add(r.from);
    names.add(r.to);
    if (!fromMap.has(r.from)) fromMap.set(r.from, []);
    fromMap.get(r.from)!.push(r);
    if (!toMap.has(r.to)) toMap.set(r.to, []);
    toMap.get(r.to)!.push(r);
  }

  const list: StationPageData[] = [];
  for (const name of [...names].sort((a, b) => a.localeCompare(b, "de"))) {
    const st = merged.get(name);
    if (!st) continue;
    const fromRoutes = [...(fromMap.get(name) ?? [])].sort((a, b) => b.trips - a.trips || b.avg - a.avg);
    const toRoutes = [...(toMap.get(name) ?? [])].sort((a, b) => b.trips - a.trips || b.avg - a.avg);
    list.push({
      name,
      fullName: st.fullName,
      slug: slugify(name),
      avg: Math.round((st.sumWeighted / st.sumN) * 10) / 10,
      arrivals: st.sumN,
      hasLive: Object.hasOwn(LIVE, name) && !NO_LONG_STATIONS.has(name),
      connName: connByShort.get(name) ?? null,
      fromRoutes,
      toRoutes,
    });
  }
  cached = list;
  cachedBySlug = new Map(list.map((s) => [s.slug, s]));
  cachedSlugMap = new Map();
  for (const s of list) {
    cachedSlugMap.set(s.name, s.slug);
    cachedSlugMap.set(s.fullName, s.slug);
  }
  return list;
}

export function getAllStations(): StationPageData[] {
  return build();
}

export function getAllStationSlugs(): string[] {
  return build().map((s) => s.slug);
}

export function getStationBySlug(slug: string): StationPageData | null {
  build();
  return cachedBySlug!.get(slug) ?? null;
}

export function getStationSlugMap(): Map<string, string> {
  build();
  return cachedSlugMap!;
}
