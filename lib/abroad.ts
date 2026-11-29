import ABROAD from "../data/abroad-history.json";

/** Same key rule as lib/tripStops.cjs so DB labels and foreign open-data spellings match. */
function stationKey(name: string): string {
  let n = String(name).toLowerCase().replace(/ß/g, "ss").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/å/g, "a");
  n = n.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  n = n.replace(/,\s*stazione di .*$/, "").replace(/\/.*$/, "");
  n = n.replace(/hauptbahnhof/g, "hbf").replace(/hlavni\s+nadrazi|\bhl\.?\s*n\.?(?=\s|$)/g, " hln ");
  n = n.replace(/koebenhavn/g, "kobenhavn").replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");
  n = n.replace(/\b(stazione|bahnhof|station|st|bf|gare)\b/g, " ");
  return n.replace(/[^a-z0-9]/g, "");
}

type AbroadCell = [
  country: string,
  runs: number,
  measured: number,
  latePct: number | null,
  avg: number | null,
  depMeasured: number,
  depLatePct: number | null,
  depAvg: number | null,
  cancelledPct: number | null,
];

interface AbroadSource {
  name: string;
  url: string;
  licence: string;
  months: string[];
}

interface AbroadData {
  window: { firstMonth: string; lastMonth: string; monthCount: number; months: string[] };
  params: { minStopRuns: number; lateMinutes: number; clampMinMinutes: number; clampMaxMinutes: number };
  sources: Record<string, AbroadSource>;
  trains: Record<string, Record<string, AbroadCell>>;
}

const DATA = ABROAD as unknown as AbroadData;

export interface AbroadDestHistory {
  country: string;
  runs: number;
  measured: number;
  latePct: number;
  avg: number;
  cancelledPct: number | null;
  sourceName: string;
  firstMonth: string;
  lastMonth: string;
}

function findStop(trainName: string, stationName: string): AbroadCell | null {
  const stops = DATA.trains[trainName];
  if (!stops) return null;
  if (Object.hasOwn(stops, stationName)) return stops[stationName];
  const want = stationKey(stationName);
  for (const [k, v] of Object.entries(stops)) {
    if (stationKey(k) === want) return v;
  }
  return null;
}

/** Real arrival-delay history at a train's foreign terminus (NL, BE, CH), or null when unavailable / too few runs. */
export function getAbroadDestHistory(trainName: string, dest: string): AbroadDestHistory | null {
  const cell = findStop(trainName, dest);
  if (!cell) return null;
  const [country, runs, measured, latePct, avg, , , , cancelledPct] = cell;
  if (measured < DATA.params.minStopRuns || latePct === null || avg === null) return null;
  const src = DATA.sources[country];
  if (!src || src.months.length === 0) return null;
  return {
    country,
    runs,
    measured,
    latePct,
    avg,
    cancelledPct,
    sourceName: src.name,
    firstMonth: src.months[0],
    lastMonth: src.months[src.months.length - 1],
  };
}

/**
 * True only when the foreign terminus figure is free of border-turnaround survivorship bias:
 * - cancellation share is known (excludes feeds that omit cancellations, like Infrabel BE),
 * - at least 90% of German runs were measured at the foreign terminus, and
 * - the foreign terminus average is not misleadingly lower than the German border average (e.g. SBB turning late
 *   German ICEs around at Basel so only punctual runs reach Brig/Chur/Zürich).
 */
export function canUseDestHeadline(abroad: AbroadDestHistory, de: { runs: number; avg: number }): boolean {
  return abroad.cancelledPct !== null && abroad.measured >= de.runs * 0.9 && abroad.avg >= de.avg - 2;
}
