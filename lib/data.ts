import fs from "node:fs";
import path from "node:path";
import type { Category, CompensationFile, Monthly, RouteEntry, RoutesFile, Stats, StationsFile, UnitDetail } from "./types";
import { shortStation } from "./routeSlug";
import { decode, trainPageSlug, unitName, type RawUnit, type SearchUnit } from "./searchCore";

const DATA_DIR = path.join(process.cwd(), "data");
const CATEGORY_DIR: Record<Category, string> = { longDistance: "trains", regional: "lines" };

function readJson<T>(...parts: string[]): T {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, ...parts), "utf8")) as T;
}

let statsCache: Stats | undefined;
let monthlyCache: Monthly | undefined;
let stationsCache: StationsFile | undefined;
const unitCache = new Map<string, UnitDetail>();
let routesCache: RoutesFile | undefined;
let compCache: CompensationFile | undefined;
let pairsCache: Record<string, unknown> | undefined;

export function getStats(): Stats {
  return (statsCache ??= readJson<Stats>("stats.json"));
}

export function getMonthly(): Monthly {
  return (monthlyCache ??= readJson<Monthly>("monthly.json"));
}

export function getStations(): StationsFile {
  return (stationsCache ??= readJson<StationsFile>("stations.json"));
}

export function getUnit(category: Category, slug: string): UnitDetail {
  const key = `${category}/${slug}`;
  let u = unitCache.get(key);
  if (!u) {
    u = readJson<UnitDetail>(CATEGORY_DIR[category], `${slug}.json`);
    unitCache.set(key, u);
  }
  return u;
}

/** Slugs of every train or line with a full detail file (data/trains or data/lines): the union of both stored rankings. */
export function getUnitSlugs(category: Category): string[] {
  const r = getStats().rankings[category];
  return [...new Set([...r.minutes, ...r.percent].map((t) => t.slug))].sort();
}

let fullSlugsCache: Record<Category, Set<string>> | undefined;

/** True when `slug` has a full detail JSON file in data/trains/ or data/lines/. */
export function hasFullUnit(category: Category, slug: string): boolean {
  if (!fullSlugsCache) {
    fullSlugsCache = {
      longDistance: new Set(getUnitSlugs("longDistance")),
      regional: new Set(getUnitSlugs("regional")),
    };
  }
  return fullSlugsCache[category].has(slug);
}

interface SearchTrainCache {
  bySlug: Map<string, SearchUnit>;
  slugByName: Map<string, string>;
  allSlugs: string[];
}

let searchTrainCache: SearchTrainCache | undefined;

function loadSearchTrains(): SearchTrainCache {
  if (searchTrainCache) return searchTrainCache;
  const full = new Set(getUnitSlugs("longDistance"));
  const bySlug = new Map<string, SearchUnit>();
  const slugByName = new Map<string, string>();
  const dir = path.join(DATA_DIR, "search");
  for (const name of fs.readdirSync(dir).sort()) {
    if (!/^s-.+\.json$/.test(name)) continue;
    const rows = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as RawUnit[];
    for (const r of rows) {
      if (r[2] !== 0) continue;
      const u = decode(r);
      const slug = trainPageSlug(u)!;
      slugByName.set(unitName(u), slug);
      // Do not shadow a full ranked train page with an alias (e.g. IC 417 -> ic-407).
      if (!full.has(slug) && !bySlug.has(slug)) bySlug.set(slug, u);
    }
  }
  const allSlugs = [...new Set([...full, ...bySlug.keys()])].sort();
  searchTrainCache = { bySlug, slugByName, allSlugs };
  return searchTrainCache;
}

/** Every long-distance train slug that gets a static /train/[slug] page (ranked 49 + all search-indexed trains). */
export function getAllTrainSlugs(): string[] {
  return loadSearchTrains().allSlugs;
}

/** Search-index record for a non-ranked long-distance train page, or null when not found. */
export function getSearchTrain(slug: string): SearchUnit | null {
  return loadSearchTrains().bySlug.get(slug) ?? null;
}

/** Map from display train name ("ICE 1103", "IC 417") to its canonical train page slug ("ice-1103", "ic-407"). */
export function getTrainSlugMap(): Map<string, string> {
  return loadSearchTrains().slugByName;
}

let routesByTrainCache: Map<string, RouteEntry[]> | undefined;

/** Route pages that list this train, biggest first (indexed once so thousands of train pages export fast). */
export function getRoutesForTrain(name: string, limit = 5): RouteEntry[] {
  if (!routesByTrainCache) {
    routesByTrainCache = new Map();
    for (const r of getRoutes().routes) {
      for (const x of r.list) {
        const key = `${x[0]} ${x[1]}`;
        let arr = routesByTrainCache.get(key);
        if (!arr) {
          arr = [];
          routesByTrainCache.set(key, arr);
        }
        arr.push(r);
      }
    }
    for (const arr of routesByTrainCache.values()) arr.sort((a, b) => b.trips - a.trips);
  }
  return (routesByTrainCache.get(name) ?? []).slice(0, limit);
}

let searchParamsCache: { searchMinRuns: number; searchFewRuns: number; searchMinWeekdayRuns: number; lateMinutes: number } | undefined;

export function getSearchParams() {
  if (!searchParamsCache) {
    const idx = readJson<{ params: { searchMinRuns: number; searchFewRuns: number; searchMinWeekdayRuns: number; lateMinutes: number } }>("search", "index.json");
    searchParamsCache = idx.params;
  }
  return searchParamsCache;
}

let lateBySlug: Map<string, number> | undefined;

/**
 * Share of measured trips that arrived 15+ min late, for a train or line page, from the search shards, so a page
 * and the search result for the same train show the same number. null when the unit is not in the index.
 */
export function getLatePct(slug: string): number | null {
  if (!lateBySlug) {
    lateBySlug = new Map();
    const dir = path.join(DATA_DIR, "search");
    for (const name of fs.readdirSync(dir)) {
      if (!/^s-.+\.json$/.test(name)) continue;
      const rows = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as unknown[][];
      for (const r of rows) {
        const rowSlug = r[12];
        if (typeof rowSlug === "string") lateBySlug.set(rowSlug, r[6] as number);
      }
    }
  }
  return lateBySlug.get(slug) ?? null;
}

export function getCompensation(): CompensationFile {
  return (compCache ??= readJson<CompensationFile>("compensation.json"));
}

/** [measured runs, runs 60+ min late, runs 120+ min late] of a long-distance train at its last stop, or null. */
export function getTrainCompensation(name: string): [number, number, number] | null {
  return getCompensation().trains?.[name] ?? null;
}

/** [trips, % 60+ min late, % 120+ min late] for a route page, or null. */
export function getRouteCompensation(slug: string): [number, number | null, number | null] | null {
  return getCompensation().routes[slug] ?? null;
}

export function getRoutes(): RoutesFile {
  return (routesCache ??= readJson<RoutesFile>("routes.json"));
}

export function getRoute(slug: string): RouteEntry {
  const r = getRoutes().routes.find((x) => x.slug === slug);
  if (!r) throw new Error(`no route "${slug}" in data/routes.json`);
  return r;
}

/** The route in the other direction, when it has a page too. */
export function getReverseRoute(r: RouteEntry): RouteEntry | null {
  return getRoutes().routes.find((x) => x.from === r.to && x.to === r.from) ?? null;
}

/** True when the connection data has changes counted from this arriving train (the train page then links to the flow). */
export function hasConnectionsFrom(train: string): boolean {
  try {
    pairsCache ??= readJson<Record<string, unknown>>("connection-pairs.json");
  } catch {
    return false;
  }
  return Boolean(pairsCache[train]);
}

/** The months the connection data covers, or null when it is missing. */
export function getConnectionsMeta(): { firstMonth: string; lastMonth: string } | null {
  try {
    const c = readJson<{ window: { firstMonth: string; lastMonth: string } }>("connections.json");
    return c.window;
  } catch {
    return null;
  }
}

/** Stations abroad that long-distance trains run to or from (data/stops.json): history is measured in Germany only. */
export function isForeignStation(name: string): boolean {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const s = require("../data/stops.json") as { foreign: string[] };
  return s.foreign.includes(name);
}

/** Trains that have a live lookup (data/live-trains.json from scripts/live_trains.py). */
export function hasLiveTrain(name: string): boolean {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const t = require("../data/live-trains.json") as Record<string, unknown>;
  return Object.prototype.hasOwnProperty.call(t, name);
}

/** True when both route endpoints exist in data/live-stations.json, so the route page shows a live board. */
export function hasLiveRoute(from: string, to: string): boolean {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const s = require("../data/live-stations.json") as Record<string, unknown>;
  return Object.prototype.hasOwnProperty.call(s, from) && Object.prototype.hasOwnProperty.call(s, to);
}

interface StopsRaw {
  stations: string[];
  foreign: string[];
  trains: unknown[];
}

let stopsRawCache: StopsRaw | undefined;
let foreignStopsCache: unknown | undefined;
let fullStationMapCache: Map<string, string> | undefined;

function getStopsRaw(): StopsRaw {
  return (stopsRawCache ??= readJson<StopsRaw>("stops.json"));
}

function getForeignStopsRaw(): unknown {
  if (foreignStopsCache !== undefined) return foreignStopsCache;
  try {
    foreignStopsCache = readJson<unknown>("foreign-stops.json");
  } catch {
    foreignStopsCache = { stations: {}, trains: {} };
  }
  return foreignStopsCache;
}

/** Resolve a route short station name (e.g. "Frankfurt Hbf") to its canonical stops.json name ("Frankfurt (Main) Hbf"). */
export function getFullStationName(name: string): string {
  if (!fullStationMapCache) {
    fullStationMapCache = new Map();
    const stations = getStopsRaw().stations;
    for (const s of stations) fullStationMapCache.set(s, s);
    for (const s of stations) {
      const sh = shortStation(s);
      if (!fullStationMapCache.has(sh)) fullStationMapCache.set(sh, s);
    }
  }
  return fullStationMapCache.get(name) ?? name;
}

export interface TrainSchedule {
  /** Planned departure minutes after midnight (0..1439). */
  dep: number;
  /** Planned arrival minutes after midnight (0..1439). */
  arr: number;
  /** Planned journey duration in minutes. */
  durMin: number;
}

/** Usual departure/arrival times and duration for a train matching its displayed origin and destination, or null. */
export function getTrainSchedule(name: string, origin: string, dest: string): TrainSchedule | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { tripStops, stationKey } = require("./tripStops.cjs") as {
    tripStops: (s: StopsRaw, f: unknown, train: string) => { name: string; dep: number | null; arr: number | null; off: number }[] | null;
    stationKey: (s: string) => string;
  };
  const stops = tripStops(getStopsRaw(), getForeignStopsRaw(), name);
  if (!stops || stops.length < 2) return null;
  const okKey = stationKey(origin);
  const dkKey = stationKey(dest);
  const a = stops.find((s) => stationKey(s.name) === okKey && s.dep !== null);
  if (!a || a.dep === null) return null;
  const b = stops.find((s) => stationKey(s.name) === dkKey && s.arr !== null && s.off > a.off);
  if (!b || b.arr === null) return null;
  const dwell = a.arr !== null && (a.dep - a.arr + 1440) % 1440 < 60 ? (a.dep - a.arr + 1440) % 1440 : 0;
  const offDur = b.off - (a.off + dwell);
  const clockDur = (((b.arr - a.dep) % 1440) + 1440) % 1440;
  // Per-stop mode times and median offsets can come from different variants: hide the schedule line when they disagree.
  if (clockDur <= 0 || clockDur >= 1440 || Math.abs(offDur - clockDur) > 2) return null;
  return { dep: a.dep, arr: b.arr, durMin: clockDur };
}

let trainStopIndexCache: Map<string, Set<string>> | undefined;

/** True when `data/stops.json` has a record for `train` calling at `on` (with dep) before `off` (with arr). */
export function hasTrainStopsPair(train: string, on: string, off: string): boolean {
  if (!trainStopIndexCache) {
    trainStopIndexCache = new Map();
    const raw = getStopsRaw() as { stations: string[]; trains: [string, string, [number, number | null, number | null, number, number, number | null, number | null, number | null, number][]][] };
    for (const tr of raw.trains) {
      const key = `${tr[0]} ${tr[1]}`;
      let set = trainStopIndexCache.get(key);
      if (!set) {
        set = new Set();
        trainStopIndexCache.set(key, set);
      }
      const st = tr[2];
      for (let i = 0; i < st.length; i++) {
        if (st[i][1] === null) continue;
        const aName = raw.stations[st[i][0]];
        for (let j = i + 1; j < st.length; j++) {
          if (st[j][2] === null || st[j][8] <= st[i][8]) continue;
          set.add(`${aName}\0${raw.stations[st[j][0]]}`);
        }
      }
    }
  }
  return trainStopIndexCache.get(train)?.has(`${on}\0${off}`) ?? false;
}

export interface TrainDirectoryRow {
  type: string;
  num: string;
  name: string;
  slug: string;
  origin: string;
  dest: string;
  avg: number;
  measured: number;
}

let allTrainsCache: TrainDirectoryRow[] | undefined;

/** Every regular long-distance train with a static /train/[slug] page, for /trains/ and station hub links. */
export function getAllLongDistanceTrains(): TrainDirectoryRow[] {
  if (allTrainsCache) return allTrainsCache;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fo = require("../data/foreign-origins.json") as Record<string, [string, string]>;
  const bySlug = new Map<string, TrainDirectoryRow>();
  for (const slug of getUnitSlugs("longDistance")) {
    const u = getUnit("longDistance", slug);
    const realOrig = fo[u.name]?.[0] ?? u.origin;
    bySlug.set(slug, {
      type: u.type,
      num: u.name.split(" ").slice(1).join(" "),
      name: u.name,
      slug,
      origin: shortStation(realOrig),
      dest: shortStation(u.dest),
      avg: u.minutes.avg,
      measured: u.measured,
    });
  }
  const cache = loadSearchTrains();
  for (const [slug, u] of cache.bySlug.entries()) {
    if (bySlug.has(slug)) continue;
    const name = unitName(u);
    const realOrig = fo[name]?.[0] ?? u.origin;
    bySlug.set(slug, {
      type: u.type,
      num: u.num,
      name,
      slug,
      origin: shortStation(realOrig),
      dest: shortStation(u.dest),
      avg: u.avg,
      measured: u.measured,
    });
  }
  allTrainsCache = [...bySlug.values()].sort(
    (a, b) => a.type.localeCompare(b.type) || Number(a.num) - Number(b.num) || a.num.localeCompare(b.num),
  );
  return allTrainsCache;
}

let trainsByStationCache: Map<string, TrainDirectoryRow[]> | undefined;

/** Top long-distance trains calling at `stationShortName` (from stops.json), sorted by measured runs desc. */
export function getTrainsForStation(stationShortName: string, limit = 16): TrainDirectoryRow[] {
  if (!trainsByStationCache) {
    trainsByStationCache = new Map();
    const byName = new Map(getAllLongDistanceTrains().map((t) => [t.name, t]));
    const raw = getStopsRaw() as { stations: string[]; trains: [string, string, [number, ...unknown[]][]][] };
    for (const tr of raw.trains) {
      const row = byName.get(`${tr[0]} ${tr[1]}`);
      if (!row) continue;
      const seen = new Set<string>();
      for (const s of tr[2]) {
        const sh = shortStation(raw.stations[s[0]]);
        if (seen.has(sh)) continue;
        seen.add(sh);
        let arr = trainsByStationCache.get(sh);
        if (!arr) {
          arr = [];
          trainsByStationCache.set(sh, arr);
        }
        arr.push(row);
      }
    }
    for (const arr of trainsByStationCache.values()) {
      arr.sort((a, b) => b.measured - a.measured || a.name.localeCompare(b.name, "de"));
    }
  }
  return (trainsByStationCache.get(stationShortName) ?? []).slice(0, limit);
}

/** ISO timestamp of the latest daily last7 refresh, or stats.generatedAt fallback (for sitemap freshness). */
export function getLast7AsOf(): string {
  try {
    const l7 = readJson<{ asOf?: string }>("last7.json");
    if (l7.asOf && /^\d{4}-\d{2}-\d{2}$/.test(l7.asOf)) return `${l7.asOf}T12:00:00Z`;
  } catch {}
  return getStats().generatedAt;
}
