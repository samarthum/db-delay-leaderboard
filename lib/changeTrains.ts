import { fold } from "./typeahead";
export { WALK_FAST, WALK_SLOW } from "./connections";

export type PairB = [
  string,
  number,
  number,
  number,
  number,
  string,
  number,
  number,
  number,
  number,
  number,
  [number, number, number],
  number[]?,
];
export interface PairStation {
  i: number;
  a: [number, number, number, number, number];
  t: number;
  b: PairB[];
}
export interface PairTrain {
  o: string;
  d: string;
  s: Record<string, PairStation>;
}
export type PairFile = Record<string, PairTrain>;
export const WALKS = [0, 2, 4, 6, 8];

export interface PairRow {
  train: string;
  gap: number;
  n: number;
  ok: number;
  oks: number[];
  late: number;
  cancelled: number;
  pct: number;
  cancelledPct: number;
  dep: number;
  to: string;
  leftN: number;
  leftMed: number;
  left6: number;
  bins?: number[];
}

const dayOrder = (dep: number, arrives: number) => (dep < arrives - 600 ? dep + 1440 : dep);

export function rowsFor(st: PairStation, walk: number): PairRow[] {
  const col = 6 + Math.max(0, WALKS.indexOf(walk));
  return st.b
    .map((b) => {
      const ok = b[col] as number,
        [leftN, leftMed, left6] = b[11];
      return {
        train: b[0],
        gap: b[1],
        n: b[2],
        ok,
        oks: [b[6], b[7], b[8], b[9], b[10]] as number[],
        late: Math.max(0, b[2] - b[3] - ok),
        cancelled: b[3],
        pct: (100 * ok) / b[2],
        cancelledPct: (100 * b[3]) / b[2],
        dep: b[4],
        to: b[5],
        leftN,
        leftMed,
        left6,
        bins: b[12],
      };
    })
    .sort((x, y) => dayOrder(x.dep, st.t) - dayOrder(y.dep, st.t) || (x.train < y.train ? -1 : 1));
}

export const stationsOf = (t: PairTrain): string[] => Object.keys(t.s).sort((x, y) => t.s[x].i - t.s[y].i);

export function destinationsOf(rows: PairRow[]): string[] {
  const count = new Map<string, number>();
  for (const r of rows) if (r.to) count.set(r.to, (count.get(r.to) ?? 0) + 1);
  return [...count.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).map(([k]) => k);
}

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const maxDays = (t: PairTrain) => Math.max(0, ...Object.values(t.s).map((s) => s.a[0]));

export function matchTrains(file: PairFile, input: string, limit = 6): string[] {
  const q = norm(input);
  if (!q) return [];
  const hits: { key: string; rank: number; days: number }[] = [];
  for (const [key, t] of Object.entries(file)) {
    const k = norm(key),
      num = k.replace(/^[A-Z]+/, "");
    const rank =
      k === q || num === q ? 0 : k.startsWith(q) ? 1 : /^\d+$/.test(q) && num.startsWith(q) ? 2 : -1;
    if (rank >= 0) hits.push({ key, rank, days: maxDays(t) });
  }
  const letters = q.replace(/[^A-Z]/g, "");
  if (
    !hits.length &&
    letters &&
    /\d/.test(q) &&
    Object.keys(file).some((k) => {
      const tp = norm(k).replace(/\d+$/, "");
      return tp.startsWith(letters) || letters.startsWith(tp);
    })
  ) {
    const digits = q.replace(/\D/g, "");
    for (const [key, t] of Object.entries(file)) {
      const num = norm(key).replace(/^[A-Z]+/, "");
      if (num === digits || (digits.length >= 3 && num.startsWith(digits)))
        hits.push({ key, rank: num === digits ? 3 : 4, days: maxDays(t) });
    }
  }
  return hits
    .sort((x, y) => x.rank - y.rank || y.days - x.days || (x.key < y.key ? -1 : 1))
    .slice(0, limit)
    .map((h) => h.key);
}

export const exactTrain = (file: PairFile, input: string): string | null => {
  const q = norm(input);
  return q ? (Object.keys(file).find((k) => norm(k) === q) ?? null) : null;
};
export const stationKey = (t: PairTrain, name: string): string | null =>
  Object.hasOwn(t.s, name) ? name : (Object.keys(t.s).find((s) => fold(s) === fold(name)) ?? null);

let loading: Promise<PairFile> | undefined;
export function loadPairs(): Promise<PairFile> {
  return (loading ??= fetch("/search/connection-pairs.json")
    .then((r) => {
      if (!r.ok) throw new Error(`pairs ${r.status}`);
      return r.json() as Promise<PairFile>;
    })
    .catch((e) => {
      loading = undefined;
      throw e;
    }));
}

const groups = new Map<string, Promise<PairFile>>();

// Home may need several pairs. Never download the 3 MB directory there.
export async function loadPairGroup(name: string): Promise<PairFile> {
  if (loading) return loading;
  const suffix = norm(name).match(/(\d{1,2})$/)?.[1]?.padStart(2, "0");
  if (!suffix) return {};
  let group = groups.get(suffix);
  if (!group) {
    group = fetch(`/search/pairs-${suffix}.json`).then((r) => {
      if (!r.ok) throw new Error(`pairs ${r.status}`);
      return r.json() as Promise<PairFile>;
    });
    groups.set(suffix, group);
    group.catch(() => groups.delete(suffix));
  }
  return group;
}

export async function loadIncomingTrain(name: string): Promise<PairFile> {
  try {
    const part = await loadPairGroup(name);
    if (exactTrain(part, name)) return part;
  } catch {
    // The full index also works on older deployments.
  }
  return loadPairs();
}
