import { getArrivals, getFullStationName, getRoute, getTrainSlugMap, hasTrainStopsPair } from "./data";
import { tripQuery } from "./trip";
import type { ArrivalData } from "./arriveBy";

// Only send links that exist, and preselect stops only when the train page can resolve both.
export function arrivalData(slug: string, earlier = false): ArrivalData {
  const { routes, window, matched } = getArrivals();
  const r = getRoute(slug);
  const on = getFullStationName(r.from), off = getFullStationName(r.to);
  const links: ArrivalData["links"] = {};
  for (const [train] of routes[slug]) {
    const trainSlug = getTrainSlugMap().get(train);
    if (trainSlug) links[train] = [trainSlug, hasTrainStopsPair(train, on, off) ? tripQuery({ on, off }) : ""];
  }
  return { slug, month: window.lastMonth, rows: routes[slug], links, ...(earlier ? { matched: matched[slug] } : {}) };
}
