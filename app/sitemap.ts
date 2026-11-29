import type { MetadataRoute } from "next";
import { getAllTrainSlugs, getRoutes, getStats, getUnitSlugs } from "@/lib/data";
import { getMonthSlugs } from "@/lib/months";
import { getAllStationSlugs } from "@/lib/stations";
import { LANGS, route, type Lang, type RouteKey } from "@/lib/i18n";
import { absoluteUrl, unitHref } from "@/lib/site";

export const dynamic = "force-static";

const PAGES: RouteKey[] = ["home", "change", "ranking", "routes", "network", "method", "recap", "compensation"];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = getStats().generatedAt;
  const entry = (path: (l: Lang) => string) =>
    LANGS.map((l) => ({
      url: absoluteUrl(path(l)),
      lastModified,
      alternates: { languages: { en: absoluteUrl(path("en")), de: absoluteUrl(path("de")) } },
    }));
  return [
    ...PAGES.flatMap((key) => entry((l) => route(l, key))),
    ...getMonthSlugs().flatMap((slug) => entry((l) => route(l, "month", slug))),
    ...getAllStationSlugs().flatMap((slug) => entry((l) => route(l, "station", slug))),
    ...getRoutes().routes.flatMap((r) => entry((l) => route(l, "route", r.slug))),
    ...getAllTrainSlugs().flatMap((slug) => entry((l) => unitHref({ category: "longDistance", slug }, l))),
    ...getUnitSlugs("regional").flatMap((slug) => entry((l) => unitHref({ category: "regional", slug }, l))),
  ];
}
