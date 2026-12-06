// Commuter allowance (Entfernungspauschale) rules for the /commuter-allowance/ pages. Client-safe: no data imports.
// Checked 6 Dec 2026 against § 9 Abs. 1 Satz 3 Nr. 4 and Abs. 2 EStG as amended by the Steueränderungsgesetz 2025
// (BGBl. 2025 I Nr. 363), § 9a EStG (Arbeitnehmer-Pauschbetrag) and § 32a EStG (2026 tariff). Notes, sources and the
// re-check routine: docs/notes/commuter-allowance.md.

export const CT_CHECKED = "2026-12-06";
/** Tax year the pages and the calculator are written for. */
export const CT_YEAR = 2026;
/** € per full kilometre of the one-way distance, per day travelled to work, from the first km (2026 on, permanent). */
export const CT_RATE = 0.38;
/** 2025: 30 ct for km 1-20, 38 ct from km 21. */
export const CT_2025 = { low: 0.3, high: 0.38, from: 21 } as const;
/** Yearly cap, except for the part travelled by one's own or a provided car. */
export const CT_CAP = 4500;
/** Arbeitnehmer-Pauschbetrag 2026: work costs every employee gets without proof. */
export const CT_FLAT = 1230;
/** No legal number of working days; 220 is a common middle value (230 is often quoted as accepted without questions; no official rule). */
export const CT_DAYS = 220;

const cents = (n: number) => Math.round(n * 100) / 100;

/** A number typed by hand, in German or English style: "2.000", "1,200", "1.200,50", "1,234.5", "32,5" and "32.5"
 * all read as meant. With both marks, the last one is the decimal mark. With one kind, it is a thousands mark when it
 * appears more than once or is followed by exactly three digits at the end (but "0,756" is a decimal), else the decimal
 * mark. `decimalOnly` (distances): the mark is always the decimal mark. Junk reads as 0. */
export function parseAmount(v: string, decimalOnly = false): number {
  const x = v.replace(/[^\d.,]/g, "");
  if (!x) return 0;
  const dot = x.lastIndexOf("."),
    comma = x.lastIndexOf(",");
  let norm: string;
  if (dot >= 0 && comma >= 0) {
    const i = Math.max(dot, comma);
    norm = x.slice(0, i).replace(/[.,]/g, "") + "." + x.slice(i + 1).replace(/[.,]/g, "");
  } else if (dot >= 0 || comma >= 0) {
    const mark = dot >= 0 ? "." : ",",
      parts = x.split(mark);
    const thousands =
      !decimalOnly && (parts.length > 2 || (parts[parts.length - 1].length === 3 && !/^0?$/.test(parts[0])));
    norm = thousands ? parts.join("") : parts.length > 2 ? parts[0] + "." + parts.slice(1).join("") : parts.join(".");
  } else norm = x;
  const n = Number(norm);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Allowance per day for a one-way distance; only full kilometres count. */
export function perDay(km: number, year: 2025 | 2026 = 2026): number {
  const k = Math.max(0, Math.floor(km));
  if (year === 2026) return cents(k * CT_RATE);
  const low = Math.min(k, CT_2025.from - 1);
  return cents(low * CT_2025.low + Math.max(0, k - (CT_2025.from - 1)) * CT_2025.high);
}

export interface CommuteResult {
  km: number;
  days: number;
  /** Allowance before the cap. */
  raw: number;
  /** Allowance after the €4,500 cap. */
  allowance: number;
  capped: boolean;
  /** What counts: the allowance, or the ticket costs when they are higher (§ 9 Abs. 2 Satz 2 EStG). */
  claim: number;
  usesTickets: boolean;
  /** Claim minus the €1,230 flat amount (negative: below it). */
  overFlat: number;
}

export function commute(km: number, days: number, tickets = 0, year: 2025 | 2026 = 2026): CommuteResult {
  const d = Math.max(0, Math.min(366, Math.round(days))),
    raw = cents(perDay(km, year) * d),
    allowance = Math.min(raw, CT_CAP),
    t = Math.max(0, tickets),
    usesTickets = t > allowance,
    claim = usesTickets ? cents(t) : allowance;
  return {
    km: Math.max(0, Math.floor(km)),
    days: d,
    raw,
    allowance,
    capped: raw > CT_CAP,
    claim,
    usesTickets,
    overFlat: cents(claim - CT_FLAT),
  };
}

/** Income tax for one person under the 2026 tariff (§ 32a EStG), whole euros. */
export function incomeTax2026(income: number): number {
  const x = Math.floor(Math.max(0, income));
  let tax: number;
  if (x <= 12348) tax = 0;
  else if (x <= 17799) {
    const y = (x - 12348) / 10000;
    tax = (914.51 * y + 1400) * y;
  } else if (x <= 69878) {
    const z = (x - 17799) / 10000;
    tax = (173.1 * z + 2397) * z + 1034.87;
  } else if (x <= 277825) tax = 0.42 * x - 11135.63;
  else tax = 0.45 * x - 19470.38;
  return Math.floor(tax);
}

/** Income tax saved by deducting `extra` from a taxable income (single person, no church tax or solidarity surcharge). */
export const taxBack = (income: number, extra: number) =>
  extra <= 0 ? 0 : incomeTax2026(income) - incomeTax2026(income - extra);

/** "€2,675" / "2.675 €" (whole euros) or "€12.16" / "12,16 €" with `digits` 2. */
export const euro = (n: number, lang: "en" | "de", digits = 0) =>
  new Intl.NumberFormat(lang === "de" ? "de-DE" : "en-IE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);

/** Home-office lump sum: € per day, at most per year (§ 4 Abs. 5 Satz 1 Nr. 6c EStG). */
export const CT_HOME_OFFICE = { day: 6, max: 1260 } as const;
/** Basic tax-free allowance 2026 (§ 32a EStG). */
export const CT_GFB = 12348;
