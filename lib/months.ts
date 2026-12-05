import fs from "node:fs";
import path from "node:path";
import { getMonthly } from "./data";
import { shownOrigin } from "./origins";
import { decode, trainPageSlug, unitName, type RawUnit } from "./searchCore";

export interface MonthTrainRow {
  name: string;
  slug: string;
  origin: string;
  dest: string;
  runs: number;
  avg: number;
}
export interface MonthReport {
  month: string;
  generatedAt: string;
  windowMonths: number;
  worseMonths: number;
  longDistance: {
    runs: number;
    measured: number;
    avgDelayMin: number;
    medianDelayMin: number;
    fullCancelPct: number;
  };
  prevMonth: { month: string; avgDelayMin: number; fullCancelPct: number } | null;
  regional: { runs: number; measured: number; avgDelayMin: number; fullCancelPct: number };
  minTrainRuns: number;
  worstTrains: MonthTrainRow[];
  bestTrains: MonthTrainRow[];
}

const DATA_DIR = path.join(process.cwd(), "data");
const MONTHS_DIR = path.join(DATA_DIR, "months");
const MIN_TRAIN_RUNS = 15;
const cache = new Map<string, MonthReport>();

export function getMonthSlugs(): string[] {
  const latest = getMonthly().series.longDistance.at(-1)?.month;
  const set = new Set(
    fs.existsSync(MONTHS_DIR)
      ? fs
          .readdirSync(MONTHS_DIR)
          .filter((f) => /^\d{4}-\d{2}\.json$/.test(f))
          .map((f) => f.slice(0, 7))
      : [],
  );
  if (latest) set.add(latest);
  return [...set].sort().reverse();
}

export const getLatestMonthSlug = () => getMonthSlugs()[0];

function buildLiveMonth(target: string): MonthReport {
  const m = getMonthly(),
    ldSeries = m.series.longDistance,
    idx = ldSeries.findIndex((x) => x.month === target);
  if (idx < 0) throw new Error(`month "${target}" not in data/monthly.json`);
  const ld = ldSeries[idx],
    prev = idx > 0 ? ldSeries[idx - 1] : null;
  const reg = m.series.regional.find((x) => x.month === target);
  if (!reg) throw new Error(`regional month "${target}" not in data/monthly.json`);

  const trains: MonthTrainRow[] = [],
    sdir = path.join(DATA_DIR, "search");
  for (const name of fs.readdirSync(sdir).sort()) {
    if (!/^s-.+\.json$/.test(name)) continue;
    for (const r of JSON.parse(fs.readFileSync(path.join(sdir, name), "utf8")) as RawUnit[]) {
      if (r[2] !== 0) continue;
      const u = decode(r),
        hit = u.recent.find((x) => x[0] === target && x[1] >= MIN_TRAIN_RUNS);
      if (!hit) continue;
      const trainName = unitName(u);
      trains.push({
        name: trainName,
        slug: trainPageSlug(u)!,
        origin: shownOrigin(trainName, u.origin),
        dest: u.dest,
        runs: hit[1],
        avg: Math.round(hit[2] * 10) / 10,
      });
    }
  }
  return {
    month: target,
    generatedAt: m.generatedAt,
    windowMonths: ldSeries.length,
    worseMonths: ldSeries.filter((x) => x.avgDelayMin > ld.avgDelayMin).length,
    longDistance: {
      runs: ld.runs,
      measured: ld.measured,
      avgDelayMin: ld.avgDelayMin,
      medianDelayMin: ld.medianDelayMin,
      fullCancelPct: ld.fullCancelPct,
    },
    prevMonth: prev
      ? { month: prev.month, avgDelayMin: prev.avgDelayMin, fullCancelPct: prev.fullCancelPct }
      : null,
    regional: {
      runs: reg.runs,
      measured: reg.measured,
      avgDelayMin: reg.avgDelayMin,
      fullCancelPct: reg.fullCancelPct,
    },
    minTrainRuns: MIN_TRAIN_RUNS,
    worstTrains: [...trains]
      .sort((a, b) => b.avg - a.avg || b.runs - a.runs || a.name.localeCompare(b.name))
      .slice(0, 10),
    bestTrains: [...trains]
      .sort((a, b) => a.avg - b.avg || b.runs - a.runs || a.name.localeCompare(b.name))
      .slice(0, 5),
  };
}

export function getMonthReport(month: string): MonthReport {
  let r = cache.get(month);
  if (!r) {
    const frozen = path.join(MONTHS_DIR, `${month}.json`);
    r = fs.existsSync(frozen)
      ? (JSON.parse(fs.readFileSync(frozen, "utf8")) as MonthReport)
      : buildLiveMonth(month);
    cache.set(month, r);
  }
  return r;
}
