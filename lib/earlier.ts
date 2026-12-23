import type { DayGroup, Pattern } from "./arriveBy";

// Row indices followed by two series, weekdays and weekends. Each starts with
// the number of recent joint arrivals, then two delays per date (-1 = cancelled).
export type Pair = [first: number, second: number, week: number[], weekend: number[]];

export function compareEarlier(rows: Pattern[], pairs: Pair[], deadline: number, day: DayGroup) {
  const options = pairs.flatMap(([i, j, week, weekend]) => {
    const a = rows[i], b = rows[j];
    const first = Math.max(a[2], b[2]);
    const last = Math.min(a[2], b[2]) + 180;
    if (first > last) return [];
    const groups = day === "all" ? [week, weekend] : [day === "week" ? week : weekend];
    if (groups.reduce((n, g) => n + g[0], 0) < 3) return [];
    let completed = 0, total = 0;
    for (const g of groups) {
      for (let k = 1; k < g.length; k += 2) {
        total++;
        if (g[k] >= 0 && g[k + 1] >= 0) completed++;
      }
    }
    return completed < 20 ? [] : [{ a, b, groups, first, last, total }];
  });
  // Choose by schedule and sample size before looking at who made the deadline.
  const selected = options.filter(p => p.first <= deadline && deadline <= p.last)
    .sort((x, y) => y.b[1] - x.b[1] || y.a[1] - x.a[1] || y.total - x.total)[0];
  if (!selected) {
    const before = Math.max(...options.map(p => p.last).filter(m => m < deadline && m < 1440));
    const after = Math.min(...options.map(p => p.first).filter(m => m > deadline));
    return { nearby: [before, after].filter(Number.isFinite), result: null };
  }

  const { a, b, groups, total } = selected;
  let both = 0, onlyA = 0, onlyB = 0, cancelledA = 0, cancelledB = 0;
  for (const g of groups) {
    for (let k = 1; k < g.length; k += 2) {
      const x = g[k], y = g[k + 1];
      if (x < 0) cancelledA++;
      if (y < 0) cancelledB++;
      const early = x >= 0 && a[2] + x <= deadline;
      const late = y >= 0 && b[2] + y <= deadline;
      if (early && late) both++;
      else if (early) onlyA++;
      else if (late) onlyB++;
    }
  }
  const service = ([train, departure, arrival]: Pattern, hit: number, cancelled: number) =>
    ({ train, departure, arrival, total, hit, cancelled, rate: 100 * hit / total });
  return { nearby: [], result: { total, onlyA, onlyB,
    services: [service(a, both + onlyA, cancelledA), service(b, both + onlyB, cancelledB)] } };
}
