import fs from "node:fs";
import { servicePlans as hydrate } from "./servicePlans.cjs";
import path from "node:path";
import type {
  Category,
  CompensationFile,
  Monthly,
  RouteEntry,
  RoutesFile,
  Stats,
  StationsFile,
  TypeStats,
  TypesFile,
  UnitDetail,
} from "./types";
import { shortStation } from "./routeSlug";
import { decode, shardKey, trainPageSlug, unitName, type RawUnit, type SearchUnit } from "./searchCore";
import { daysSince, type PageWeek, type TrainWeek, type WeekIndex } from "./last7";

const DATA_DIR = path.join(process.cwd(), "data");
const CATEGORY_DIR: Record<Category, string> = { longDistance: "trains", regional: "lines" };
const readJson = <T>(...parts: string[]) =>
  JSON.parse(fs.readFileSync(path.join(DATA_DIR, ...parts), "utf8")) as T;
const memo = <T>(fn: () => T) => {
  let v: T | undefined;
  return () => (v === undefined ? (v = fn()) : v);
};

export const getStats = memo(() => readJson<Stats>("stats.json"));
export const getMonthly = memo(() => readJson<Monthly>("monthly.json"));
export const getStations = memo(() => readJson<StationsFile>("stations.json"));
export const getCompensation = memo(() => readJson<CompensationFile>("compensation.json"));
export const getArrivals = memo(() => {
  const file = readJson<{
    window: { firstMonth: string; lastMonth: string };
    routes: Record<string, import("./arriveBy").Pattern[]>;
    matched: Record<string, import("./earlier").Pair[]>;
  }>("arrivals.json");
  const w = getStats().window;
  if (file.window.firstMonth !== w.firstMonth || file.window.lastMonth !== w.lastMonth)
    throw new Error("Arrive by and route windows differ");
  return file;
});
export const getRoutes = memo(() => readJson<RoutesFile>("routes.json"));
/** Per-train-type figures (data/types.json), or null until the monthly job has written the file. Only a file whose
 *  window equals the site's window counts, so a page never mixes two windows. */
const loadTypes = memo((): TypesFile | false => {
  if (!fs.existsSync(path.join(DATA_DIR, "types.json"))) return false;
  const doc = readJson<TypesFile>("types.json"),
    w = getStats().window;
  return doc.window.firstMonth === w.firstMonth && doc.window.lastMonth === w.lastMonth ? doc : false;
});
export const getTypes = (): TypesFile | null => loadTypes() || null;
export interface FlixHubFigures {
  /** From types.json: FlixTrain's own figures and DB's ICE+IC pool (exactly ICE and IC). */
  full: { flx: TypeStats; db: TypeStats } | null;
  /** Until then, from compensation.json: the 60+ shares of FLX and ICE (and FLX's measured trips). */
  lite: { flxP60: number; iceP60: number; measured: number } | null;
}
/** What the FlixTrain hub can show, decided once for the page, its meta description and the llms files, so all three
 *  describe the same view. Only files whose window is the site's window count (the page prints that window): a
 *  compensation.json committed apart from stats.json gives no figure at all. */
export const getFlixHub = memo((): FlixHubFigures => {
  const t = getTypes(),
    flx = t?.types.FLX,
    db = t?.groups["ICE+IC"],
    isIceIc = db !== undefined && [...db.types].sort().join() === "IC,ICE";
  if (flx && db && isIceIc && flx.avgDelayMin !== null && flx.latePct !== null && db.avgDelayMin !== null)
    return { full: { flx, db }, lite: null };
  const c = getCompensation(),
    w = getStats().window,
    cf = c.types.FLX,
    ci = c.types.ICE;
  const sameWindow = c.window.firstMonth === w.firstMonth && c.window.lastMonth === w.lastMonth;
  return {
    full: null,
    lite:
      sameWindow && cf?.p60 != null && ci?.p60 != null
        ? { flxP60: cf.p60, iceP60: ci.p60, measured: cf.measured }
        : null,
  };
});
export const getSearchParams = memo(
  () =>
    readJson<{
      params: {
        searchMinRuns: number;
        searchFewRuns: number;
        searchMinWeekdayRuns: number;
        lateMinutes: number;
      };
    }>("search", "index.json").params,
);

const unitCache = new Map<string, UnitDetail>();
export function getUnit(category: Category, slug: string): UnitDetail {
  const key = `${category}/${slug}`;
  return (
    unitCache.get(key) ??
    (unitCache.set(key, readJson<UnitDetail>(CATEGORY_DIR[category], `${slug}.json`)), unitCache.get(key)!)
  );
}
export function getUnitSlugs(category: Category): string[] {
  const r = getStats().rankings[category];
  return [...new Set([...r.minutes, ...r.percent].map((t) => t.slug))].sort();
}
const fullSlugs = memo(() => ({
  longDistance: new Set(getUnitSlugs("longDistance")),
  regional: new Set(getUnitSlugs("regional")),
}));
export const hasFullUnit = (category: Category, slug: string) => fullSlugs()[category].has(slug);

export interface ScheduledTrain {
  type: string;
  num: string;
  origin: string;
  dest: string;
  scheduleOnly: true;
}

const loadSearchShards = memo(() => {
  const full = new Set(getUnitSlugs("longDistance")),
    bySlug = new Map<string, SearchUnit | ScheduledTrain>(),
    slugByName = new Map<string, string>(),
    lateBySlug = new Map<string, number>();
  const dir = path.join(DATA_DIR, "search");
  for (const name of fs.readdirSync(dir).sort()) {
    if (!/^s-.+\.json$/.test(name)) continue;
    for (const r of JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as RawUnit[]) {
      if (typeof r[12] === "string") lateBySlug.set(r[12], r[6]);
      if (r[2] !== 0) continue;
      const u = decode(r),
        slug = trainPageSlug(u)!;
      slugByName.set(unitName(u), slug);
      if (!full.has(slug) && !bySlug.has(slug)) bySlug.set(slug, u);
    }
  }
  for (const [name, row] of Object.entries(servicePlans().trains)) {
    if (slugByName.has(name)) continue;
    const [type, num] = name.split(" "), slug = name.toLowerCase().replace(" ", "-");
    if (full.has(slug) || bySlug.has(slug)) continue;
    slugByName.set(name, slug);
    bySlug.set(slug, { type, num, origin: row[1], dest: row[4], scheduleOnly: true });
  }
  return { bySlug, slugByName, lateBySlug, allSlugs: [...new Set([...full, ...bySlug.keys()])].sort() };
});

export const getAllTrainSlugs = () => loadSearchShards().allSlugs;
export const getSearchTrain = (slug: string) => loadSearchShards().bySlug.get(slug) ?? null;
export const getTrainSlugMap = () => loadSearchShards().slugByName;
export const getLatePct = (slug: string) => loadSearchShards().lateBySlug.get(slug) ?? null;

const routesByTrain = memo(() => {
  const map = new Map<string, RouteEntry[]>();
  for (const r of getRoutes().routes)
    for (const x of r.list) {
      const k = `${x[0]} ${x[1]}`;
      (map.get(k) ?? (map.set(k, []), map.get(k)!)).push(r);
    }
  for (const arr of map.values()) arr.sort((a, b) => b.trips - a.trips);
  return map;
});
export const getRoutesForTrain = (name: string, limit = 5) =>
  (routesByTrain().get(name) ?? []).slice(0, limit);
export const getTrainCompensation = (name: string): [number, number, number] | null =>
  getCompensation().trains?.[name] ?? null;
export const getRouteCompensation = (slug: string): [number, number | null, number | null] | null =>
  getCompensation().routes[slug] ?? null;
export function getRoute(slug: string): RouteEntry {
  const r = getRoutes().routes.find((x) => x.slug === slug);
  if (!r) throw new Error(`no route "${slug}" in data/routes.json`);
  return r;
}
export const getReverseRoute = (r: RouteEntry) =>
  getRoutes().routes.find((x) => x.from === r.to && x.to === r.from) ?? null;

const pairsCache = memo(() => {
  try {
    return readJson<import("./changeTrains").PairFile>("connection-pairs.json");
  } catch {
    return null;
  }
});
export const connectionStations = (train: string) => Object.keys(pairsCache()?.[train]?.s ?? {});
export const getConnections = memo(() => readJson<import("./connections").ConnFile>("connections.json"));
export function getConnectionsMeta(): { firstMonth: string; lastMonth: string } | null {
  try {
    return getConnections().window;
  } catch {
    return null;
  }
}

interface StopsRaw {
  stations: string[];
  foreign: string[];
  trains: [
    string,
    string,
    [
      number,
      number | null,
      number | null,
      number,
      number,
      number | null,
      number | null,
      number | null,
      number,
    ][],
  ][];
}
const historicalStops = memo(() => readJson<StopsRaw>("stops.json"));
const getStopsRaw = memo(() => servicePlans().stops(historicalStops()));
const getForeignStopsRaw = memo(() => {
  try {
    return readJson<unknown>("foreign-stops.json");
  } catch {
    return { stations: {}, trains: {} };
  }
});
type TrainVariant = [string, string, string, string, string, string, number, number];
type LiveRows = Record<string, [...TrainVariant, TrainVariant[]?]>;
const servicePlans = memo(() => {
  const doc = readJson<{ trains: Record<string, { date: string }> }>("service-plans.json");
  const plans = hydrate(doc, readJson("live-stations.json"));
  return { ...plans, dates: doc.trains };
});
export function recentPlan(name: string) {
  const plans = servicePlans(), row = plans.trains[name];
  if (!row) return null;
  return { date: plans.dates[name].date, from: row[1], to: row[4], dep: row[2], arr: row[5], overnight: row[5] < row[2] };
}
const liveTrains = memo(() => ({ ...readJson<LiveRows>("live-trains.json"), ...servicePlans().trains }));
// A compact layout hint for today's run and overnight trains. Only the API
// determines live availability, including any international extensions.
export function trainWindows(name: string) {
  const row = liveTrains()[name];
  if (!row) return [];
  return [row, ...(row[8] ?? [])].map(v => {
    const [hour, minute] = v[2].split(":").map(Number);
    const start = hour * 60 + minute;
    return [start - 180, start + v[7] + 90, v[6]];
  });
}
const liveStations = memo(() => readJson<Record<string, unknown>>("live-stations.json"));

export const isForeignStation = (name: string) => getStopsRaw().foreign.includes(name);
export const hasLiveTrain = (name: string) => Object.hasOwn(liveTrains(), name);
export const hasLiveRoute = (from: string, to: string) =>
  Object.hasOwn(liveStations(), from) && Object.hasOwn(liveStations(), to);

const fullStationMap = memo(() => {
  const map = new Map<string, string>();
  for (const s of getStopsRaw().stations) map.set(s, s);
  for (const s of getStopsRaw().stations) {
    const sh = shortStation(s);
    if (!map.has(sh)) map.set(sh, s);
  }
  return map;
});
export const getFullStationName = (name: string) => fullStationMap().get(name) ?? name;

export interface TrainSchedule {
  dep: number;
  arr: number;
  durMin: number;
}
export function getTrainSchedule(name: string, origin: string, dest: string): TrainSchedule | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { tripStops, stationKey } = require("./tripStops.cjs") as {
    tripStops: (
      s: StopsRaw,
      f: unknown,
      train: string,
    ) => { name: string; dep: number | null; arr: number | null; off: number }[] | null;
    stationKey: (s: string) => string;
  };
  const stops = tripStops(getStopsRaw(), getForeignStopsRaw(), name);
  if (!stops || stops.length < 2) return null;
  const a = stops.find((s) => stationKey(s.name) === stationKey(origin) && s.dep !== null);
  const b = a
    ? stops.find((s) => stationKey(s.name) === stationKey(dest) && s.arr !== null && s.off > a.off)
    : null;
  if (!a || a.dep === null || !b || b.arr === null) return null;
  const dwell = a.arr !== null && (a.dep - a.arr + 1440) % 1440 < 60 ? (a.dep - a.arr + 1440) % 1440 : 0;
  const clockDur = (((b.arr - a.dep) % 1440) + 1440) % 1440;
  return clockDur > 0 && clockDur < 1440 && Math.abs(b.off - (a.off + dwell) - clockDur) <= 2
    ? { dep: a.dep, arr: b.arr, durMin: clockDur }
    : null;
}

const trainStopIndex = memo(() => {
  const map = new Map<string, Set<string>>(),
    raw = getStopsRaw();
  for (const tr of raw.trains) {
    const set = new Set<string>(),
      st = tr[2];
    map.set(`${tr[0]} ${tr[1]}`, set);
    for (let i = 0; i < st.length; i++)
      if (st[i][1] !== null)
        for (let j = i + 1; j < st.length; j++)
          if (st[j][2] !== null && st[j][8] > st[i][8])
            set.add(`${raw.stations[st[i][0]]}\0${raw.stations[st[j][0]]}`);
  }
  return map;
});
export const hasTrainStopsPair = (train: string, on: string, off: string) =>
  trainStopIndex().get(train)?.has(`${on}\0${off}`) ?? false;

/** One run pattern of a train number: its German stops in order and how often it called at each. stops.json keeps
 * every pattern a number ran in the year one after another (an IC number can run Dresden – Magdeburg on most days
 * and Tuttlingen – Stuttgart on a few); a pattern starts at a stop with no arrival and ends at one with no departure. */
export interface TrainSegment {
  stations: string[];
  runs: number[];
}
const trainSegments = memo(() => {
  const map = new Map<string, TrainSegment[]>(),
    raw = historicalStops();
  for (const tr of raw.trains) {
    const segs: TrainSegment[] = [];
    let cur: TrainSegment | null = null;
    for (const st of tr[2]) {
      if (!cur || st[2] === null) segs.push((cur = { stations: [], runs: [] }));
      cur.stations.push(raw.stations[st[0]]);
      cur.runs.push(st[3] ?? 0);
      if (st[1] === null) cur = null;
    }
    map.set(`${tr[0]} ${tr[1]}`, segs);
  }
  return map;
});
export const getTrainSegments = (train: string): readonly TrainSegment[] => trainSegments().get(train) ?? [];

export interface TrainDirectoryRow {
  type: string;
  num: string;
  name: string;
  slug: string;
  origin: string;
  dest: string;
  avg: number | null;
  measured: number;
}
export const getAllLongDistanceTrains = memo(() => {
  const fo = readJson<Record<string, [string, string]>>("foreign-origins.json"),
    bySlug = new Map<string, TrainDirectoryRow>();
  for (const slug of getUnitSlugs("longDistance")) {
    const u = getUnit("longDistance", slug);
    bySlug.set(slug, {
      type: u.type,
      num: u.name.split(" ").slice(1).join(" "),
      name: u.name,
      slug,
      origin: shortStation(fo[u.name]?.[0] ?? u.origin),
      dest: shortStation(u.dest),
      avg: u.minutes.avg,
      measured: u.measured,
    });
  }
  for (const [slug, u] of loadSearchShards().bySlug)
    if (!bySlug.has(slug)) {
      const name = unitName(u);
      bySlug.set(slug, {
        type: u.type,
        num: u.num,
        name,
        slug,
        origin: shortStation(fo[name]?.[0] ?? u.origin),
        dest: shortStation(u.dest),
        avg: "scheduleOnly" in u ? null : u.avg,
        measured: "scheduleOnly" in u ? 0 : u.measured,
      });
    }
  for (const row of bySlug.values()) {
    const plan = recentPlan(row.name);
    if (plan) { row.origin = plan.from; row.dest = plan.to; }
  }
  return [...bySlug.values()].sort(
    (a, b) => a.type.localeCompare(b.type) || Number(a.num) - Number(b.num) || a.num.localeCompare(b.num),
  );
});

/** Every FlixTrain (type FLX) train in the directory, by number: the list on the FlixTrain hub. */
export const getFlixTrains = memo(() => getAllLongDistanceTrains().filter((t): t is TrainDirectoryRow & { avg: number } => t.type === "FLX" && t.avg !== null));

const trainsByStation = memo(() => {
  const map = new Map<string, TrainDirectoryRow[]>(),
    byName = new Map(getAllLongDistanceTrains().map((t) => [t.name, t])),
    raw = getStopsRaw();
  for (const tr of raw.trains) {
    const row = byName.get(`${tr[0]} ${tr[1]}`);
    if (!row) continue;
    for (const sh of new Set(tr[2].map((s) => shortStation(raw.stations[s[0]]))))
      (map.get(sh) ?? (map.set(sh, []), map.get(sh)!)).push(row);
  }
  for (const arr of map.values())
    arr.sort((a, b) => b.measured - a.measured || a.name.localeCompare(b.name, "de"));
  return map;
});
export const getTrainsForStation = (stationShortName: string, limit = 16) =>
  (trainsByStation().get(stationShortName) ?? []).slice(0, limit);
export function getLast7AsOf(): string {
  try {
    const l7 = readJson<{ asOf?: string }>("last7.json");
    if (l7.asOf && /^\d{4}-\d{2}-\d{2}$/.test(l7.asOf)) return `${l7.asOf}T12:00:00Z`;
  } catch {}
  return getStats().generatedAt;
}

// Read the same merged endpoints as the browser. Only this train's seven
// cells go into the page, never the network index or intermediate calls.
const weekFile = <T>(name: string): T => JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "public", "last7", name + ".json"), "utf8"),
);
const weekIndex = memo(() => weekFile<WeekIndex>("index"));
const weekShards = new Map<string, Record<string, TrainWeek>>();
export function getPageWeek(train: string): PageWeek | undefined {
  const { asOf, days, shards, revision } = weekIndex();
  if (!asOf || days.length !== 7) return;
  const key = shardKey(train.split(" ")[1] ?? "");
  if (shards.includes(key) && !weekShards.has(key))
    weekShards.set(key, weekFile<Record<string, TrainWeek>>(key));
  return { index: { asOf, days, revision }, week: weekShards.get(key)?.[train], age: daysSince(asOf) };
}

// copy-search merges the foreign timetable and history before the static export.
// Remap only the stations of this number, keeping the same indices for every consumer.
const trainTimetables = memo(() => {
  const raw: import("./routeSearch").StopsRaw = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "public", "search", "stops.json"), "utf8"),
  );
  return { raw, byName: new Map(raw.trains.map((r) => [r[0] + " " + r[1], r])) };
});

export function getPageStops(name: string): import("./routeSearch").StopsRaw {
  const { raw, byName } = trainTimetables();
  const tr = byName.get(name);
  const stations: string[] = [];
  const abroad: Record<string, string> = {};
  const stops = tr?.[2].map(([id, ...rest], i): import("./routeSearch").RawStop => {
    stations.push(raw.stations[id]);
    if (raw.abroad?.[id]) abroad[i] = raw.abroad[id];
    return [i, ...rest];
  });
  return {
    window: raw.window, params: raw.params, sources: raw.sources, stations, abroad, foreign: [],
    trains: tr && stops ? [[tr[0], tr[1], stops]] : [],
  };
}
