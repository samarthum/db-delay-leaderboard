import index from "@/data/search/index.json";
import { buildIndex, type TaIndex, type TaRaw } from "./typeahead";
import { buildStops, type StopsIndex, type StopsRaw } from "./routeSearch";
import {
  UNSUPPORTED_TYPES,
  type UnsupportedKind,
  decode,
  exactMatches,
  numberSuggestions,
  parseQuery,
  prefixMatches,
  shardKey,
  similarTypes,
  type NumSuggestion,
  type Parsed,
  type RawUnit,
  type SearchUnit,
} from "./searchCore";

export const SEARCH_INDEX = index as {
  window: { firstMonth: string; lastMonth: string; monthCount: number };
  params: { searchMinRuns: number; searchFewRuns: number; searchMinWeekdayRuns: number; lateMinutes: number };
  counts: { train: number; line: number; regionalTrain: number };
  shards: Record<string, number>;
  types: Record<string, "longDistance" | "regional">;
};

const TYPES = Object.keys(SEARCH_INDEX.types);
const LONG_DISTANCE = TYPES.filter((t) => SEARCH_INDEX.types[t] === "longDistance");
const shardCache = new Map<string, Promise<SearchUnit[]>>();
const numsCache = new Map<string, Promise<Set<string>>>();

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return (await res.json()) as T;
}

function mapCached<T>(cache: Map<string, Promise<T>>, key: string, loader: () => Promise<T>): Promise<T> {
  let p = cache.get(key);
  if (!p) {
    p = loader();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

export const loadShard = (key: string): Promise<SearchUnit[]> =>
  key in SEARCH_INDEX.shards
    ? mapCached(shardCache, key, () => getJson<RawUnit[]>(`/search/s-${key}.json`).then((r) => r.map(decode)))
    : Promise.resolve([]);

const loadNums = (type: string) =>
  mapCached(numsCache, type, () =>
    getJson<{ nums: string }>(`/search/n-${type}.json`).then((d) => new Set(d.nums.split(","))),
  );

export interface SearchOutcome {
  parsed: Parsed;
  problem: null | "empty" | "need-number" | "no-match" | "unsupported";
  unsupported: UnsupportedKind | null;
  matches: SearchUnit[];
  typeNote: { typed: string; used: string[] } | null;
  sameNumber: SearchUnit[];
  prefix: SearchUnit[];
  typos: NumSuggestion[];
}

export async function runSearch(input: string): Promise<SearchOutcome> {
  const parsed = parseQuery(input);
  const out: SearchOutcome = {
    parsed,
    problem: null,
    unsupported: null,
    matches: [],
    typeNote: null,
    sameNumber: [],
    prefix: [],
    typos: [],
  };
  if (!parsed.raw) return { ...out, problem: "empty" };
  if (parsed.type && !(parsed.type in SEARCH_INDEX.types) && UNSUPPORTED_TYPES[parsed.type])
    return { ...out, problem: "unsupported", unsupported: UNSUPPORTED_TYPES[parsed.type] };
  if (parsed.num === null)
    return { ...out, problem: parsed.type && parsed.type in SEARCH_INDEX.types ? "need-number" : "no-match" };

  const units = await loadShard(shardKey(parsed.num));
  const typeKnown = parsed.type === null || parsed.type in SEARCH_INDEX.types;
  let query: Parsed = parsed;
  if (typeKnown) {
    out.matches = exactMatches(units, parsed);
  } else {
    const similar = similarTypes(parsed.type as string, TYPES);
    query = { ...parsed, type: null };
    out.typeNote = { typed: parsed.type as string, used: similar };
    const all = exactMatches(units, query);
    out.matches = similar.length ? all.filter((u) => similar.includes(u.type)) : all;
  }
  if (out.matches.length) return out;
  if (typeKnown && parsed.type !== null) out.sameNumber = exactMatches(units, query).slice(0, 6);
  out.prefix = prefixMatches(units, query);
  if (!out.sameNumber.length) {
    const types = typeKnown && parsed.type !== null ? [parsed.type] : TYPES;
    out.typos = numberSuggestions(
      parsed.num,
      typeKnown ? parsed.type : null,
      new Map(await Promise.all(types.map(async (t) => [t, await loadNums(t)] as const))),
      LONG_DISTANCE,
    );
  }
  return out;
}

export const pickByKey = (matches: SearchUnit[], key: string | null) =>
  key ? (matches.find((u) => u.key === key) ?? null) : null;

export async function loadLine(unit: SearchUnit): Promise<SearchUnit | null> {
  if (unit.kind !== 2 || !unit.line || !unit.lineHash) return null;
  const [type, num] = unit.line.split(" ");
  return (
    (await loadShard(shardKey(num))).find(
      (u) => u.kind === 1 && u.type === type && u.num === num && u.hash === unit.lineHash,
    ) ?? null
  );
}

function singleton<T>(loader: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | undefined;
  return () =>
    (p ??= loader().catch((e) => {
      p = undefined;
      throw e;
    }));
}
export const loadTypeahead = singleton<TaIndex>(() => getJson<TaRaw>("/search/ta.json").then(buildIndex));
export type RouteTable = Record<
  string,
  {
    l: number;
    a?: number;
    n: number;
    t: [string, string, number | null, number, (number | null)?, number?, number?][];
  }
>;
const fetchRouteTable = singleton(() => getJson<RouteTable>("/search/routes.json"));
export const loadRouteTable = (): Promise<RouteTable> => fetchRouteTable().catch(() => ({}));
export const loadStops = singleton<StopsIndex>(() =>
  getJson<StopsRaw>("/search/stops.json").then(buildStops),
);

// The stop archive also contains retired trains and numbers below the search threshold.
// Keep the full archive for historical lookups, but only offer rows that open a train.
export const loadRouteStops = singleton(async () => {
  const [idx, ta] = await Promise.all([loadStops(), loadTypeahead()]);
  const active = new Set(ta.trains.filter((t) => t.kind === 0).map((t) => t.name));
  return buildStops({
    ...idx.raw,
    trains: idx.raw.trains.filter(([type, num]) => active.has(type + " " + num)),
  });
});
