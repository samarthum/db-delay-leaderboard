// Deutschlandticket facts shown on /deutschlandticket/ (and its ICE/IC page) and on train pages.
// Sources (read 30 Dec 2026): Tarifbestimmungen Deutschlandticket V17 (deutschlandticket.de/legal/tariff, valid to
// 31 Dec 2027), bahn.de "Nahverkehrsfreigabe" and FAQ pages, bundesregierung.de (2027 price). Notes and the
// re-check routine: docs/notes/deutschlandticket.md. Every section carries its own end date and drops out of the
// site at the first build after that day, so a stale exception is never shown as current.
import { getAllLongDistanceTrains, getTrainSegments, isForeignStation } from "./data";
import type { Lang } from "./i18n";
import { shortStation } from "./routeSlug";

export const DT_CHECKED = "2026-12-30";

/** Monthly price; `next` applies from `nextFrom`. */
export const DT_PRICE = { now: 63, next: 66.8, nextFrom: "2027-01-01" } as const;

export interface DtSection {
  id: string;
  /** Official end points, as shown in headings. */
  from: string;
  to: string;
  /** Train types it covers, or exact trains when only some run under the agreement. */
  types?: readonly string[];
  trains?: readonly string[];
  /** Stations on the section, full names as in data/stops.json, in line order. */
  stations: readonly string[];
  /** A train must call at one of these too (stops a section from matching trains that only touch one end). */
  must?: readonly string[];
  /** Branch ends missing from data/stops.json that trains on the section start or end at (shown when the train page's
   * route ends there). */
  branchEnds?: readonly string[];
  /** Last day it is known to apply (inclusive, Berlin date). */
  until: string;
  /** True when `until` is an announced end. Otherwise it is only the end of the tariff terms that confirm it
   * ("confirmed until"), and the section may well carry on: re-check the next terms before that day. */
  ends?: true;
  /** True when DB names the trains without a date. Their numbers belong to the timetable, so `until` is its last day
   * and the page says "in the current timetable" instead of a date. */
  timetable?: true;
}

export const DT_SECTIONS: readonly DtSection[] = [
  {
    id: "rostock-stralsund",
    from: "Rostock Hbf",
    to: "Stralsund Hbf",
    types: ["IC", "ICE"],
    stations: ["Rostock Hbf", "Ribnitz-Damgarten West", "Velgast", "Stralsund Hbf"],
    until: "2027-12-31",
  },
  {
    id: "rostock-hamburg",
    from: "Rostock Hbf",
    to: "Hamburg Hbf",
    trains: ["ICE 1030", "ICE 1031"],
    stations: ["Rostock Hbf", "Bützow", "Bad Kleinen", "Schwerin Hbf", "Hamburg Hbf"],
    until: "2027-12-11",
    timetable: true,
  },
  {
    id: "bremen-norddeich",
    from: "Bremen Hbf",
    to: "Norddeich Mole",
    types: ["IC"],
    stations: [
      "Bremen Hbf",
      "Delmenhorst",
      "Hude",
      "Oldenburg (Oldb) Hbf",
      "Bad Zwischenahn",
      "Westerstede-Ocholt",
      "Augustfehn",
      "Leer (Ostfriesl)",
      "Emden Hbf",
      "Norden",
      "Norddeich",
      "Norddeich Mole",
    ],
    branchEnds: ["Emden Außenhafen"],
    until: "2027-12-31",
  },
  {
    id: "stuttgart-konstanz",
    from: "Stuttgart Hbf",
    to: "Konstanz",
    types: ["IC"],
    stations: [
      "Stuttgart Hbf",
      "Böblingen",
      "Herrenberg",
      "Gäufelden",
      "Bondorf (b Herrenberg)",
      "Horb",
      "Sulz (Neckar)",
      "Oberndorf (Neckar)",
      "Rottweil",
      "Spaichingen",
      "Tuttlingen",
      "Engen",
      "Singen (Hohentwiel)",
      "Radolfzell",
      "Konstanz",
    ],
    until: "2027-12-31",
  },
  {
    id: "dresden-chemnitz",
    from: "Dresden Hbf",
    to: "Chemnitz Hbf",
    types: ["IC"],
    stations: ["Dresden Hbf", "Freiberg (Sachs)", "Chemnitz Hbf"],
    until: "2027-12-31",
  },
];

/** Exceptions that no longer apply, for readers of older articles. `until` is null when only the absence from the
 * current tariff is known. */
export const DT_ENDED: readonly { from: string; to: string; until: string | null; why: "ended" | "dropped" | "noTrains" }[] = [
  { from: "Berlin", to: "Elsterwerda", until: "2025-12-13", why: "ended" },
  { from: "Berlin", to: "Prenzlau", until: "2025-12-13", why: "ended" },
  { from: "Potsdam", to: "Cottbus", until: "2025-12-13", why: "ended" },
  { from: "Westerland (Sylt)", to: "Niebüll", until: null, why: "dropped" },
  { from: "Freilassing", to: "Berchtesgaden", until: null, why: "dropped" },
  { from: "Erfurt", to: "Gera", until: null, why: "noTrains" },
  { from: "Dortmund", to: "Dillenburg", until: null, why: "noTrains" },
];

/** Foreign stations on the regional cross-border lines in the tariff (section 3.2), by country code. */
export const DT_ABROAD: readonly { cc: "AT" | "CH" | "NL" | "FR" | "PL" | "CZ" | "DK"; stations: readonly string[] }[] = [
  { cc: "AT", stations: ["Salzburg Hbf", "Kufstein", "Reutte (Tirol)", "Ehrwald"] },
  { cc: "CH", stations: ["Basel Bad Bf", "Basel SBB", "Schaffhausen"] },
  { cc: "NL", stations: ["Venlo", "Enschede", "Arnhem", "Hengelo", "Oldenzaal"] },
  { cc: "FR", stations: ["Wissembourg", "Lauterbourg"] },
  { cc: "PL", stations: ["Świnoujście Centrum", "Zgorzelec", "Krzewina Zgorzelecka"] },
  { cc: "CZ", stations: ["Varnsdorf", "Hrádek nad Nisou", "Vejprty"] },
  { cc: "DK", stations: ["Tønder"] },
];

/** Today's date in Berlin (build time). DT_TODAY=YYYY-MM-DD overrides it for tests. */
export function dtToday(): string {
  const env = process.env.DT_TODAY;
  if (env && /^\d{4}-\d{2}-\d{2}$/.test(env)) return env;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
}

export const activeSections = (today = dtToday()) => DT_SECTIONS.filter((s) => s.until >= today);
export const expiredSections = (today = dtToday()) => DT_SECTIONS.filter((s) => s.until < today);
export const dtPriceNow = (today = dtToday()) => (today >= DT_PRICE.nextFrom ? DT_PRICE.next : DT_PRICE.now);
export const dtNextPrice = (today = dtToday()) => (today >= DT_PRICE.nextFrom ? null : DT_PRICE.next);

export function fmtEuro(n: number, lang: Lang): string {
  const s = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return lang === "de" ? `${s.replace(".", ",")} €` : `€${s}`;
}

const typeOf = (train: string) => train.split(" ")[0];

/** Fewer calls than this at a section's stations in the year is a diversion or a one-off, not a pattern to show. */
const MIN_RUNS = 5;

export interface DtStretch {
  /** First and last section station the train calls at, in the order it runs (full names). */
  from: string;
  to: string;
  /** True when the stretch can't be placed on the route the train page shows (another run under the number, or
   * data too mixed to tell). Train pages then show no line; the ICE/IC page still lists the train. */
  otherRuns: boolean;
}

/** Where a train runs on a section. A train's stops in data/stops.json are one list that merges every run under its
 * number (its order is only roughly the timetable's, and missing times do not reliably mark where a run ends), so
 * the stretch is the two outermost section stations, in line order, that the train calls at often enough. It reads
 * in the direction the train runs. With `route`, `otherRuns` says whether the stretch reaches past the route the
 * train page shows (a reused number whose other runs cover the section). */
export function sectionStretch(
  sec: DtSection,
  train: string,
  route?: { origin: string; dest: string },
): DtStretch | null {
  if (sec.trains ? !sec.trains.includes(train) : !sec.types?.includes(typeOf(train))) return null;
  const stations: string[] = [],
    runs: number[] = [];
  for (const seg of getTrainSegments(train)) stations.push(...seg.stations), runs.push(...seg.runs);
  // A station can appear twice; any call there with enough runs counts.
  const at = (st: string) => stations.findIndex((x, i) => x === st && runs[i] >= MIN_RUNS),
    on = sec.stations.filter((st) => at(st) >= 0); // in line order
  if (on.length < 2) return null;
  if (sec.must && !sec.must.some((st) => at(st) >= 0)) return null;
  const a = on[0],
    b = on[on.length - 1],
    secIdx = (st: string) => sec.stations.indexOf(st);
  // Direction: the page's route when both its ends are on the section, else the order of the calls in the data.
  let forward = at(a) <= at(b);
  if (route && secIdx(route.origin) >= 0 && secIdx(route.dest) >= 0) forward = secIdx(route.origin) <= secIdx(route.dest);
  let [from, to] = forward ? [a, b] : [b, a];
  if (!route) return { from, to, otherRuns: false };
  // A route that starts or ends at a branch end runs the section to there (Emden Hbf on to Emden Außenhafen).
  if (sec.branchEnds?.includes(route.origin)) from = route.origin;
  if (sec.branchEnds?.includes(route.dest)) to = route.dest;
  // A route end missing from the list (or abroad) is taken as the list's own start or end.
  const last = stations.length - 1,
    pos = (st: string, fallback: number) => {
      const i = at(st) >= 0 ? at(st) : stations.indexOf(st);
      return i >= 0 ? i : fallback;
    },
    o = pos(route.origin, 0),
    d = pos(route.dest, last),
    idx = on.map(at),
    // The list interleaves runs by time, so position alone can put another run's stops inside the route. Runs at the
    // section must also be of the same order as runs at the route's own ends.
    endRuns = [route.origin, route.dest].map(at).filter((i) => i >= 0).map((i) => runs[i]),
    secRuns = Math.max(...idx.map((i) => runs[i])),
    // A route end on the section that the train is not seen calling at leaves the stretch unclear.
    endOnSecUnseen = [route.origin, route.dest].some((st) => secIdx(st) >= 0 && at(st) < 0),
    // Neither route end in the list: nothing ties the section calls to this route (IC 2845, Hannover–Köln).
    endsKnown = [route.origin, route.dest].some((st) => stations.includes(st) || isForeignStation(st) || sec.branchEnds?.includes(st)),
    // A stretch end that is the list's first or last stop, but neither a route end nor a section end, means the data
    // lost the rest of the run, so "only between" would be wrong (IC 2863 ending at Norden).
    terminal = [sec.stations[0], sec.stations[sec.stations.length - 1]],
    // A route end abroad or at a branch end is missing from the list by design, so a list edge there is fine.
    edgeOk = [route.origin, route.dest].some(
      (st) => isForeignStation(st) || DT_ABROAD.some((c) => c.stations.includes(st)) || sec.branchEnds?.includes(st),
    ),
    cutShort =
      !edgeOk &&
      [Math.min(...idx), Math.max(...idx)].some(
        (i) => (i === 0 || i === last) && ![route.origin, route.dest, ...terminal].includes(stations[i]),
      ),
    inside =
      endsKnown &&
      !cutShort &&
      !endOnSecUnseen &&
      idx.every((i) => Math.min(o, d) <= i && i <= Math.max(o, d)) &&
      (endRuns.length === 0 || secRuns * 2 >= Math.max(...endRuns));
  return { from, to, otherRuns: !inside };
}

export interface DtTrainRow {
  name: string;
  slug: string;
  origin: string;
  dest: string;
}
/** Trains with their own page that run on a section, by type and number. */
export function trainsOnSection(sec: DtSection): DtTrainRow[] {
  return getAllLongDistanceTrains()
    .filter((t) => sectionStretch(sec, t.name))
    .map((t) => ({ name: t.name, slug: t.slug, origin: t.origin, dest: t.dest }));
}

/** Sections valid today on a train, with the stretch it runs (short station names). */
export function dtForTrain(train: string, route?: { origin: string; dest: string }, today = dtToday()) {
  return activeSections(today).flatMap((sec) => {
    const st = sectionStretch(sec, train, route);
    if (!st) return [];
    return [{ sec, from: shortStation(st.from), to: shortStation(st.to), otherRuns: st.otherRuns }];
  });
}

/** "until 12 Dec 2026" for an announced end, "in the current timetable" for trains DB names without a date,
 * "confirmed until 31 Dec 2027" otherwise. */
export const untilKey = (sec: DtSection): "dt.until" | "dt.untilTimetable" | "dt.untilConf" =>
  sec.ends ? "dt.until" : sec.timetable ? "dt.untilTimetable" : "dt.untilConf";

export const sectionLabel = (sec: DtSection) => `${shortStation(sec.from)} – ${shortStation(sec.to)}`;
