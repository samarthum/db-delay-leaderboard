import { fold, matchWords, words } from "./typeahead";
import { shortStation } from "./routeSlug";

export type GapRow = [number, number, number, number, number, number, number, number];
export interface ConnStation {
  name: string;
  runs: number;
  gaps: GapRow[];
}
export interface ConnFile {
  window: { firstMonth: string; lastMonth: string; monthCount: number };
  params: { walk: number[]; minN: number; minGap: number; maxGap: number };
  stations: ConnStation[];
}
export interface LadderRow {
  gap: number;
  n: number;
  ok: number;
  cancelled: number;
  pct: number;
  cancelledPct: number;
}
export type Part = "morning" | "midday" | "evening" | "night";
export type DaypartFile = Record<string, Partial<Record<Part, Record<string, number[]>>>>;

export const WALK_FAST = 2;
export const WALK_SLOW = 6;
export const LADDER = [3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20];
export const PICKER = LADDER;
export const BUSY = [
  "Berlin Hauptbahnhof",
  "München Hbf",
  "Frankfurt (Main) Hbf",
  "Hannover Hbf",
  "Köln Hbf",
  "Hamburg Hbf",
];
export const PARTS: Part[] = ["morning", "midday", "evening", "night"];

export function ladder(st: ConnStation, walk: number, walks: number[]): LadderRow[] {
  const k = walks.indexOf(walk),
    col = 3 + (k < 0 ? 1 : k);
  const by = new Map(st.gaps.map((g) => [g[0], g]));
  return LADDER.flatMap((gap) => {
    const g = by.get(gap);
    return g
      ? [
          {
            gap,
            n: g[1],
            ok: g[col],
            cancelled: g[2],
            pct: (100 * g[col]) / g[1],
            cancelledPct: (100 * g[2]) / g[1],
          },
        ]
      : [];
  });
}

export const findStation = (file: ConnFile, name: string): ConnStation | null =>
  file.stations.find((s) => s.name === name) ?? null;

export function stationFor(file: ConnFile, name: string): ConnStation | null {
  return (
    findStation(file, name) ?? file.stations.find((s) => shortStation(s.name) === shortStation(name)) ?? null
  );
}

export function matchStations(file: ConnFile, input: string, limit = 5): ConnStation[] {
  const q = words(fold(input));
  return q.length
    ? file.stations
        .filter((s) => matchWords(q, words(fold(s.name))))
        .sort((a, b) => b.runs - a.runs)
        .slice(0, limit)
    : [];
}

export function stationAt(file: DaypartFile, st: ConnStation, part: Part): ConnStation | null {
  const rows = file[st.name]?.[part];
  return rows
    ? {
        name: st.name,
        runs: st.runs,
        gaps: Object.entries(rows).map(([g, v]) => [Number(g), ...v] as GapRow),
      }
    : null;
}

function cachedJson<T>(url: string, label: string): () => Promise<T> {
  let p: Promise<T> | undefined;
  return () =>
    (p ??= fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`${label} ${r.status}`);
        return r.json() as Promise<T>;
      })
      .catch((e) => {
        p = undefined;
        throw e;
      }));
}
export const loadDayparts = cachedJson<DaypartFile>("/search/connections-daypart.json", "dayparts");
export const loadConnections = cachedJson<ConnFile>("/search/connections.json", "connections");

const lsGet = (k: string) => {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k: string, v: string | null) => {
  try {
    if (v === null) window.localStorage.removeItem(k);
    else window.localStorage.setItem(k, v);
  } catch {}
};

export const readPart = (): Part | null => {
  const v = lsGet("gp-conn-part");
  return PARTS.includes(v as Part) ? (v as Part) : null;
};
export const writePart = (v: Part | null) => lsSet("gp-conn-part", v);
export const readStation = () => lsGet("gp-conn-station");
export const writeStation = (name: string) => lsSet("gp-conn-station", name);
export const readSlow = () => lsGet("gp-conn-slow") === "1";
export const writeSlow = (v: boolean) => lsSet("gp-conn-slow", v ? "1" : "0");
export const readGap = (): number | null => {
  const v = Number(lsGet("gp-conn-gap"));
  return LADDER.includes(v) ? v : null;
};
export const writeGap = (v: number) => lsSet("gp-conn-gap", String(v));
