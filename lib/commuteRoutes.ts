import { getArrivals, getRoutes, hasLiveRoute } from "./data";
import { NO_LONG_STATIONS } from "./stations";

export function supportsCommute(r: {from:string; to:string; slug:string}) {
  return !!getArrivals().routes[r.slug] && hasLiveRoute(r.from, r.to)
    && !NO_LONG_STATIONS.has(r.from) && !NO_LONG_STATIONS.has(r.to);
}

export const commuteRoutes = () => getRoutes().routes.filter(supportsCommute)
  .map(({ slug, from, to }) => ({ slug, from, to }))
  .sort((a,b) => a.from.localeCompare(b.from, "de") || a.to.localeCompare(b.to, "de"));
