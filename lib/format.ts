import type { Lang } from "./i18n";

const MONTHS: Record<Lang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  de: ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."],
};
const MONTHS_LONG: Record<Lang, string[]> = {
  en: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
  de: [
    "Januar",
    "Februar",
    "März",
    "April",
    "Mai",
    "Juni",
    "Juli",
    "August",
    "September",
    "Oktober",
    "November",
    "Dezember",
  ],
};
const NBSP = "\u00a0";

export const monthShort = (month: string, lang: Lang = "en") => MONTHS[lang][Number(month.slice(5, 7)) - 1];
export const monthLabel = (month: string, lang: Lang = "en") =>
  `${monthShort(month, lang)} ${month.slice(0, 4)}`;
export const monthLong = (month: string, lang: Lang = "en") =>
  `${MONTHS_LONG[lang][Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export const spanLabel = (first: string, last: string, lang: Lang = "en") =>
  `${monthLabel(first, lang)} ${lang === "de" ? "bis" : "to"} ${monthLabel(last, lang)}`;

export const fmtInt = (n: number, lang: Lang = "en") => {
  const g = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, lang === "de" ? "." : ",");
  return n < 0 ? `−${g}` : g;
};
export const fmtMin = (n: number) => String(Math.round(n));
export const NO_FIGURE = "\u2013";
export const orDash = <T>(v: T | null, f: (v: T) => string) => (v === null ? NO_FIGURE : f(v));
export const fmt1 = (n: number, lang: Lang = "en") => n.toFixed(1).replace(".", lang === "de" ? "," : ".");
export const pctSign = (lang: Lang = "en") => (lang === "de" ? `${NBSP}%` : "%");
export const fmtShare1 = (n: number, lang: Lang = "en") => `${fmt1(n, lang)}${pctSign(lang)}`;
export const fmtShare = (n: number, lang: Lang = "en") =>
  `${n < 1 && n > 0 ? fmt1(n, lang) : String(Math.round(n))}${pctSign(lang)}`;
export const fmtPct = (n: number, lang: Lang = "en") => {
  const r = Math.round(n);
  return `${r >= 0 ? "+" : "−"}${Math.abs(r)}${pctSign(lang)}`;
};
export const fmtSigned1 = (n: number, lang: Lang = "en") =>
  n < 0 ? `−${fmt1(Math.abs(n), lang)}` : fmt1(n, lang);
export const fmtStat = (n: number, lang: Lang = "en") =>
  Number.isInteger(n) ? String(n).replace("-", "−") : fmtSigned1(n, lang);

export function fmtDuration(minutes: number, lang: Lang = "en"): string {
  const m = Math.round(minutes),
    [h1, m1] = lang === "de" ? ["Std.", "Min."] : ["h", "min"];
  if (m < 60) return `${m}${NBSP}${m1}`;
  const h = Math.floor(m / 60),
    rest = m % 60;
  return rest ? `${h}${NBSP}${h1} ${rest}${NBSP}${m1}` : `${h}${NBSP}${h1}`;
}

const DE_COUNT = ["", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn"];
const DE_ORD = [
  "",
  "",
  "zweite",
  "dritte",
  "vierte",
  "fünfte",
  "sechste",
  "siebte",
  "achte",
  "neunte",
  "zehnte",
];

export function fractionText(n: number, d: number, lang: Lang = "en"): string {
  if (lang === "en") return `${n} in ${d} trips`;
  return n === 1
    ? d === 2
      ? "jede zweite Fahrt"
      : `jede ${DE_ORD[d]} Fahrt`
    : `${DE_COUNT[n]} von ${DE_COUNT[d]} Fahrten`;
}

export function fmtDate(iso: string, lang: Lang = "en"): string {
  const [y, mo, d] = iso.slice(0, 10).split("-"),
    m = monthShort(`${y}-${mo}`, lang);
  return lang === "de" ? `${Number(d)}.${NBSP}${m} ${y}` : `${Number(d)} ${m} ${y}`;
}

export function simpleFraction(percent: number): [number, number] | null {
  const p = percent / 100;
  if (p < 0.08 || p > 0.92) return null;
  let best: [number, number] | null = null,
    err = 0.025;
  for (let d = 2; d <= 10; d++)
    for (let n = 1; n < d; n++) {
      const e = Math.abs(n / d - p);
      if (e < err - 1e-9) {
        err = e;
        best = [n, d];
      }
    }
  if (!best) return null;
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const k = gcd(best[0], best[1]);
  return [best[0] / k, best[1] / k];
}
