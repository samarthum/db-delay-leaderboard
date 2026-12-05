import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { getRoutes, getTrainSlugMap } from "./data";
import { routeSlug, shortStation } from "./routeSlug";
import { railDayOrder } from "./upcomingWindow";

const require = createRequire(import.meta.url);
const { stationKey, tripStops } = require("./tripStops.cjs") as {
  stationKey: (name: string) => string;
  tripStops: (
    stops: StopsFile,
    foreign: ForeignStopsFile,
    train: string,
    tr?: RawStopTrain,
  ) =>
    | {
        name: string;
        dep: number | null;
        arr: number | null;
        off: number;
        cc: string | null;
        de: number | null;
      }[]
    | null;
};

type RawDeStop = [
  number,
  number | null,
  number | null,
  number,
  number,
  number | null,
  number | null,
  number,
  number,
];
type RawStopTrain = [string, string, RawDeStop[], number?, number?];
type StopsFile = { stations: string[]; foreign: string[]; trains: RawStopTrain[] };
type ForeignStopsFile = {
  stations: Record<string, [string, string]>;
  trains: Record<string, { at: string; t: number; aid: string; s: [string, number | null, number | null][] }>;
};
type AbroadHistoryFile = {
  window?: { firstMonth: string; lastMonth: string };
  sources: Record<string, { name: string; url: string; licence: string; months: string[] }>;
  trains: Record<
    string,
    Record<
      string,
      [
        string,
        number,
        number,
        number | null,
        number | null,
        number,
        number | null,
        number | null,
        number | null,
      ]
    >
  >;
};

export interface CrossBorderTrainRow {
  type: string;
  num: string;
  name: string;
  slug: string | null;
  dep: number;
  arr: number;
  durMin: number;
  avg: number | null;
  late: number | null;
  measured: number;
  cancelled: number | null;
}
export interface CrossBorderRoute {
  slug: string;
  reverseSlug: string | null;
  from: string;
  to: string;
  fromFull: string;
  toFull: string;
  fromCc: string | null;
  toCc: string | null;
  avg: number | null;
  late: number | null;
  measured: number;
  sourceName: string | null;
  sourceSpan: { firstMonth: string; lastMonth: string } | null;
  trains: CrossBorderTrainRow[];
}

const MAJOR_DE = new Set([
  "Berlin Hbf",
  "Hamburg Hbf",
  "München Hbf",
  "Frankfurt Hbf",
  "Frankfurt Flughafen",
  "Köln Hbf",
  "Düsseldorf Hbf",
  "Stuttgart Hbf",
  "Mannheim Hbf",
  "Karlsruhe Hbf",
  "Freiburg Hbf",
  "Hannover Hbf",
  "Duisburg Hbf",
  "Aachen Hbf",
  "Dresden Hbf",
  "Leipzig Hbf",
  "Nürnberg Hbf",
  "Augsburg Hbf",
  "Ulm Hbf",
  "Dortmund Hbf",
  "Essen Hbf",
  "Mainz Hbf",
  "Osnabrück Hbf",
  "Münster Hbf",
]);
const MAJOR_FOREIGN = new Set([
  "Amsterdam Centraal",
  "Utrecht Centraal",
  "Bruxelles Midi",
  "Liège-Guillemins",
  "Basel SBB",
  "Zürich HB",
  "Bern",
  "Wien Hbf",
  "Salzburg Hbf",
  "Innsbruck Hbf",
  "Paris Est",
  "Strasbourg",
  "Praha hl.n.",
  "Warszawa Centralna",
  "København H",
]);

let cachedList: CrossBorderRoute[] | null = null;
let cachedBySlug: Map<string, CrossBorderRoute> | null = null;

function build(): CrossBorderRoute[] {
  if (cachedList) return cachedList;
  const read = <T>(f: string) =>
    JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", f), "utf8")) as T;
  const stops = read<StopsFile>("stops.json"),
    foreign = read<ForeignStopsFile>("foreign-stops.json"),
    abroad = read<AbroadHistoryFile>("abroad-history.json");
  const existingSlugs = new Set(getRoutes().routes.map((r) => r.slug)),
    trainSlugs = getTrainSlugMap();
  const pairs = new Map<
    string,
    {
      slug: string;
      from: string;
      to: string;
      fromFull: string;
      toFull: string;
      fromCc: string | null;
      toCc: string | null;
      trains: Map<string, CrossBorderTrainRow>;
      sourceName: string | null;
    }
  >();
  const dwell = (dep: number | null, arr: number | null) =>
    dep !== null && arr !== null && (dep - arr + 1440) % 1440 < 60 ? (dep - arr + 1440) % 1440 : 0;

  for (const tr of stops.trains) {
    const name = `${tr[0]} ${tr[1]}`;
    const merged = foreign.trains[name] ? tripStops(stops, foreign, name, tr) : null;
    if (!merged) continue;
    const abMap = new Map(Object.entries(abroad.trains[name] ?? {}).map(([k, v]) => [stationKey(k), v]));
    for (let i = 0; i < merged.length; i++) {
      const a = merged[i];
      if (a.dep === null) continue;
      for (let j = i + 1; j < merged.length; j++) {
        const b = merged[j];
        if (b.arr === null || (a.cc === null) === (b.cc === null)) continue;
        const from = a.cc === null ? shortStation(a.name) : a.name,
          to = b.cc === null ? shortStation(b.name) : b.name;
        if (
          (a.cc === null && (!MAJOR_DE.has(from) || !MAJOR_FOREIGN.has(to))) ||
          (b.cc === null && (!MAJOR_DE.has(to) || !MAJOR_FOREIGN.has(from)))
        )
          continue;
        const slug = routeSlug(from, to),
          durMin = b.off - (a.off + dwell(a.dep, a.arr));
        if (existingSlugs.has(slug) || durMin <= 15 || durMin > 1200) continue;

        let avg: number | null = null,
          late: number | null = null,
          measured = 0,
          cancelled: number | null = null,
          srcName: string | null = null;
        if (b.cc === null && b.de !== null) {
          const de = tr[2][b.de];
          if (de) {
            [, , , , measured, late, avg, cancelled] = de;
            srcName = "Deutsche Bahn";
          }
        } else if (b.cc !== null) {
          const hit = abMap.get(stationKey(b.name));
          if (hit && hit[4] !== null && hit[3] !== null) {
            measured = hit[2];
            late = hit[3];
            avg = hit[4];
            cancelled = hit[8];
            srcName = abroad.sources[hit[0]]?.name ?? null;
          }
        }
        let acc = pairs.get(slug);
        if (!acc)
          pairs.set(
            slug,
            (acc = {
              slug,
              from,
              to,
              fromFull: a.name,
              toFull: b.name,
              fromCc: a.cc,
              toCc: b.cc,
              trains: new Map(),
              sourceName: srcName,
            }),
          );
        else if (!acc.sourceName && srcName) acc.sourceName = srcName;
        if (!acc.trains.has(name))
          acc.trains.set(name, {
            type: tr[0],
            num: tr[1],
            name,
            slug: trainSlugs.get(name) ?? null,
            dep: a.dep,
            arr: b.arr,
            durMin,
            avg,
            late,
            measured,
            cancelled,
          });
      }
    }
  }

  const prelim: CrossBorderRoute[] = [];
  for (const acc of pairs.values()) {
    const trains = [...acc.trains.values()].sort(
      (x, y) => railDayOrder(x.dep) - railDayOrder(y.dep) || x.name.localeCompare(y.name, "de"),
    );
    if (trains.length < 3) continue;
    const withHist = trains.filter((t) => t.avg !== null && t.late !== null && t.measured > 0);
    const totalM = withHist.reduce((s, t) => s + t.measured, 0);
    const avg =
      totalM > 0
        ? Math.round((withHist.reduce((s, t) => s + (t.avg as number) * t.measured, 0) / totalM) * 10) / 10
        : null;
    const late =
      totalM > 0
        ? Math.round((withHist.reduce((s, t) => s + (t.late as number) * t.measured, 0) / totalM) * 10) / 10
        : null;
    prelim.push({
      slug: acc.slug,
      reverseSlug: null,
      from: acc.from,
      to: acc.to,
      fromFull: acc.fromFull,
      toFull: acc.toFull,
      fromCc: acc.fromCc,
      toCc: acc.toCc,
      avg,
      late,
      measured: totalM,
      sourceName: totalM > 0 ? acc.sourceName : null,
      sourceSpan: totalM > 0 && acc.toCc !== null ? (abroad.window ?? null) : null,
      trains,
    });
  }
  const slugSet = new Set(prelim.map((r) => r.slug));
  for (const r of prelim) {
    const rev = routeSlug(r.to, r.from);
    r.reverseSlug = slugSet.has(rev) ? rev : null;
  }
  prelim.sort(
    (a, b) =>
      b.trains.length - a.trains.length ||
      a.from.localeCompare(b.from, "de") ||
      a.to.localeCompare(b.to, "de"),
  );
  cachedList = prelim;
  cachedBySlug = new Map(prelim.map((r) => [r.slug, r]));
  return cachedList;
}

export const getCrossBorderRoutes = (): CrossBorderRoute[] => build();
export const getCrossBorderRoute = (slug: string): CrossBorderRoute | null => (
  build(),
  cachedBySlug!.get(slug) ?? null
);
export const getCrossBorderRoutesForStation = (s: string): CrossBorderRoute[] =>
  build().filter((r) => r.from === s || r.to === s);
