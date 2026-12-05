// Deutschlandticket facts shown on /deutschlandticket/ (and its ICE/IC page) and on train pages.
// Sources (read 5 Dec 2026): Tarifbestimmungen Deutschlandticket V16 (deutschlandtarifverbund.de, valid to
// 31 Dec 2026), bahn.de "Nahverkehrsfreigabe" and FAQ pages, bundesregierung.de (2027 price). Notes and the
// re-check routine: docs/notes/deutschlandticket.md. Every section carries its own end date and drops out of the
// site at the first build after that day, so a stale exception is never shown as current.
import { getAllLongDistanceTrains, getTrainSegments, isForeignStation } from "./data";
import type { Lang } from "./i18n";
import { shortStation } from "./routeSlug";

export const DT_CHECKED = "2026-12-05";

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
  /** Last day it is known to apply (inclusive, Berlin date). */
  until: string;
  /** True when `until` is an announced end. Otherwise it is only the end of the tariff terms that confirm it
   * ("confirmed until"), and the section may well carry on: re-check the next terms before that day. */
  ends?: true;
}

export const DT_SECTIONS: readonly DtSection[] = [
  {
    id: "rostock-stralsund",
    from: "Rostock Hbf",
    to: "Stralsund Hbf",
    types: ["IC", "ICE"],
    stations: ["Rostock Hbf", "Ribnitz-Damgarten West", "Velgast", "Stralsund Hbf"],
    until: "2026-12-31",
  },
  {
    id: "rostock-hamburg",
    from: "Rostock Hbf",
    to: "Hamburg Hbf",
    trains: ["ICE 1520", "ICE 1521"],
    stations: ["Rostock Hbf", "Schwerin Hbf", "Hamburg Hbf"],
    until: "2026-12-12",
    ends: true,
  },
  {
    id: "bremen-norddeich",
    from: "Bremen Hbf",
    to: "Norddeich Mole",
    types: ["IC"],
    stations: [
      "Bremen Hbf",
      "Oldenburg (Oldb) Hbf",
      "Augustfehn",
      "Leer (Ostfriesl)",
      "Emden Hbf",
      "Norddeich",
      "Norddeich Mole",
    ],
    until: "2026-12-31",
  },
  {
    id: "stuttgart-konstanz",
    from: "Stuttgart Hbf",
    to: "Konstanz",
    types: ["IC"],
    stations: ["Stuttgart Hbf", "Böblingen", "Horb", "Rottweil", "Tuttlingen", "Singen (Hohentwiel)", "Konstanz"],
    until: "2026-12-31",
  },
  {
    id: "erfurt-gera",
    from: "Erfurt Hbf",
    to: "Gera Hbf",
    types: ["IC"],
    stations: ["Erfurt Hbf", "Weimar", "Jena West", "Gera Hbf"],
    must: ["Jena West", "Gera Hbf"],
    until: "2026-12-31",
  },
  {
    id: "dresden-chemnitz",
    from: "Dresden Hbf",
    to: "Chemnitz Hbf",
    types: ["IC"],
    stations: ["Dresden Hbf", "Freiberg (Sachs)", "Chemnitz Hbf"],
    until: "2026-12-31",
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
  /** First and last section station the train calls at, in line order (full names). */
  from: string;
  to: string;
  /** The ends of the run pattern it does this on, when that is not the route the train page shows. */
  via: { from: string; to: string } | null;
}

/** Where a train runs on a section, looking at each of its run patterns separately (a reused train number must not
 * combine stops of two unrelated runs). With `route`, a pattern that covers the page's route is preferred, and any
 * other pattern comes back with `via` set so the page can say on which days it applies. */
export function sectionStretch(
  sec: DtSection,
  train: string,
  route?: { origin: string; dest: string },
): DtStretch | null {
  if (sec.trains ? !sec.trains.includes(train) : !sec.types?.includes(typeOf(train))) return null;
  let other: DtStretch | null = null;
  for (const seg of getTrainSegments(train)) {
    const at = (st: string) => seg.stations.indexOf(st),
      on = sec.stations.filter((st) => at(st) >= 0 && seg.runs[at(st)] >= MIN_RUNS);
    if (on.length < 2) continue;
    if (sec.must && !sec.must.some((st) => at(st) >= 0)) continue;
    // In the order this pattern runs, so the line reads the way the train goes.
    const [from, to] = at(on[0]) <= at(on[on.length - 1]) ? [on[0], on[on.length - 1]] : [on[on.length - 1], on[0]];
    if (!route) return { from, to, via: null };
    const last = seg.stations.length - 1,
      o = at(route.origin) >= 0 ? at(route.origin) : isForeignStation(route.origin) ? 0 : -1,
      dst = at(route.dest) >= 0 ? at(route.dest) : isForeignStation(route.dest) ? last : -1,
      lo = Math.min(at(from), at(to)),
      hi = Math.max(at(from), at(to));
    if (o >= 0 && dst >= 0 && Math.min(o, dst) <= lo && hi <= Math.max(o, dst)) return { from, to, via: null };
    other ??= { from, to, via: { from: seg.stations[0], to: seg.stations[last] } };
  }
  return other;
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
    const via = st.via ? { from: shortStation(st.via.from), to: shortStation(st.via.to) } : null;
    return [{ sec, from: shortStation(st.from), to: shortStation(st.to), via }];
  });
}

/** "until 12 Dec 2026" for an announced end, "confirmed until 31 Dec 2026" otherwise. */
export const untilKey = (sec: DtSection) => (sec.ends ? "dt.until" : "dt.untilConf") as "dt.until" | "dt.untilConf";

export const sectionLabel = (sec: DtSection) => `${shortStation(sec.from)} – ${shortStation(sec.to)}`;
