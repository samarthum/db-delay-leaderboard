import type { MetadataRoute } from "next";
import { CLAIM_FORM_SLUG, COMP_GUIDES } from "@/lib/compGuides";
import { getCommuteSlugs } from "@/lib/commute";
import { getCrossBorderRoutes } from "@/lib/crossBorderRoutes";
import { getArrivals, getAllTrainSlugs, getLast7AsOf, getRoutes, getStats, getUnitSlugs } from "@/lib/data";
import { getMonthSlugs } from "@/lib/months";
import { getAllStationSlugs } from "@/lib/stations";
import { LANGS, route, type Lang, type RouteKey } from "@/lib/i18n";
import { absoluteUrl, unitHref } from "@/lib/site";
import { supportsCommute } from "@/lib/commuteRoutes";

export const dynamic = "force-static";

const FRESH_PAGES: RouteKey[] = ["home", "ranking", "routes", "trains"];
const ARCHIVE_PAGES: RouteKey[] = [
  "change",
  "transfer",
  "alarm",
  "work",
  "arrive",
  "earlier",
  "network",
  "method",
  "recap",
  "months",
  "compensation",
  "dticket",
  "flixtrain",
  "commute",
];

export default function sitemap(): MetadataRoute.Sitemap {
  const archiveDate = getStats().generatedAt;
  const freshDate = getLast7AsOf() ?? archiveDate;
  // These pages acquired setup controls or links to alerts and commute plans.
  // Keep the content change date until newer timetable data supersedes it.
  const release = "2026-12-15";
  const updated = (date: string) => date > release ? date : release;
  // First export containing dated train history and the commute example.
  const firstPaint = (date: string) => date > "2026-12-17" ? date : "2026-12-17";
  // Timetable and arrival controls first appeared on these pages on 22 Dec.
  const timetable = (date: string) => date > "2026-12-22" ? date : "2026-12-22";
  const comparison = archiveDate > "2026-12-22" ? archiveDate : "2026-12-22";
  const entry = (path: (l: Lang) => string, lastModified = archiveDate) =>
    LANGS.map((l) => ({
      url: absoluteUrl(path(l)),
      lastModified,
      alternates: {
        languages: {
          en: absoluteUrl(path("en")),
          de: absoluteUrl(path("de")),
          "x-default": absoluteUrl(path("en")),
        },
      },
    }));
  return [
    ...FRESH_PAGES.flatMap((key) => entry((l) => route(l, key), key === "home" || key === "trains" ? timetable(freshDate) : freshDate)),
    ...ARCHIVE_PAGES.flatMap((key) => entry((l) => route(l, key), key === "work" ? firstPaint(archiveDate)
      : key === "earlier" || key === "arrive" ? comparison : ["alarm","change"].includes(key) ? updated(archiveDate) : archiveDate)),
    ...COMP_GUIDES.flatMap((g) => entry((l) => route(l, "compensation", g.slug[l]), archiveDate)),
    ...entry((l) => route(l, "compensation", CLAIM_FORM_SLUG[l]), archiveDate),
    ...entry((l) => route(l, "dticket", "ice-ic"), archiveDate),
    ...getCommuteSlugs().flatMap((slug) => entry((l) => route(l, "commute", slug), archiveDate)),
    ...getMonthSlugs().flatMap((slug) => entry((l) => route(l, "month", slug), archiveDate)),
    ...getAllStationSlugs().flatMap((slug) => entry((l) => route(l, "station", slug), timetable(freshDate))),
    ...getRoutes().routes.flatMap((r) => entry((l) => route(l, "route", r.slug), getArrivals().matched[r.slug] ? comparison : supportsCommute(r) ? updated(archiveDate) : archiveDate)),
    ...getCrossBorderRoutes().flatMap((r) => entry((l) => route(l, "route", r.slug), freshDate)),
    ...getAllTrainSlugs().flatMap((slug) => entry((l) => unitHref({ category: "longDistance", slug }, l), timetable(freshDate))),
    ...getUnitSlugs("regional").flatMap((slug) => entry((l) => unitHref({ category: "regional", slug }, l), archiveDate)),
  ];
}
