// Per planned arrival day group: known outcomes, cancellations, recent arrivals,
// then [minutes late, count] pairs. Early arrivals share bucket zero.
type Sample = [number, number, number, ...number[]];
export type Pattern = [train: string, dep: number, arr: number, week: Sample, weekend: Sample];
export type DayGroup = "all" | "week" | "weekend";
export type ArrivalRoute = { slug: string; from: string; to: string; commute?: boolean; paired?: boolean };
export type ArrivalData = {
  slug: string;
  month: string;
  rows: Pattern[];
  matched?: import("./earlier").Pair[];
  links: Record<string, [slug: string, trip: string]>;
};

function reached(sample: Sample, spare: number) {
  let total = 0;
  for (let i = 3; i < sample.length && sample[i] <= spare; i += 2) total += sample[i + 1];
  return total;
}

function qualified(week: Sample, weekend: Sample, day: DayGroup) {
  const groups = day === "all" ? [week, weekend] : [day === "week" ? week : weekend];
  const sum = (index: number) => groups.reduce((s, g) => s + g[index], 0);
  const total = sum(0), cancelled = sum(1);
  return total - cancelled >= 20 && sum(2) >= 3 ? { groups, total, cancelled } : null;
}

// Offer the closest eligible timetable on each side of an empty window, without
// moving a visitor's deadline unless they explicitly choose one of the times.
export function nearbyTimes(rows: Pattern[], deadline: number, day: DayGroup) {
  const times = rows.filter(r => qualified(r[3], r[4], day)).map(r => r[2]);
  const earlier = Math.max(...times.filter(m => m < deadline));
  const later = Math.min(...times.filter(m => m > deadline));
  return [earlier, later].filter(Number.isFinite);
}

export function compareArrivals(rows: Pattern[], deadline: number, day: DayGroup, reliable: boolean, previousDay = day) {
  return rows.flatMap(([train, dep, arr, week, weekend]) => {
    // All times are local wall-clock minutes. Place the service on the deadline's
    // timeline before comparing, including a previous-day departure or arrival.
    const spare = (deadline - arr + 1440) % 1440;
    if (spare > 180) return [];
    const sample = qualified(week, weekend, deadline < spare ? previousDay : day);
    if (!sample) return [];
    const { groups, total, cancelled } = sample;
    const hit = groups.reduce((s, g) => s + reached(g, spare), 0);
    const arrival = deadline - spare;
    const departure = arrival - ((arr - dep + 1440) % 1440);
    return [{ train, departure, arrival, total, hit, cancelled, rate: 100 * hit / total }];
  }).sort((a, b) => (reliable ? b.rate - a.rate : 0) || b.departure - a.departure ||
    b.rate - a.rate || b.total - a.total || a.train.localeCompare(b.train, "de"));
}
