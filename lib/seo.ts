import type { Metadata } from "next";
import type { UnitSummary } from "./types";
import { getCompensation, getRoutes, getStats, hasLiveRoute, hasLiveTrain, isForeignStation } from "./data";
import { canUseDestHeadline, getAbroadDestHistory } from "./abroad";
import { fmt1, fmtInt, fmtMin, fmtPct, fmtShare1, monthLong, spanLabel } from "./format";
import { OG_LOCALE, otherLangPath, route, type Lang } from "./i18n";
import { OG_SIZE, SITE_NAME, absoluteUrl, monthImagePath, ogImagePath, routeImagePath, unitHref } from "./site";
import type { RouteEntry } from "./types";
import type { MonthReport } from "./months";
import type { StationPageData } from "./stations";
import type { CrossBorderRoute } from "./crossBorderRoutes";
import { makeT, type Key } from "./t";
import { getCompGuideById, type CompGuideId } from "./compGuides";
import { shortStation } from "./routeSlug";
import { shownOrigin } from "./origins";
import { unitName, type SearchUnit } from "./searchCore";

function windowSpan(lang: Lang): string {
  const w = getStats().window;
  return spanLabel(w.firstMonth, w.lastMonth, lang);
}

function routeOf(t: UnitSummary): string {
  return `${shortStation(t.origin)} ${t.category === "longDistance" ? "→" : "↔"} ${shortStation(t.dest)}`;
}

/** "No. 3 of Germany's most delayed regional lines." or "" when unranked. */
export function rankSentence(t: UnitSummary, lang: Lang = "en"): string {
  const tr = makeT(lang);
  const ld = t.category === "longDistance";
  if (t.rank.minutes === 1) return tr("seo.rank.first", { what: tr(ld ? "seo.what.longDistance" : "seo.what.regional") });
  const plural = tr(ld ? "seo.what.longDistancePlural" : "seo.what.regionalPlural");
  if (t.rank.minutes !== null) return tr("seo.rank.nth", { n: t.rank.minutes, what: plural });
  if (t.rank.percent !== null) return tr("seo.rank.pct", { n: t.rank.percent, what: plural });
  return "";
}

function pageMetadata(p: {
  lang: Lang;
  title: Metadata["title"];
  socialTitle: string;
  description: string;
  path: string;
  image: string;
  /** Full path of the image when it is not one of the month's cards (route pictures live elsewhere). */
  imagePath?: string;
  imageAlt: string;
  /** Pages that stay reachable but should not appear in search results. */
  noindex?: boolean;
}): Metadata {
  const url = absoluteUrl(p.path);
  const other = otherLangPath(p.path);
  const en = p.lang === "en" ? p.path : other.path;
  const de = p.lang === "de" ? p.path : other.path;
  const image = {
    url: absoluteUrl(p.imagePath ?? ogImagePath(getStats().window.lastMonth, p.image, p.lang)),
    width: OG_SIZE.width,
    height: OG_SIZE.height,
    alt: p.imageAlt,
  };
  return {
    title: p.title,
    description: p.description,
    ...(p.noindex ? { robots: { index: false, follow: true } } : {}),
    alternates: {
      canonical: url,
      languages: { en: absoluteUrl(en), de: absoluteUrl(de), "x-default": absoluteUrl(en) },
    },
    openGraph: {
      title: p.socialTitle,
      description: p.description,
      url,
      siteName: SITE_NAME,
      type: "website",
      locale: OG_LOCALE[p.lang],
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: p.socialTitle,
      description: p.description,
      images: [image.url],
    },
  };
}

/** The 15-minute share of the whole window, the number the home page opens with. */
export function networkLate(): { pct: number; trips: number } {
  const ld = getStats().recap.longDistance;
  return { pct: ld.latePct, trips: ld.measured };
}

export function homeMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  const { pct, trips } = networkLate();
  const title = t("seo.home.title");
  return pageMetadata({
    lang,
    title: { absolute: title },
    socialTitle: title,
    description: t("seo.home.desc", { pct: fmtShare1(pct, lang), trips: fmtInt(trips, lang), span: windowSpan(lang) }),
    path: route(lang, "home"),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(pct, lang), span: windowSpan(lang) }),
  });
}

export function rankingMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  const { window: w, rankings } = getStats();
  const top = rankings.longDistance.minutes[0];
  const title = t("seo.ranking.title", { year: w.lastMonth.slice(0, 4) });
  return pageMetadata({
    lang,
    title: { absolute: title.length > 62 ? title : `${title} · ${SITE_NAME}` },
    socialTitle: title,
    description: t("seo.ranking.desc", { span: windowSpan(lang), train: top.name, avg: fmt1(top.minutes.avg, lang) }),
    path: route(lang, "ranking"),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span: windowSpan(lang) }),
  });
}

export function networkMetadata(lang: Lang, stationCount: number): Metadata {
  const t = makeT(lang);
  const title = t("seo.network.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.network.desc", { n: fmtInt(stationCount, lang), span: windowSpan(lang) }),
    path: route(lang, "network"),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span: windowSpan(lang) }),
  });
}

export function methodMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  const title = t("seo.method.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.method.desc"),
    path: route(lang, "method"),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span: windowSpan(lang) }),
  });
}

export function unitMetadata(u: UnitSummary & { histogram?: { lo: number | null; share: number }[] }, lang: Lang, latePct: number): Metadata {
  const t = makeT(lang);
  const rank = rankSentence(u, lang);
  const avgWhole = fmtInt(Math.max(0, Math.round(u.minutes.avg)), lang);
  // Two regional lines can share a name (RE 1), so a line's title carries its route.
  const titleKey = u.category === "regional" ? "seo.line.title" : hasLiveTrain(u.name) ? "seo.unit.titleLive" : "seo.unit.title";
  const title = t(titleKey, { name: u.name, route: routeOf(u), avg: avgWhole });
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    // A trip too short for a % figure has no "x% of the trip time": the sentence goes without it.
    // Live trains lead with today (searches are "ICE 614 heute"); a ranked train keeps its rank sentence instead.
    description: t(!rank && u.category !== "regional" && hasLiveTrain(u.name) ? "seo.unit.descLive" : u.percent.avg === null ? "seo.unit.descNoPct" : "seo.unit.desc", {
      rank: rank ? `${rank} ` : "",
      name: u.name,
      route: routeOf(u),
      avg: fmt1(u.minutes.avg, lang),
      rel: u.percent.avg === null ? "" : fmtPct(u.percent.avg, lang),
      span: windowSpan(lang),
      n: fmtInt(u.measured, lang),
    }),
    path: unitHref(u, lang),
    image: u.slug,
    imageAlt: t(u.percent.avg === null ? "seo.unit.altNoPct" : "seo.unit.alt", { name: u.name, route: routeOf(u), avg: fmtMin(u.minutes.avg), rel: u.percent.avg === null ? "" : fmtPct(u.percent.avg, lang) }),
  });
}

export function searchTrainMetadata(u: SearchUnit, slug: string, lang: Lang): Metadata {
  const t = makeT(lang);
  const name = unitName(u);
  const abroadDest = isForeignStation(u.dest) ? getAbroadDestHistory(name, u.dest) : null;
  const swap = abroadDest !== null && canUseDestHeadline(abroadDest, u);
  const avg = swap ? abroadDest.avg : u.avg;
  const measured = swap ? abroadDest.measured : u.measured;
  const avgWhole = fmtInt(Math.max(0, Math.round(avg)), lang);
  const titleKey = hasLiveTrain(name) ? "seo.unit.titleLive" : "seo.unit.title";
  const title = t(titleKey, { name, avg: avgWhole });
  const routeStr = `${shortStation(shownOrigin(name, u.origin))} → ${shortStation(u.dest)}`;
  const span = swap ? spanLabel(abroadDest.firstMonth, abroadDest.lastMonth, lang) : windowSpan(lang);
  const description =
    avg < 0
      ? t("seo.unit.descEarly", { name, route: routeStr, avg: fmt1(-avg, lang), span, n: fmtInt(measured, lang) })
      : t(hasLiveTrain(name) ? "seo.unit.descLive" : "seo.unit.descNoPct", { rank: "", name, route: routeStr, avg: fmt1(avg, lang), span, n: fmtInt(measured, lang) });
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description,
    path: route(lang, "train", slug),
    // Non-ranked trains do not draw their own OG card at build time: reuse the site card with matching alt text.
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span }),
  });
}

export function monthMetadata(r: MonthReport, lang: Lang): Metadata {
  const t = makeT(lang);
  const label = monthLong(r.month, lang);
  const avgWhole = fmtInt(Math.max(0, Math.round(r.longDistance.avgDelayMin)), lang);
  const title = t("seo.month.title", { month: label, avg: avgWhole });
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.month.desc", {
      month: label,
      avg: fmt1(r.longDistance.avgDelayMin, lang),
      canc: fmtShare1(r.longDistance.fullCancelPct, lang),
      runs: fmtInt(r.longDistance.runs, lang),
    }),
    path: route(lang, "month", r.month),
    image: "month",
    imagePath: monthImagePath(r.month, "month", lang),
    imageAlt: t("seo.month.alt", { month: label, avg: fmt1(r.longDistance.avgDelayMin, lang) }),
  });
}

export function stationMetadata(st: StationPageData, lang: Lang): Metadata {
  const t = makeT(lang);
  const span = windowSpan(lang);
  const avgWhole = fmtInt(Math.max(0, Math.round(st.avg)), lang);
  const title = t(st.hasLive ? "seo.station.titleLive" : "seo.station.title", { name: st.name, avg: avgWhole });
  const routesCount = st.fromRoutes.length + st.toRoutes.length;
  return pageMetadata({
    lang,
    title: { absolute: title.length > 62 ? title : `${title} · ${SITE_NAME}` },
    socialTitle: title,
    description: t(st.hasLive ? "seo.station.descLive" : "seo.station.desc", {
      name: st.name,
      avg: fmt1(st.avg, lang),
      arrivals: fmtInt(st.arrivals, lang),
      routes: fmtInt(routesCount, lang),
      span,
    }),
    path: route(lang, "station", st.slug),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span }),
  });
}

export function recapMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  const { recap, window: w } = getStats();
  const ld = recap.longDistance;
  const span = spanLabel(w.firstMonth, w.lastMonth, lang);
  const title = t("seo.recap.title", { span, avg: fmt1(ld.avgDelayMin, lang) });
  return pageMetadata({
    lang,
    title: { absolute: title.length > 62 ? title : `${title} · ${SITE_NAME}` },
    socialTitle: title,
    description: t("seo.recap.desc", {
      avg: fmt1(ld.avgDelayMin, lang),
      late: fmtShare1(ld.latePct, lang),
      late60: fmtShare1(ld.late60Pct, lang),
      canc: fmtShare1(ld.cancelledPct, lang),
      n: fmtInt(ld.measured, lang),
      span,
    }),
    path: route(lang, "recap"),
    image: "recap",
    imageAlt: t("seo.recap.alt", { span, avg: fmt1(ld.avgDelayMin, lang), late: fmtShare1(ld.latePct, lang) }),
  });
}

export function routeMetadata(r: RouteEntry, lang: Lang): Metadata {
  const t = makeT(lang);
  const span = windowSpan(lang);
  const avgWhole = fmtInt(Math.max(0, Math.round(r.avg)), lang);
  const vars = { from: r.from, to: r.to, avg: avgWhole, pct: fmtShare1(r.late, lang), pct6: fmtShare1(r.late6, lang), span };
  const title = t(hasLiveRoute(r.from, r.to) ? "seo.route.titleLive" : "seo.route.title", vars);
  return pageMetadata({
    lang,
    title: { absolute: title.length > 62 ? title : `${title} · ${SITE_NAME}` },
    socialTitle: title,
    description: t("seo.route.desc", { ...vars, avg: fmt1(r.avg, lang) }),
    path: route(lang, "route", r.slug),
    image: "home",
    imagePath: routeImagePath(getStats().window.lastMonth, r.slug, lang),
    imageAlt: t("seo.route.alt", vars),
  });
}

export function routesMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  const data = getRoutes();
  const worst = data.routes.filter((r) => r.rank !== null).sort((a, b) => b.avg - a.avg)[0];
  const span = windowSpan(lang);
  const title = t("seo.routes.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.routes.desc", { n: data.leagueSize, from: worst?.from ?? "", to: worst?.to ?? "", avg: worst ? fmt1(worst.avg, lang) : "", span }),
    path: route(lang, "routes"),
    image: "home",
    imagePath: routeImagePath(getStats().window.lastMonth, "ranking", lang),
    imageAlt: t("seo.routes.alt", { span }),
  });
}

export function changeMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  const title = t("seo.change.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.change.desc", { span: windowSpan(lang) }),
    path: route(lang, "change"),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span: windowSpan(lang) }),
  });
}

export function compensationMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  const c = getCompensation();
  const title = t("seo.comp.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.comp.desc", { pct: fmtShare1(c.network.p60, lang), span: windowSpan(lang) }),
    path: route(lang, "compensation"),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span: windowSpan(lang) }),
  });
}

export function compGuideMetadata(id: CompGuideId, lang: Lang): Metadata {
  const t = makeT(lang);
  const g = getCompGuideById(id);
  const title = t(`${g.prefix}.seoTitle` as Key);
  return pageMetadata({
    lang,
    title: { absolute: title.length > 62 ? title : `${title} · ${SITE_NAME}` },
    socialTitle: title,
    description: t(`${g.prefix}.seoDesc` as Key),
    path: route(lang, "compensation", g.slug[lang]),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span: windowSpan(lang) }),
  });
}

export function crossBorderRouteMetadata(r: CrossBorderRoute, lang: Lang): Metadata {
  const t = makeT(lang);
  const span = r.sourceSpan ? spanLabel(r.sourceSpan.firstMonth, r.sourceSpan.lastMonth, lang) : windowSpan(lang);
  const hasHist = r.avg !== null && r.late !== null;
  const avgWhole = hasHist ? fmtInt(Math.max(0, Math.round(r.avg!)), lang) : "";
  const title = hasHist
    ? t("cb.title", { from: r.from, to: r.to, avg: avgWhole })
    : t("cb.titleNoHist", { from: r.from, to: r.to, n: r.trains.length });
  const description = hasHist
    ? t("cb.desc", { from: r.from, to: r.to, n: r.trains.length, avg: fmt1(r.avg!, lang), pct: fmtShare1(r.late!, lang), span })
    : t("cb.descNoHist", { from: r.from, to: r.to, n: r.trains.length });
  return pageMetadata({
    lang,
    title: { absolute: title.length > 62 ? title : `${title} · ${SITE_NAME}` },
    socialTitle: title,
    description,
    path: route(lang, "route", r.slug),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span }),
  });
}

export function trainsIndexMetadata(count: number, lang: Lang): Metadata {
  const t = makeT(lang);
  const span = windowSpan(lang);
  const n = fmtInt(count, lang);
  const title = t("seo.trains.title", { n });
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.trains.desc", { n, span }),
    path: route(lang, "trains"),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span }),
  });
}

export function monthsIndexMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  const span = windowSpan(lang);
  const title = t("seo.months.title", { span });
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.months.desc", { span }),
    path: route(lang, "months"),
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span }),
  });
}

export function moreMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  const title = t("seo.more.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.more.desc"),
    path: route(lang, "more"),
    noindex: true,
    image: "home",
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span: windowSpan(lang) }),
  });
}
