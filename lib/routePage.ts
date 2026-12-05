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
