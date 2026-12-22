import { getArrivals, getRoutes } from "./data";
import { compareEarlier } from "./earlier";
import { timeParam } from "./routePage";

// One preset per direction. Stay with the 10:00 weekday study where possible,
// otherwise open at the nearest arrival window with enough shared dates.
export function earlierPreset(slug: string) {
  const { routes, matched } = getArrivals();
  if (!matched[slug]) return null;
  for (const day of ["week", "all"] as const) {
    const { result, nearby } = compareEarlier(routes[slug], matched[slug], 600, day);
    if (!result && !nearby.length) continue;
    const time = result ? 600 : nearby.sort((a, b) => Math.abs(a - 600) - Math.abs(b - 600))[0];
    return { day, time: timeParam(time) };
  }
  return null;
}

export function earlierStudy() {
  const { routes, matched } = getArrivals();
  return getRoutes().routes.flatMap(({ slug, from, to }) => {
    const { result } = compareEarlier(routes[slug], matched[slug] ?? [], 600, "week");
    return result ? [{ slug, from, to, ...result }] : [];
  });
}
