import { shardKey } from "./searchCore";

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
  gaps: Record<string, number[]>;
  shards: string[];
}
export interface WeekSummary {
  arrDays: number;
  arrAvg: number | null;
  late15: number;
  cancelled: number;
  elsewhere: number;
  noRun: number;
  incomplete: number;
}

let indexP: Promise<WeekIndex | null> | null = null;
const shardP = new Map<string, Promise<Record<string, TrainWeek>>>();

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
): Promise<{ index: WeekIndex; week: TrainWeek | undefined } | null> {
  const index = await loadWeekIndex();
  if (!index) return null;
  const key = shardKey(train.split(" ")[1] ?? "");
  if (!index.shards.includes(key)) return { index, week: undefined };
  let p = shardP.get(key);
  if (!p) {
    p = getJson<Record<string, TrainWeek>>(`/last7/${key}.json`);
    shardP.set(key, p);
    p.catch(() => shardP.delete(key));
  }
  return { index, week: (await p)[train] };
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
