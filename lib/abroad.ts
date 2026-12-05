import ABROAD from "../data/abroad-history.json";

const stationKey = (name: string) =>
  String(name)
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/å/g, "a")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/,\s*stazione di .*$/, "")
    .replace(/\/.*$/, "")
    .replace(/hauptbahnhof/g, "hbf")
    .replace(/hlavni\s+nadrazi|\bhl\.?\s*n\.?(?=\s|$)/g, " hln ")
    .replace(/koebenhavn/g, "kobenhavn")
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u")
    .replace(/\b(stazione|bahnhof|station|st|bf|gare)\b/g, " ")
    .replace(/[^a-z0-9]/g, "");

type AbroadCell = [
  string,
  number,
  number,
  number | null,
  number | null,
  number,
  number | null,
  number | null,
  number | null,
];
interface AbroadData {
  params: { minStopRuns: number };
  sources: Record<string, { name: string; months: string[] }>;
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

export function getAbroadDestHistory(trainName: string, dest: string): AbroadDestHistory | null {
  const stops = DATA.trains[trainName];
  if (!stops) return null;
  const cell = Object.hasOwn(stops, dest)
    ? stops[dest]
    : Object.entries(stops).find(([k]) => stationKey(k) === stationKey(dest))?.[1];
  if (!cell) return null;
  const [country, runs, measured, latePct, avg, , , , cancelledPct] = cell;
  const src = DATA.sources[country];
  if (measured < DATA.params.minStopRuns || latePct === null || avg === null || !src?.months.length)
    return null;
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

export const canUseDestHeadline = (abroad: AbroadDestHistory, de: { runs: number; avg: number }) =>
  abroad.cancelledPct !== null && abroad.measured >= de.runs * 0.9 && abroad.avg >= de.avg - 2;
