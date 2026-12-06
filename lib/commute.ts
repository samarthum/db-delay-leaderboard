// Town pairs for the commuter-allowance pages (data/commute-routes.json) and the facts each page shows.
// Pairs: busy commuter flows between German towns (picked from third-party commuter-flow data, not shipped).
// Distances: station to station by the shortest road on OpenStreetMap (the lower of OSRM's fastest route and
// Valhalla's shortest-style route), read 6 Dec 2026. See docs/notes/commuter-allowance.md.
import RAW from "../data/commute-routes.json";
import { getRoutes, getStations } from "./data";
import { routeSlug, shortStation } from "./routeSlug";
import { getStationSlugMap } from "./stations";

export interface CommuteRoute {
  slug: string;
  /** Town where people live and where they work. */
  home: string;
  work: string;
  /** Stations the distance was measured between (full names as in data/stations.json). */
  from: string;
  to: string;
  /** Shortest road distance in km, one decimal. */
  km: number;
}

const ROUTES = (RAW as { routes: CommuteRoute[] }).routes;

export const getCommuteRoutes = () => ROUTES;
export const getCommuteSlugs = () => ROUTES.map((r) => r.slug);
export const getCommuteRoute = (slug: string) => ROUTES.find((r) => r.slug === slug) ?? null;

/** Routes grouped by the town people work in, biggest groups first, then by name; each group by distance. */
export function commuteGroups(): { work: string; routes: CommuteRoute[] }[] {
  const m = new Map<string, CommuteRoute[]>();
  for (const r of ROUTES) m.set(r.work, [...(m.get(r.work) ?? []), r]);
  return [...m.entries()]
    .map(([work, routes]) => ({ work, routes: [...routes].sort((a, b) => a.km - b.km) }))
    .sort((a, b) => b.routes.length - a.routes.length || a.work.localeCompare(b.work, "de"));
}

/** Other routes into the same town or out of the same home town, nearest in distance first. */
export function relatedRoutes(r: CommuteRoute, n = 6): CommuteRoute[] {
  return ROUTES.filter((x) => x.slug !== r.slug && (x.work === r.work || x.home === r.home || x.home === r.work))
    .sort((a, b) => Number(b.work === r.work) - Number(a.work === r.work) || Math.abs(a.km - r.km) - Math.abs(b.km - r.km))
    .slice(0, n);
}

export interface StationFacts {
  name: string;
  /** Average arrival delay in minutes, all trains, and measured arrivals. */
  avg: number;
  n: number;
  /** Station page slug when the site has one. */
  page: string | null;
}

/** Station-wide average arrival delay, merged over every entry with the same short name, weighted by arrivals,
 * the same way the station pages do it (lib/stations.ts), so the two never disagree. */
export function stationFacts(name: string): StationFacts | null {
  const key = shortStation(name),
    all = getStations().stations.filter((x) => shortStation(x.name) === key);
  if (!all.length) return null;
  const n = all.reduce((a, x) => a + x.n, 0),
    avg = Math.round((all.reduce((a, x) => a + x.avg * x.n, 0) / n) * 10) / 10;
  const map = getStationSlugMap();
  return { name, avg, n, page: map.get(name) ?? map.get(key) ?? null };
}

/** Long-distance route pages between the two stations, either way (`toWork`: home to work). */
export function routePages(r: CommuteRoute): { slug: string; toWork: boolean }[] {
  const have = new Set(getRoutes().routes.map((x) => x.slug));
  return [
    { slug: routeSlug(r.from, r.to), toWork: true },
    { slug: routeSlug(r.to, r.from), toWork: false },
  ].filter((x) => have.has(x.slug));
}
