export type Mode = "minutes" | "percent";
export type Category = "longDistance" | "regional";

export interface SkippedMonth {
  month: string;
  reason: string;
  stations: number;
}
export interface WindowInfo {
  firstMonth: string;
  lastMonth: string;
  monthCount: number;
  months: string[];
  skipped: SkippedMonth[];
  published: { month: string; bytes: number }[];
}
export interface Params {
  longDistanceTypes: string[];
  nightTrainTypes: string[];
  regionalLinePrefixes: string[];
  minRunsForPool: number;
  minRunsForLinePool: number;
  clampMinMinutes: number;
  clampMaxMinutes: number;
  minScheduledMinutesForPct: number;
  minStationsForFullMonth: number;
  minStationArrivals: number;
  bigStationMinArrivals: number;
  headlineMonths: number;
  topN: number;
  moreN: number;
  searchMinRuns: number;
  searchFewRuns: number;
  searchMinWeekdayRuns: number;
  lateMinutes: number;
}
export interface Dist {
  avg: number;
  sd: number;
  median: number;
  p90: number;
}
export type PctDist = Dist | { avg: null; sd: null; median: null; p90: null };
export interface Overall {
  runs: number;
  measuredRuns: number;
  droppedByClamp: number;
  avgDelayMin: number;
  medianDelayMin: number;
  avgDelayPct: number;
  fullCancelPct: number;
  units: number;
  poolSize: number;
}
export interface UnitSummary {
  slug: string;
  category: Category;
  name: string;
  type: string;
  alsoRunsAs: string[];
  origin: string;
  dest: string;
  routeVariants: number;
  runs: number;
  measured: number;
  measuredPct: number;
  minutes: Dist;
  percent: PctDist;
  avgScheduledMin: number | null;
  fullCancelPct: number;
  partialCancelPct: number;
  rank: { minutes: number | null; percent: number | null };
}
export interface MonthAvg {
  month: string;
  runs: number;
  avg: number | null;
}
export interface HistBin {
  label: string;
  lo: number | null;
  hi: number | null;
  count: number;
  share: number;
}
export interface Stop {
  eva: string;
  name: string;
  lat: number | null;
  lon: number | null;
  avgDelay: number;
  n: number;
}
export interface WorstRun {
  date: string;
  delayMin: number;
  origin: string;
  dest: string;
}
export interface UnitDetail extends UnitSummary {
  monthly: MonthAvg[];
  histogram: HistBin[];
  stops: Stop[];
  stopsSequenceRuns: number;
  worstRun: WorstRun | null;
  late6Pct: number | null;
}
export interface HeadlineStats {
  runs: number;
  measured: number;
  avgDelayMin: number;
  avgDelayPct: number;
  fullCancelPct: number;
  bands: HistBin[];
}
export interface Headline {
  months: string[];
  categories: Record<Category, HeadlineStats>;
}
export interface RecapCategory {
  runs: number;
  cancelled: number;
  measured: number;
  lateRuns: number;
  late60Runs: number;
  late6Runs: number;
  latePct: number;
  late60Pct: number;
  late6Pct: number;
  cancelledPct: number;
  avgDelayMin: number;
}
export interface Recap {
  longDistance: RecapCategory;
  regional: RecapCategory;
}
export interface Stats {
  generatedAt: string;
  window: WindowInfo;
  params: Params;
  headline: Headline;
  overall: Record<Category, Overall>;
  recap: Recap;
  rankings: Record<Category, Record<Mode, UnitSummary[]>>;
}
export interface Station {
  name: string;
  lat: number;
  lon: number;
  n: number;
  avg: number;
}
export interface StationsFile {
  generatedAt: string;
  stations: Station[];
}
export interface MonthPoint {
  month: string;
  runs: number;
  measured: number;
  avgDelayMin: number;
  medianDelayMin: number;
  avgDelayPct: number;
  fullCancelPct: number;
  avgDelayMinUnclamped: number;
  droppedByClamp: number;
}
export interface Monthly {
  generatedAt: string;
  window: WindowInfo;
  series: Record<Category, MonthPoint[]>;
}
export type RouteTrain = [string, string, number, number, number | null, number, (number | null)?];
export interface RouteEntry {
  slug: string;
  from: string;
  to: string;
  runs: number;
  trips: number;
  late: number;
  late6: number;
  avg: number;
  canc: number;
  minutes: number;
  trains: number;
  rated: number;
  unlisted: number;
  list: RouteTrain[];
  bestTrain: [string, string, number, number] | null;
  worstTrain: [string, string, number, number] | null;
  curve: { train: string; points: [string, number, number][] } | null;
  rank: number | null;
}
export interface CompensationFile {
  generatedAt: string;
  window: WindowInfo;
  network: {
    runs: number;
    cancelled: number;
    measured: number;
    n15: number;
    n60: number;
    n120: number;
    p15: number;
    p60: number;
    p120: number;
    cancelledPct: number;
  };
  monthly: { month: string; measured: number; p60: number | null; p120: number | null }[];
  types: Record<string, { measured: number; p60: number | null; p120: number | null }>;
  routes: Record<string, [number, number | null, number | null]>;
  trains?: Record<string, [number, number, number]>;
}
/** One train type (or a pool of types) over the window: data/types.json, written by scripts/compute.py. */
export interface TypeStats {
  runs: number;
  measured: number;
  avgDelayMin: number | null;
  latePct: number | null;
  late6Pct: number | null;
  late60Pct: number | null;
  fullCancelPct: number | null;
  monthly: {
    month: string;
    runs: number;
    measured: number;
    avgDelayMin: number | null;
    latePct: number | null;
    fullCancelPct: number | null;
  }[];
}
export interface TypesFile {
  generatedAt: string;
  window: Pick<WindowInfo, "firstMonth" | "lastMonth" | "monthCount">;
  lateMinutes: number;
  types: Record<string, TypeStats>;
  groups: Record<string, TypeStats & { types: string[] }>;
}
export interface RoutesFile {
  generatedAt: string;
  window: WindowInfo;
  params: {
    minMinutes: number;
    minTrips: number;
    /** Trips a route that already had a page needs to keep it (sticky rule, Jan 2027). */
    stayTrips?: number;
    minRated: number;
    minTrainRuns: number;
    leagueMinTrips: number;
    lateMinutes: number;
    majorRuns: number;
    recentMonths: number;
  };
  leagueSize: number;
  routes: RouteEntry[];
}
