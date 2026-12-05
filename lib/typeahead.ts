export type TaTrain = [string, string, 0 | 1, number, number, string, string, string, avg?: number];
export type TaStation = [string, number[]];
export interface TaRaw {
  trains: TaTrain[];
  stations: TaStation[];
}

export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "a")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ß/g, "ss")
    .replace(/ø/g, "o")
    .replace(/å/g, "a")
    .replace(/æ/g, "ae")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const ALIASES: Record<string, string> = {
  cologne: "koln",
  cologne_: "koln",
  koeln: "koln",
  munich: "munchen",
  muenchen: "munchen",
  nuremberg: "nurnberg",
  nuremburg: "nurnberg",
  nuernberg: "nurnberg",
  hanover: "hannover",
  hannover: "hannover",
  vienna: "wien",
  wiener: "wien",
  zurich: "zurich",
  prague: "praha",
  prag: "praha",
  brussels: "bruxelles",
  brussel: "bruxelles",
  bruessel: "bruxelles",
  frankfurt: "frankfurt",
  ffm: "frankfurt",
  frankfurt_main: "frankfurt",
  hbf: "hbf",
  bahnhof: "hbf",
  hauptbahnhof: "hbf",
  central: "hbf",
  centraal: "hbf",
  centrale: "hbf",
  hlavni: "hbf",
  hl: "hbf",
  hb: "hbf",
  airport: "flughafen",
  dusseldorf: "dusseldorf",
  duesseldorf: "dusseldorf",
  hamburg: "hamburg",
  main: "main",
  kassel: "kassel",
  copenhagen: "kobenhavn",
  kopenhagen: "kobenhavn",
  copenhague: "kobenhavn",
  kobenhavns: "kobenhavn",
  warsaw: "warszawa",
  warschau: "warszawa",
  milan: "milano",
  mailand: "milano",
  venice: "venezia",
  venedig: "venezia",
  antwerp: "antwerpen",
  ostend: "oostende",
  cracow: "krakow",
  krakau: "krakow",
  zuid: "midi",
  liege: "liege",
  luik: "liege",
  luttich: "liege",
  luettich: "liege",
  arnheim: "arnhem",
  nimwegen: "nijmegen",
  hague: "haag",
  geneva: "geneve",
  genf: "geneve",
  lucerne: "luzern",
  florence: "firenze",
  florenz: "firenze",
  rome: "roma",
  rom: "roma",
  verona: "verona",
  breslau: "wroclaw",
  danzig: "gdansk",
  posen: "poznan",
  pilsen: "plzen",
  bratislava: "bratislava",
  pressburg: "bratislava",
  laibach: "ljubljana",
  agram: "zagreb",
  strassburg: "strasbourg",
  strasburg: "strasbourg",
  innsbrook: "innsbruck",
  salzbourg: "salzburg",
};

export function words(folded: string): string[] {
  return folded
    .split(" ")
    .filter(Boolean)
    .map((w) => ALIASES[w] ?? w.replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u"));
}

export interface TaTrainEntry {
  type: string;
  num: string;
  kind: 0 | 1;
  late: number;
  avg: number | null;
  measured: number;
  origin: string;
  dest: string;
  key: string;
  name: string;
  compact: string;
}
export interface TaStationEntry {
  name: string;
  words: string[];
  trains: number[];
  weight: number;
}
export interface TaIndex {
  trains: TaTrainEntry[];
  stations: TaStationEntry[];
}

export function buildIndex(raw: TaRaw): TaIndex {
  const trains = raw.trains.map(([type, num, kind, late, measured, origin, dest, key, avg]) => ({
    avg: avg ?? null,
    type,
    num,
    kind,
    late,
    measured,
    origin,
    dest,
    key,
    name: `${type} ${num}`,
    compact: `${type}${num}`.toLowerCase(),
  }));
  const stations = raw.stations.map(([name, ts]) => {
    const w = words(fold(name));
    return { name, words: w, trains: ts, weight: ts.length + (w.includes("hbf") ? 6 : 0) };
  });
  return { trains, stations };
}

export type Suggestion =
  { kind: "train" | "line"; train: TaTrainEntry } | { kind: "station"; station: TaStationEntry };
export interface Suggestions {
  trains: Suggestion[];
  lines: Suggestion[];
  stations: Suggestion[];
}

const MAX_EACH = 4;

export function matchWords(q: string[], name: string[]): boolean {
  const used = new Set<number>();
  return q.every((qw) => {
    const i = name.findIndex((nw, idx) => !used.has(idx) && nw.startsWith(qw));
    if (i < 0) return false;
    used.add(i);
    return true;
  });
}

export function suggest(index: TaIndex, input: string): Suggestions {
  const out: Suggestions = { trains: [], lines: [], stations: [] };
  const folded = fold(input);
  if (!folded) return out;
  const q = words(folded),
    compact = folded.replace(/\s+/g, ""),
    m = /^([a-z]*)(\d*)$/.exec(compact);
  if (m && (m[1] || m[2])) {
    const [, type, digits] = m;
    const hits = index.trains
      .filter(
        (t) =>
          (!type || t.type.toLowerCase().startsWith(type)) &&
          (!digits || t.num.toLowerCase().startsWith(digits)) &&
          (Boolean(digits) || type.length >= 2 || t.type.toLowerCase() === type),
      )
      .sort(
        (a, b) =>
          Number(b.compact === compact) - Number(a.compact === compact) ||
          Number(a.type.length === type.length) - Number(b.type.length === type.length) ||
          b.measured - a.measured,
      );
    for (const t of hits) {
      const bucket = t.kind === 0 ? out.trains : out.lines;
      if (bucket.length < MAX_EACH) bucket.push({ kind: t.kind === 0 ? "train" : "line", train: t });
    }
  }
  if (folded.length >= 2 && !/^\d/.test(folded)) {
    const first = (s: TaStationEntry) => Number(s.words[0]?.startsWith(q[0]) ?? false);
    for (const station of index.stations
      .filter((s) => matchWords(q, s.words))
      .sort((a, b) => first(b) - first(a) || b.weight - a.weight || a.name.localeCompare(b.name, "de"))
      .slice(0, MAX_EACH))
      out.stations.push({ kind: "station", station });
  }
  return out;
}

export const flatten = (s: Suggestions): Suggestion[] => [...s.trains, ...s.lines, ...s.stations];

export function findStation(index: TaIndex, input: string): TaStationEntry | null {
  const q = words(fold(input));
  if (!q.length) return null;
  const exact = index.stations.filter(
    (s) => s.words.length === q.length && s.words.every((w, i) => w === q[i]),
  );
  if (exact.length) return exact.sort((a, b) => b.weight - a.weight)[0];
  const starts = index.stations.filter((s) => matchWords(q, s.words));
  if (starts.length === 1) return starts[0];
  const hbf = starts.filter((s) => s.words.includes("hbf") && s.words[0] === q[0]);
  return hbf.length === 1 ? hbf[0] : null;
}

function distance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

export function didYouMean(names: string[], typed: string, limit = 3): string[] {
  const q = words(fold(typed));
  if (!q.length || q[0].length < 3) return [];
  const cap = q[0].length >= 7 ? 2 : 1;
  const scored: { name: string; d: number; hbf: number }[] = [];
  for (const name of names) {
    const w = words(fold(name));
    const d = w.length ? distance(q[0], w[0], cap) : cap + 1;
    if (d > 0 && d <= cap) scored.push({ name, d, hbf: w.includes("hbf") ? 0 : 1 });
  }
  return scored
    .sort((a, b) => a.d - b.d || a.hbf - b.hbf || a.name.length - b.name.length)
    .slice(0, limit)
    .map((s) => s.name);
}
