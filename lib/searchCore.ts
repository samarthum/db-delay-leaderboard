export const LATEST_MONTH_MIN_RUNS = 8;
export type Kind = 0 | 1 | 2;
export interface SearchUnit {
  type: string;
  num: string;
  kind: Kind;
  runs: number;
  measured: number;
  avg: number;
  late: number;
  late6: number | null;
  cancelled: number;
  weekday: (number | null)[];
  origin: string;
  dest: string;
  worst: { date: string; delay: number; origin: string | null; dest: string | null };
  slug: string | null;
  hash: string | null;
  lineHash: string | null;
  line: string | null;
  recent: [string, number, number][];
  key: string;
}
export type RawUnit = [
  string,
  string,
  Kind,
  number,
  number,
  number,
  number,
  number,
  (number | null)[],
  string,
  string,
  [string, number] | [string, number, string, string],
  (string | null)?,
  (string | null)?,
  (string | null)?,
  (string | null)?,
  (number | null)?,
  ([string, number, number][] | null)?,
];
export interface Parsed {
  raw: string;
  type: string | null;
  num: string | null;
  extra: string[];
}
export type UnsupportedKind = "sbahn" | "ubahn" | "night" | "bus" | "tram" | "replacement";
export interface NumSuggestion {
  type: string;
  num: string;
  distance: number;
}

const PREFIX: Record<Kind, string> = { 0: "", 1: "line-", 2: "rt-" };
export const unitKey = (kind: Kind, type: string, num: string, hash: string | null) =>
  `${PREFIX[kind]}${type}-${num}${hash ? `.${hash}` : ""}`.toLowerCase();
export const lineKey = (type: string, num: string, hash: string) => unitKey(1, type, num, hash);
export const unitName = (u: Pick<SearchUnit, "type" | "num">) => `${u.type} ${u.num}`;
export const trainPageSlug = (u: { kind: Kind; type: string; num: string; slug: string | null }) =>
  u.slug ?? (u.kind === 0 ? `${u.type}-${u.num}`.toLowerCase() : null);

export function decode(r: RawUnit): SearchUnit {
  const [type, num, kind, runs, measured, avg, late, cancelled, weekday, origin, dest, worst] = r,
    hash = r[13] ?? null;
  return {
    type,
    num,
    kind,
    runs,
    measured,
    avg,
    late,
    late6: r[16] ?? null,
    cancelled,
    weekday,
    origin,
    dest,
    worst: { date: worst[0], delay: worst[1], origin: worst[2] ?? null, dest: worst[3] ?? null },
    slug: r[12] ?? null,
    hash,
    lineHash: r[14] ?? null,
    line: r[15] ?? null,
    recent: r[17] ?? [],
    key: unitKey(kind, type, num, hash),
  };
}

const TYPE_ALIASES: Record<string, string> = {
  INTERCITY: "IC",
  EUROCITY: "EC",
  FLIXTRAIN: "FLX",
  FLIX: "FLX",
  RAILJET: "RJ",
  WESTBAHN: "WB",
  REGIONALEXPRESS: "RE",
  REGIONALBAHN: "RB",
  IRE: "IRE",
};
export const UNSUPPORTED_TYPES: Record<string, UnsupportedKind> = {
  S: "sbahn",
  U: "ubahn",
  NJ: "night",
  EN: "night",
  BUS: "bus",
  STR: "tram",
  SEV: "replacement",
};
const LIVE_WORDS = new Set([
  "today",
  "now",
  "live",
  "currently",
  "heute",
  "jetzt",
  "aktuell",
  "gerade",
  "verspatung",
  "verspaetung",
  "delay",
  "delayed",
  "late",
  "tonight",
  "heutige",
]);

export function parseQuery(input: string): Parsed {
  const raw = input.trim().replace(/\s+/g, " "),
    tokens =
      raw
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .toUpperCase()
        .match(/\d+[A-Z]?|[A-Z]+/g) ?? [];
  let type: string | null = null,
    num: string | null = null;
  const extra: string[] = [];
  for (const t of tokens) {
    if (/^\d/.test(t) && num === null) num = t;
    else if (!/^\d/.test(t) && type === null) type = TYPE_ALIASES[t] ?? t;
    else extra.push(t);
  }
  return { raw, type, num, extra };
}

export function splitLive(input: string): { text: string; live: boolean } {
  const ws = input.trim().split(/\s+/).filter(Boolean);
  const kept = ws.filter(
    (w) =>
      !LIVE_WORDS.has(
        w
          .toLowerCase()
          .normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z]/g, ""),
      ),
  );
  return { text: kept.join(" "), live: kept.length !== ws.length };
}

export const shardKey = (num: string) => (/^\d*/.exec(num)?.[0] ?? "").slice(0, 2) || "_";
export const numEquals = (u: SearchUnit, num: string) => u.num.toUpperCase() === num;
export const byImportance = (a: SearchUnit, b: SearchUnit) =>
  b.measured - a.measured || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
export const exactMatches = (units: SearchUnit[], p: Parsed) =>
  p.num === null
    ? []
    : units.filter((u) => numEquals(u, p.num!) && (p.type === null || u.type === p.type)).sort(byImportance);
export const prefixMatches = (units: SearchUnit[], p: Parsed, limit = 6) =>
  p.num === null || !/^\d{2,}$/.test(p.num)
    ? []
    : units
        .filter(
          (u) =>
            u.num.toUpperCase().startsWith(p.num!) &&
            !numEquals(u, p.num!) &&
            (p.type === null || u.type === p.type),
        )
        .sort(byImportance)
        .slice(0, limit);

export function withinOneEdit(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const diff: number[] = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff.push(i);
    return (
      diff.length === 1 ||
      (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]])
    );
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  return s.slice(i) === l.slice(i + 1);
}
export const similarTypes = (type: string, known: string[]) =>
  known.includes(type) ? [] : known.filter((k) => withinOneEdit(type, k));

export function numberSuggestions(
  num: string,
  type: string | null,
  known: Map<string, Set<string>>,
  longDistance: string[],
  limit = 6,
): NumSuggestion[] {
  const m = /^(\d+)([A-Z]?)$/.exec(num);
  if (!m) return [];
  const [, digits, suffix] = m,
    low = suffix.toLowerCase(),
    variants = new Map<string, number>();
  const add = (d: string, dist: number) => {
    if (d && d !== digits && (!variants.has(d) || variants.get(d)! > dist)) variants.set(d, dist);
  };
  for (let i = 0; i < digits.length - 1; i++)
    if (digits[i] !== digits[i + 1])
      add(digits.slice(0, i) + digits[i + 1] + digits[i] + digits.slice(i + 2), 0);
  for (let i = 0; i < digits.length; i++) {
    for (let c = 0; c < 10; c++) add(digits.slice(0, i) + c + digits.slice(i + 1), 1);
    add(digits.slice(0, i) + digits.slice(i + 1), 2);
  }
  for (let i = 0; i <= digits.length; i++)
    for (let c = 0; c < 10; c++) add(digits.slice(0, i) + c + digits.slice(i), 3);
  const out: NumSuggestion[] = [],
    ld = new Set(longDistance);
  for (const [t, set] of known)
    if (type === null || t === type)
      for (const [d, distance] of variants)
        for (const cand of suffix ? [d + low, d] : [d])
          if (set.has(cand)) out.push({ type: t, num: cand, distance });
  return out
    .sort(
      (a, b) =>
        a.distance - b.distance ||
        Number(ld.has(b.type)) - Number(ld.has(a.type)) ||
        Math.abs(Number(a.num.replace(/\D/g, "")) - Number(digits)) -
          Math.abs(Number(b.num.replace(/\D/g, "")) - Number(digits)) ||
        (a.type + a.num < b.type + b.num ? -1 : 1),
    )
    .slice(0, limit);
}

export function weekdayExtremes(weekday: (number | null)[]): { worst: number; best: number } | null {
  const days = weekday.map((v, i) => ({ v, i })).filter((d): d is { v: number; i: number } => d.v !== null);
  if (days.length < 2) return null;
  const worst = days.reduce((a, b) => (b.v > a.v ? b : a)),
    best = days.reduce((a, b) => (b.v < a.v ? b : a));
  return worst.v === best.v ? null : { worst: worst.i, best: best.i };
}
export function latestMonth(u: Pick<SearchUnit, "recent">, lastMonth: string) {
  const m = u.recent.at(-1);
  return m && m[0] === lastMonth && m[1] >= LATEST_MONTH_MIN_RUNS && m[2] !== null
    ? { month: m[0], runs: m[1], avg: m[2] }
    : null;
}
