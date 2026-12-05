import type { RouteQuery, StopsIndex } from "./routeSearch";
import type { RouteTable } from "./searchClient";
import { routeSlug } from "./routeSlug";

export function pageFor(idx: StopsIndex, q: RouteQuery, table: RouteTable): string | null {
  if (!q.to.length || !q.from.length) return null;
  const slug = routeSlug(idx.raw.stations[q.from[0]], idx.raw.stations[q.to[0]]);
  return table[slug] ? slug : null;
}

export function timeParam(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function parseTimeParam(value: string | null): number | null {
  const m = value ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Forgiving 24-hour time parser for direct input ("14:30", "1430", "14.30", "8:15", "815"). */
export function parseTimeInput(value: string | null): number | null {
  if (!value) return null;
  const s = value.trim();
  const sep = /^(\d{1,2})[:.](\d{2})$/.exec(s);
  if (sep) {
    const h = Number(sep[1]),
      m = Number(sep[2]);
    return h >= 0 && h <= 23 && m >= 0 && m <= 59 ? h * 60 + m : null;
  }
  const digits = /^(\d{3,4})$/.exec(s);
  if (digits) {
    const raw = digits[1].padStart(4, "0"),
      h = Number(raw.slice(0, 2)),
      m = Number(raw.slice(2, 4));
    return h >= 0 && h <= 23 && m >= 0 && m <= 59 ? h * 60 + m : null;
  }
  return null;
}

/** True once the typed text is a whole time ("14:30", "8.15", "1430"), not a prefix of a longer one ("143"). */
export function isCompleteTime(value: string): boolean {
  return /^\d{1,2}[:.]\d{2}$|^\d{4}$/.test(value.trim()) && parseTimeInput(value) !== null;
}
