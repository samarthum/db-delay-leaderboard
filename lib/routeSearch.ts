import { fold, words } from "./typeahead";

export type RawStop = [
  number,
  number | null,
  number | null,
  number,
  number,
  number | null,
  number | null,
  number,
  number,
  ([number, number | null, number | null] | undefined)?,
];
export type RawTrain = [string, string, RawStop[], (number | null)?, (number | null)?];
export interface StopsRaw {
  window: { firstMonth: string; lastMonth: string; monthCount: number };
  params: { minStopRuns: number; lateMinutes: number };
  stations: string[];
  foreign: string[];
  trains: RawTrain[];
  abroad?: Record<string, string>;
  sources?: string[];
  abroadWindow?: { firstMonth: string; lastMonth: string } | null;
}
export interface StopsIndex {
  raw: StopsRaw;
  stationWords: string[][];
  weight: number[];
  foreignWords: string[][];
  foreignWeight: number[];
  labelStation: number[];
}
export interface ParsedRoute {
  from: string;
  to: string;
  time: number | null;
}
export interface RouteQuery {
  from: number[];
  fromForeign?: number[];
  to: number[];
  toForeign: number[];
  time: number | null;
  fromText: string;
  toText: string;
}
export type RouteProblem = { missing: string } | { same: true } | { fromAbroad: string };
export interface Destinations {
  from: number[];
  fromText: string;
  time: number | null;
  prefix: string;
  options: { name: string; trains: number }[];
}
export interface RouteHit {
  type: string;
  num: string;
  dep: number;
  arr: number | null;
  fromName: string;
  toName: string;
  runs: number;
  measured: number;
  late: number | null;
  avg: number | null;
  cancelled: number;
  hops: number;
  abroad: boolean;
  fromAbroad?: boolean;
  fromCc?: string | null;
  toCc?: string | null;
  noHistory?: boolean;
}

const plain = (s: string) => fold(s).replace(/ /g, "");
export const countryOf = (idx: StopsIndex, station: number): string | null =>
  idx.raw.abroad?.[String(station)] ?? null;
export const hasHistory = (idx: StopsIndex, station: number): boolean => {
  const cc = countryOf(idx, station);
  return cc === null || (idx.raw.sources ?? []).includes(cc);
};
const mainAbroad = (idx: StopsIndex, st: number) =>
  countryOf(idx, st) !== null && idx.stationWords[st].includes("hbf") ? 20 : 0;

export function buildStops(raw: StopsRaw): StopsIndex {
  const weight = new Array<number>(raw.stations.length).fill(0),
    foreign = raw.foreign ?? [],
    foreignWeight = new Array<number>(foreign.length).fill(0);
  for (const t of raw.trains) {
    for (const s of t[2]) weight[s[0]] += 1;
    if (t[3] != null) foreignWeight[t[3]] += 1;
    if (t[4] != null) foreignWeight[t[4]] += 1;
  }
  const byName = new Map(raw.stations.map((n, i) => [plain(n), i]));
  return {
    raw: { ...raw, foreign },
    stationWords: raw.stations.map((n) => words(fold(n))),
    weight,
    foreignWords: foreign.map((n) => words(fold(n))),
    foreignWeight,
    labelStation: foreign.map((n) => byName.get(plain(n)) ?? -1),
  };
}

const TIME_RE =
  /(?<![\d:.])([01]?\d|2[0-3])\s*(?::|\.|h|uhr)\s*([0-5]\d)(?!\d)|(?<![\d:.])([01]?\d|2[0-3])\s*(?:uhr|h)(?![a-z])/i;
const SEPARATOR = /\s*(?:→|->|=>|—|–|>)\s*|\s+(?:to|nach|bis|until)\s+|\s+-\s+/i;
const LEADING = /^(?:(?:from|von|ab|around|um|at|gegen)\s+)+/i;
const TO_TAIL = /^(.*?)(?:\s+(?:to|nach|bis)(?:\s+(.*))?|\s*(?:→|->|=>|>)\s*(.*))$/i;

export function extractTime(input: string): { time: number | null; rest: string } {
  const m = TIME_RE.exec(input);
  if (!m) return { time: null, rest: input };
  return {
    time: Number(m[1] ?? m[3]) * 60 + (m[2] ? Number(m[2]) : 0),
    rest: (input.slice(0, m.index) + " " + input.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim(),
  };
}

export function splitRoute(input: string): ParsedRoute | null {
  const { time, rest } = extractTime(input);
  const parts = rest
    .replace(LEADING, "")
    .replace(/\b(?:um|at|gegen|around)\s*$/i, "")
    .trim()
    .split(SEPARATOR)
    .map((p) => p.replace(LEADING, "").trim())
    .filter(Boolean);
  return parts.length === 2 ? { time, from: parts[0], to: parts[1] } : null;
}

function wordsMatch(q: string[], name: string[]): boolean {
  const used = new Set<number>();
  return q.every((qw) => {
    const i = name.findIndex((nw, idx) => !used.has(idx) && nw.startsWith(qw));
    if (i < 0) return false;
    used.add(i);
    return true;
  });
}

export function stationsFor(idx: StopsIndex, text: string): number[] {
  const q = words(fold(text)),
    hits: number[] = [];
  if (!q.length) return [];
  idx.stationWords.forEach((w, i) => {
    if (wordsMatch(q, w)) hits.push(i);
  });
  const rank = (i: number) => idx.weight[i] + mainAbroad(idx, i);
  if (hits.length > 6) {
    const top = Math.max(...hits.map((i) => idx.weight[i]));
    return hits.filter((i) => idx.weight[i] >= top * 0.25).sort((a, b) => rank(b) - rank(a));
  }
  return hits.sort((a, b) => rank(b) - rank(a));
}

export function foreignFor(idx: StopsIndex, text: string): number[] {
  const q = words(fold(text)),
    hits: number[] = [];
  if (!q.length) return [];
  idx.foreignWords.forEach((w, i) => {
    if (wordsMatch(q, w)) hits.push(i);
  });
  return hits.sort((a, b) => idx.foreignWeight[b] - idx.foreignWeight[a]);
}

const distinct = (from: number[], to: number[]) =>
  from.some((f) => !to.includes(f)) &&
  to.some((t) => !from.includes(t)) &&
  !(from.length === to.length && from.every((f) => to.includes(f)));

export function diagnoseRoute(idx: StopsIndex, input: string): { query: RouteQuery } | RouteProblem | null {
  const direct = splitRoute(input);
  if (!direct) {
    const q = parseRoute(idx, input);
    return q ? { query: q } : null;
  }
  const from = stationsFor(idx, direct.from),
    to = stationsFor(idx, direct.to),
    toForeign = to.length ? [] : foreignFor(idx, direct.to);
  if (!from.length) {
    const abroad = foreignFor(idx, direct.from);
    if (!abroad.length) return { missing: direct.from };
    if (to.length && idx.raw.trains.some((t) => t[4] != null && abroad.includes(t[4])))
      return {
        query: {
          from: [],
          fromForeign: abroad,
          to,
          toForeign: [],
          time: direct.time,
          fromText: direct.from,
          toText: direct.to,
        },
      };
    return { fromAbroad: idx.raw.foreign[abroad[0]] };
  }
  if (!to.length && !toForeign.length) return { missing: direct.to };
  if (to.length && !distinct(from, to)) return { same: true };
  return { query: { from, to, toForeign, time: direct.time, fromText: direct.from, toText: direct.to } };
}

export function parseRoute(idx: StopsIndex, input: string): RouteQuery | null {
  if (splitRoute(input)) {
    const r = diagnoseRoute(idx, input);
    return r && "query" in r ? r.query : null;
  }
  const { time, rest } = extractTime(input),
    tokens = rest.replace(LEADING, "").split(/\s+/).filter(Boolean);
  if (tokens.length < 2 || stationsFor(idx, tokens.join(" ")).length > 0) return null;
  let best: { q: RouteQuery; score: number } | null = null;
  for (let k = 1; k < tokens.length; k++) {
    const fromText = tokens.slice(0, k).join(" "),
      toText = tokens.slice(k).join(" ");
    const from = stationsFor(idx, fromText),
      to = stationsFor(idx, toText),
      toForeign = to.length ? [] : foreignFor(idx, toText);
    if (!from.length && to.length) {
      const fromForeign = foreignFor(idx, fromText).filter((f) => idx.raw.trains.some((t) => t[4] === f));
      if (fromForeign.length) {
        const score =
          Math.max(...fromForeign.map((i) => idx.foreignWeight[i])) +
          Math.max(...to.map((i) => idx.weight[i]));
        if (!best || score > best.score)
          best = { q: { from: [], fromForeign, to, toForeign: [], time, fromText, toText }, score };
      }
      continue;
    }
    if (!from.length || (!to.length && !toForeign.length) || (to.length && !distinct(from, to))) continue;
    const score =
      Math.max(...from.map((i) => idx.weight[i])) +
      (to.length
        ? Math.max(...to.map((i) => idx.weight[i]))
        : Math.max(...toForeign.map((i) => idx.foreignWeight[i])));
    if (!best || score > best.score) best = { q: { from, to, toForeign, time, fromText, toText }, score };
  }
  // Keep the Swiss station Zug eligible before trying "Zug Hannover Dortmund".
  if (!best && /^(zug|train)\s+\S+\s+\S/i.test(rest))
    return parseRoute(idx, input.replace(/\b(zug|train)\s+/i, ""));
  return best?.q ?? null;
}

export function destinations(idx: StopsIndex, input: string, limit = 5): Destinations | null {
  const m = TO_TAIL.exec(input.trim());
  if (!m) return null;
  const { time, rest } = extractTime(m[1]),
    fromText = rest.replace(LEADING, "").trim(),
    from = stationsFor(idx, fromText);
  if (!from.length) return null;
  const prefix = (m[2] ?? m[3] ?? "").trim(),
    q = words(fold(prefix)),
    fromSet = new Set(from);
  const count = new Map<number, number>(),
    abroad = new Map<number, number>();
  for (const [, , stops, fi] of idx.raw.trains) {
    const i = stops.findIndex((s) => fromSet.has(s[0]) && s[1] !== null);
    if (i < 0) continue;
    const seen = new Set<number>();
    for (let j = i + 1; j < stops.length; j++) {
      const st = stops[j];
      if (
        !fromSet.has(st[0]) &&
        st[2] !== null &&
        st[8] > stops[i][8] &&
        !seen.has(st[0]) &&
        (!q.length || wordsMatch(q, idx.stationWords[st[0]]))
      )
        seen.add(st[0]);
    }
    const last = stops.at(-1)!;
    if (
      fi != null &&
      stops.length - 1 > i &&
      last[2] !== null &&
      last[8] > stops[i][8] &&
      (!q.length || wordsMatch(q, idx.foreignWords[fi]))
    ) {
      const st = idx.labelStation[fi];
      if (st >= 0) {
        if (!fromSet.has(st)) seen.add(st);
      } else abroad.set(fi, (abroad.get(fi) ?? 0) + 1);
    }
    for (const s of seen) count.set(s, (count.get(s) ?? 0) + 1);
  }
  const byT = (x: [number, number], y: [number, number]) => y[1] - x[1];
  const de = [...count.entries()].sort(byT).map(([st, trains]) => ({ name: idx.raw.stations[st], trains }));
  const ab = [...abroad.entries()].sort(byT).map(([f, trains]) => ({ name: idx.raw.foreign[f], trains }));
  return {
    from,
    fromText,
    time,
    prefix,
    options: q.length
      ? [...de, ...ab].sort((x, y) => y.trains - x.trains).slice(0, limit)
      : [...de.slice(0, limit - 2), ...ab.slice(0, 2)],
  };
}

export const clockGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 1440;
  return Math.min(d, 1440 - d);
};
export const clock = (minutes: number) => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export function findTrains(idx: StopsIndex, q: RouteQuery): RouteHit[] {
  const fromSet = new Set(q.from),
    toSet = new Set(q.to),
    abroadSet = new Set(q.toForeign),
    fromAbroadSet = new Set(q.fromForeign ?? []),
    hits: RouteHit[] = [];
  for (const [type, num, stops, fi, oi] of idx.raw.trains) {
    let best: { i: number; j: number; score: number; viaFrom: boolean; viaTo: boolean } | null = null;
    const endSt = fi != null ? idx.labelStation[fi] : -1,
      startSt = oi != null ? idx.labelStation[oi] : -1;
    const inline = (st: number) => st >= 0 && stops.some((s) => s[0] === st);
    const viaFrom =
      (fromAbroadSet.size > 0 && oi != null && fromAbroadSet.has(oi)) ||
      (startSt >= 0 && fromSet.has(startSt) && !inline(startSt));
    const viaTo = (fi != null && abroadSet.has(fi)) || (endSt >= 0 && toSet.has(endSt) && !inline(endSt));
    for (let i = 0; i < stops.length; i++) {
      if (!(viaFrom ? i === 0 : fromSet.has(stops[i][0])) || stops[i][1] === null) continue;
      const consider = (j: number, viaToHere: boolean) => {
        if (j <= i || stops[j][2] === null || stops[j][8] <= stops[i][8]) return;
        const score =
          idx.weight[stops[i][0]] +
          idx.weight[stops[j][0]] +
          mainAbroad(idx, stops[i][0]) +
          mainAbroad(idx, stops[j][0]);
        if (
          !best ||
          score > best.score ||
          (score === best.score && (i < best.i || (i === best.i && j > best.j)))
        )
          best = { i, j, score, viaFrom: viaFrom && i === 0, viaTo: viaToHere };
      };
      for (let j = i + 1; j < stops.length; j++) if (toSet.has(stops[j][0])) consider(j, false);
      if (viaTo) consider(stops.length - 1, true);
    }
    if (!best) continue;
    const found = best as { i: number; j: number; viaFrom: boolean; viaTo: boolean },
      a = stops[found.i],
      b = stops[found.j];
    hits.push({
      type,
      num,
      dep: a[1] as number,
      arr: (a[1] as number) + (b[8] - a[8]),
      fromName: idx.raw.stations[a[0]],
      toName: idx.raw.stations[b[0]],
      runs: b[3],
      measured: b[4],
      late: b[5],
      avg: b[6],
      cancelled: b[7],
      hops: found.j - found.i,
      abroad: found.viaTo,
      fromAbroad: found.viaFrom,
      fromCc: found.viaFrom ? null : countryOf(idx, a[0]),
      toCc: found.viaTo ? null : countryOf(idx, b[0]),
      noHistory: !found.viaTo && !hasHistory(idx, b[0]),
    });
  }
  const t = q.time,
    dayOrder = (m: number) => (m - 240 + 1440) % 1440;
  const hasDirect = hits.some((o) => !o.abroad && !o.fromAbroad);
  const viaLabel = (h: RouteHit) =>
    Number(
      Boolean(h.abroad || h.fromAbroad) &&
        (q.from.length > 0 || Boolean(q.fromForeign?.length)) &&
        (q.to.length > 0 || q.toForeign.length > 0) &&
        hasDirect,
    );
  return hits.sort(
    (x, y) =>
      viaLabel(x) - viaLabel(y) ||
      (t === null
        ? dayOrder(x.dep) - dayOrder(y.dep) || x.num.localeCompare(y.num)
        : clockGap(x.dep, t) - clockGap(y.dep, t) || x.dep - y.dep),
  );
}
