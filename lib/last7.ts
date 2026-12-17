import { shardKey } from "./searchCore";
import { shortStation } from "./routeSlug";
import type { TripParams } from "./trip";

export type End = number | "x" | null;
export type Day = null | "x" | "?" | [End, End] | [End, End, string | null, string | null];
export interface TrainWeek {
  o: string | null;
  d: string | null;
  c: Day[];
}
export interface WeekIndex {
  asOf: string;
  days: string[];
  revision?: string;
  gaps: Record<string, number[]>;
  shards: string[];
  calls?: string[];
}
export interface PageWeek {
  index: Pick<WeekIndex, "asOf" | "days" | "revision">;
  week?: TrainWeek;
  age: number;
}
type StopDay = null | "?" | [string, End, End][];
type CallShard = { asOf: string; trains: Record<string, StopDay[]> };
export interface WeekSummary {
  arrDays: number;
  arrAvg: number | null;
  late6: number;
  late15: number;
  cancelled: number;
  elsewhere: number;
  noRun: number;
  incomplete: number;
}

let indexP: Promise<WeekIndex | null> | null = null;
const shardP = new Map<string, Promise<Record<string, TrainWeek>>>();
const callsP = new Map<string, Promise<CallShard>>();

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return (await res.json()) as T;
}

export function loadWeekIndex(): Promise<WeekIndex | null> {
  return (indexP ??= getJson<WeekIndex>("/last7/index.json").then(
    (x) => (x?.asOf && x.days.length ? x : null),
    () => null,
  ));
}

export async function loadTrainWeek(
  train: string,
  trip?: TripParams,
  initial?: PageWeek,
): Promise<Omit<PageWeek, "age"> | null> {
  const index = await loadWeekIndex();
  if (!index) return null;
  if (!trip && initial && index.revision && index.revision === initial.index.revision &&
    index.asOf === initial.index.asOf) return initial;
  const key = shardKey(train.split(" ")[1] ?? "");
  if (trip) {
    if (!index.calls?.includes(key)) return { index, week: undefined };
    let calls = callsP.get(key);
    if (!calls) {
      calls = getJson<CallShard>(`/last7/calls-${key}.json`);
      callsP.set(key, calls);
      calls.catch(() => callsP.delete(key));
    }
    const data = await calls, days = data.trains[train];
    if (data.asOf !== index.asOf) return null;
    return { index, week: days && tripWeek(days, trip) };
  }
  if (!index.shards.includes(key)) return { index, week: undefined };
  let p = shardP.get(key);
  if (!p) {
    p = getJson<Record<string, TrainWeek>>(`/last7/${key}.json`);
    shardP.set(key, p);
    p.catch(() => shardP.delete(key));
  }
  return { index, week: (await p)[train] };
}

// Both events must belong to one ordered run. Never join separate dates or
// use the terminus as a substitute when a stop is missing or ambiguous.
export function tripWeek(days: StopDay[], { on, off }: TripParams): TrainWeek | undefined {
  const c = days.map((day): Day => {
    if (!Array.isArray(day)) return day;
    const find = (name: string) => {
      const exact = day.filter(([s]) => s === name);
      const matches = exact.length ? exact : day.filter(([s]) => shortStation(s) === shortStation(name));
      return matches.length === 1 ? matches[0] : null;
    };
    const a = find(on), b = find(off);
    if (!a || !b || day.indexOf(a) >= day.indexOf(b) || a[1] === null || b[2] === null) return "?";
    // A train reaching the destination after skipping boarding was unusable for this trip.
    return [a[1], a[1] === "x" && b[2] !== "x" ? null : b[2]];
  });
  return c.some(Array.isArray) ? { o: on, d: off, c } : undefined;
}

export function summarise(cells: Day[]): WeekSummary {
  const arr: number[] = [];
  let cancelled = 0,
    noRun = 0,
    incomplete = 0,
    elsewhere = 0;
  for (const c of cells) {
    if (c === null) noRun++;
    else if (c === "?") incomplete++;
    else if (c === "x") cancelled++;
    else {
      if (c[0] === "x" || c[1] === "x") cancelled++;
      const other = c.length > 2 && c[3] != null;
      if (typeof c[1] === "number" && !other) arr.push(Math.max(0, c[1]));
      if (other) elsewhere++;
    }
  }
  return {
    arrDays: arr.length,
    arrAvg: arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null,
    late6: arr.filter((x) => x >= 6).length,
    late15: arr.filter((x) => x >= 15).length,
    cancelled,
    elsewhere,
    noRun,
    incomplete,
  };
}

export const weekdayOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
};

export function daysSince(iso: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Berlin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(
    (Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)) - Date.UTC(y, m - 1, d)) / 86400000,
  );
}
