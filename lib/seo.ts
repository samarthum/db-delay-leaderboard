import type { Metadata } from "next";
import type { RouteEntry, UnitSummary } from "./types";
import {
  recentPlan,
  type ScheduledTrain,
  getCompensation,
  getFlixHub,
  getFlixTrains,
  getRoutes,
  getStats,
  hasLiveRoute,
  hasLiveTrain,
  isForeignStation,
} from "./data";
import { canUseDestHeadline, getAbroadDestHistory } from "./abroad";
import { fmt1, fmtInt, fmtMin, fmtPct, fmtShare1, monthLong, spanLabel } from "./format";
import { OG_LOCALE, otherLangPath, route, type Lang } from "./i18n";
import {
  OG_SIZE,
  SITE_NAME,
  absoluteUrl,
  monthImagePath,
  ogImagePath,
  routeImagePath,
  unitHref,
} from "./site";
import type { MonthReport } from "./months";
import type { StationPageData } from "./stations";
import type { CrossBorderRoute } from "./crossBorderRoutes";
import { activeSections, dtNextPrice, dtPriceNow, dtToday, fmtEuro, sectionLabel } from "./dticket";
import { getCommuteRoutes, type CommuteRoute } from "./commute";
import { CT_CAP, CT_DAYS, CT_FLAT, commute, euro, perDay } from "./commuteTax";
import { makeT, type Key } from "./t";
import { makePrivacyT } from "./dict/privacy";
import { CLAIM_FORM_SLUG, getCompGuideById, type CompGuideId } from "./compGuides";
import { makeClaimT } from "./dict/claim";
import { shortStation } from "./routeSlug";
import { shownOrigin } from "./origins";
import { unitName, type SearchUnit } from "./searchCore";
import { brandedTrainName } from "./flixtrain";
import { todayTitleGroup } from "./trainSearchTest";
import { retiredLead, retiredTitle, type RetiredEntry, type RetiredKind } from "./retired";

const windowSpan = (lang: Lang) => {
  const w = getStats().window;
  return spanLabel(w.firstMonth, w.lastMonth, lang);
};
const routeOf = (t: UnitSummary) =>
  `${shortStation(t.origin)} ${t.category === "longDistance" ? "→" : "↔"} ${shortStation(t.dest)}`;
const absTitle = (title: string): Metadata["title"] => ({
  absolute: title.length > 62 ? title : `${title} · ${SITE_NAME}`,
});

export function rankSentence(t: UnitSummary, lang: Lang = "en"): string {
  const tr = makeT(lang),
    ld = t.category === "longDistance",
    plural = tr(ld ? "seo.what.longDistancePlural" : "seo.what.regionalPlural");
  if (t.rank.minutes === 1)
    return tr("seo.rank.first", { what: tr(ld ? "seo.what.longDistance" : "seo.what.regional") });
  if (t.rank.minutes !== null) return tr("seo.rank.nth", { n: t.rank.minutes, what: plural });
  if (t.rank.percent !== null) return tr("seo.rank.pct", { n: t.rank.percent, what: plural });
  return "";
}

export function networkLate() {
  const ld = getStats().recap.longDistance;
  return { pct: ld.latePct, trips: ld.measured };
}

function pageMetadata(p: {
  lang: Lang;
  title: Metadata["title"];
  socialTitle: string;
  description: string;
  path: string;
  image?: string;
  imagePath?: string;
  imageAlt?: string;
  noindex?: boolean;
}): Metadata {
  const url = absoluteUrl(p.path),
    other = otherLangPath(p.path),
    en = p.lang === "en" ? p.path : other.path,
    de = p.lang === "de" ? p.path : other.path;
  const alt =
    p.imageAlt ??
    makeT(p.lang)("seo.home.alt", { pct: fmtShare1(networkLate().pct, p.lang), span: windowSpan(p.lang) });
  const image = {
    url: absoluteUrl(p.imagePath ?? ogImagePath(getStats().window.lastMonth, p.image ?? "home", p.lang)),
    width: OG_SIZE.width,
    height: OG_SIZE.height,
    alt,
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

export function homeMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    { pct, trips } = networkLate(),
    title = t("seo.home.title");
  return pageMetadata({
    lang,
    title: { absolute: title },
    socialTitle: title,
    description: t("seo.home.desc", {
      pct: fmtShare1(pct, lang),
      trips: fmtInt(trips, lang),
      span: windowSpan(lang),
    }),
    path: route(lang, "home"),
  });
}
export function rankingMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    { window: w, rankings } = getStats(),
    top = rankings.longDistance.minutes[0],
    title = t("seo.ranking.title", { year: w.lastMonth.slice(0, 4) });
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description: t("seo.ranking.desc", {
      span: windowSpan(lang),
      train: top.name,
      avg: fmt1(top.minutes.avg, lang),
    }),
    path: route(lang, "ranking"),
  });
}
export function networkMetadata(lang: Lang, stationCount: number): Metadata {
  const t = makeT(lang),
    title = t("seo.network.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.network.desc", { n: fmtInt(stationCount, lang), span: windowSpan(lang) }),
    path: route(lang, "network"),
  });
}
export function methodMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    title = t("seo.method.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.method.desc"),
    path: route(lang, "method"),
  });
}
export function alarmMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  return pageMetadata({
    lang, title:t("alarm.seo"), socialTitle:t("alarm.title"), description:t("alarm.desc"), path:route(lang,"alarm"),
    image:"train-alerts", imageAlt:t("alarm.link"),
  });
}

export function workMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  return pageMetadata({
    lang, title:t("work.seo"), socialTitle:t("work.title"), description:t("work.desc"),
    path:route(lang,"work"), image:"commute", imageAlt:t("work.seo"),
  });
}

export function arriveMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  return pageMetadata({
    lang,
    title: t("by.seo"),
    socialTitle: t("by.title"),
    description: t("by.desc"),
    path: route(lang, "arrive"),
    image: "arrive-by",
    imageAlt: t("by.title"),
  });
}
export function earlierMetadata(lang: Lang): Metadata {
  const t = makeT(lang);
  return pageMetadata({
    lang,
    title: t("early.seo"),
    socialTitle: t("early.title"),
    description: t("early.desc"),
    path: route(lang, "earlier"),
    image: "earlier-train",
    imageAlt: t("early.title"),
  });
}
export function transferMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    title = t("transfer.title", { gap: 10 });
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("transfer.desc"),
    path: route(lang, "transfer"),
    image: "transfer-times",
    imageAlt: title + " " + t("transfer.card"),
  });
}
export function changeMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    title = t("seo.change.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.change.desc", { span: windowSpan(lang) }),
    path: route(lang, "change"),
  });
}
export function compensationMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    title = t("seo.comp.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.comp.desc", {
      pct: fmtShare1(getCompensation().network.p60, lang),
      span: windowSpan(lang),
    }),
    path: route(lang, "compensation"),
  });
}
export function compGuideMetadata(id: CompGuideId, lang: Lang): Metadata {
  const t = makeT(lang),
    g = getCompGuideById(id),
    title = t(`${g.prefix}.seoTitle` as Key);
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description: t(`${g.prefix}.seoDesc` as Key),
    path: route(lang, "compensation", g.slug[lang]),
  });
}
export function claimFormMetadata(lang: Lang): Metadata {
  const t = makeClaimT(lang),
    title = t("claim.seoTitle");
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description: t("claim.seoDesc"),
    path: route(lang, "compensation", CLAIM_FORM_SLUG[lang]),
  });
}
export function dticketMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    today = dtToday(),
    n = activeSections(today).length,
    next = dtNextPrice(today),
    title = t("dt.seoTitle"),
    vars = { n, price: fmtEuro(dtPriceNow(today), lang), next: next ? fmtEuro(next, lang) : "" };
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description: t(n > 0 ? (next ? "dt.seoDesc" : "dt.seoDescNow") : next ? "dt.seoDesc0" : "dt.seoDesc0Now", vars),
    path: route(lang, "dticket"),
  });
}
export function dticketIcMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    secs = activeSections(),
    n = secs.length,
    title = t(n > 0 ? "dt.ic.seoTitle" : "dt.ic.seoTitle0", { n });
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description:
      n > 0
        ? t("dt.ic.seoDesc", {
            list: secs.map((x) => sectionLabel(x).replace(/ Hbf| Mole/g, "").replace(" – ", "–")).join(", "),
          })
        : t("dt.ic.seoDesc0"),
    path: route(lang, "dticket", "ice-ic"),
  });
}
/** The FlixTrain hub. With data/types.json the description leads with FlixTrain's own average and 15+ share; until
 *  the monthly job has written that file it uses the verified 60+ shares of compensation.json (FLX against ICE). */
export function flixtrainMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    title = t("seo.flx.title"),
    span = windowSpan(lang),
    n = fmtInt(getFlixTrains().length, lang),
    { full, lite } = getFlixHub();
  // Only figures from the data, the same view as the page (getFlixHub): FlixTrain's own figures, else the 60+ shares
  // of FLX and ICE, else the title alone. scripts/og.mjs draws the hub's own card from the same figures; without
  // either, the hub keeps the generic home card and its alt.
  let description = title,
    imageAlt: string | undefined;
  if (full) {
    description = t("seo.flx.desc", {
      avg: fmt1(full.flx.avgDelayMin!, lang),
      late: fmtShare1(full.flx.latePct!, lang),
      span,
      n,
    });
    const avg = fmtInt(Math.max(0, Math.round(full.flx.avgDelayMin!)), lang);
    imageAlt = `${avg}\u00a0${t("unit.min")} ${t("flx.fig").replace(/\*\*/g, "")}`;
  } else if (lite) {
    const p60 = fmtShare1(lite.flxP60, lang),
      ice60 = fmtShare1(lite.iceP60, lang);
    description = t("seo.flx.descLite", { p60, ice60, span, n });
    imageAlt = t("flx.lite", { p60, ice60 }).replace(/\*\*/g, "");
  }
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description,
    path: route(lang, "flixtrain"),
    ...(imageAlt ? { image: "flixtrain", imageAlt } : {}),
  });
}
export function commuteMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    n = getCommuteRoutes().length,
    title = t("ct.seoTitle", { n });
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description: t("ct.seoDesc", { n, flat: euro(CT_FLAT, lang) }),
    path: route(lang, "commute"),
  });
}
export function commuteRouteMetadata(r: CommuteRoute, lang: Lang): Metadata {
  const t = makeT(lang),
    km = `${Math.floor(r.km)}\u00a0km`,
    res = commute(r.km, CT_DAYS),
    day = euro(perDay(r.km), lang, 2),
    vars = {
      home: r.home,
      work: r.work,
      km,
      day,
      amount: euro(res.capped ? res.raw : res.allowance, lang),
      days: CT_DAYS,
      cap: euro(CT_CAP, lang),
    },
    title = t(res.capped ? "ct.p.seoTitleCap" : "ct.p.seoTitle", vars);
  // Long town names push the description past what search results show: drop the closing sentence then.
  const full = t(res.capped ? "ct.p.seoDescCap" : "ct.p.seoDesc", vars),
    description = full.length > 160 ? full.slice(0, full.lastIndexOf(". ", full.length - 3) + 1) || full : full;
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description,
    path: route(lang, "commute", r.slug),
  });
}
export function trainsIndexMetadata(count: number, lang: Lang): Metadata {
  const t = makeT(lang),
    n = fmtInt(count, lang),
    title = t("seo.trains.title", { n });
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.trains.desc", { n, span: windowSpan(lang) }),
    path: route(lang, "trains"),
  });
}
export function monthsIndexMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    span = windowSpan(lang),
    title = t("seo.months.title", { span });
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.months.desc", { span }),
    path: route(lang, "months"),
  });
}
export function moreMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    title = t("seo.more.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.more.desc"),
    path: route(lang, "more"),
    noindex: true,
  });
}

/** Impressum: noindex unless the controller details are filled in, like the privacy page (same gate, same prune). */
export function imprintMetadata(lang: Lang, indexable: boolean): Metadata {
  const t = makePrivacyT(lang),
    title = t("seo.imprint.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.imprint.desc"),
    path: route(lang, "imprint"),
    noindex: !indexable,
  });
}

/** Privacy page: noindex unless the controller details are filled in (lib/privacy.ts); unpublished, the route is also removed from out/. */
export function privacyMetadata(lang: Lang, indexable: boolean): Metadata {
  const t = makePrivacyT(lang),
    title = t("seo.privacy.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.privacy.desc"),
    path: route(lang, "privacy"),
    noindex: !indexable,
  });
}

// Keep the title, social preview and WebPage schema consistent for ranked and
// unranked trains. The lookup must exist, even if a number is in the test group.
function trainSearchCopy(name: string, route: string, lang: Lang) {
  if (!todayTitleGroup(name) || !hasLiveTrain(name)) return null;
  const t = makeT(lang);
  return {
    title: t("seo.unit.todayTitle", { name }),
    description: t("seo.unit.todayDesc", { name, route }),
  };
}

export function unitMetadata(
  u: UnitSummary & { histogram?: { lo: number | null; share: number }[] },
  lang: Lang,
  _latePct: number,
): Metadata {
  const t = makeT(lang),
    rank = rankSentence(u, lang),
    plan = u.category === "longDistance" ? recentPlan(u.name) : null,
    planRoute = plan ? `${plan.from} → ${plan.to}` : routeOf(u),
    today = u.category === "longDistance" ? trainSearchCopy(u.name, planRoute, lang) : null,
    title = today?.title ?? t(
      u.category === "regional"
        ? "seo.line.title"
        : hasLiveTrain(u.name)
          ? "seo.unit.titleLive"
          : "seo.unit.title",
      { name: brandedTrainName(u.name), route: routeOf(u), avg: fmtInt(Math.max(0, Math.round(u.minutes.avg)), lang) },
    );
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    path: unitHref(u, lang),
    image: u.slug,
    description: today?.description ?? (plan ? t("seo.unit.todayDesc", {name: brandedTrainName(u.name), route: planRoute}) : t(
      !rank && u.category !== "regional" && hasLiveTrain(u.name)
        ? "seo.unit.descLive"
        : u.percent.avg === null
          ? "seo.unit.descNoPct"
          : "seo.unit.desc",
      {
        rank: rank ? `${rank} ` : "",
        name: brandedTrainName(u.name),
        route: routeOf(u),
        avg: fmt1(u.minutes.avg, lang),
        rel: u.percent.avg === null ? "" : fmtPct(u.percent.avg, lang),
        span: windowSpan(lang),
        n: fmtInt(u.measured, lang),
      },
    )),
    imageAlt: t(u.percent.avg === null ? "seo.unit.altNoPct" : "seo.unit.alt", {
      name: brandedTrainName(u.name),
      route: routeOf(u),
      avg: fmtMin(u.minutes.avg),
      rel: u.percent.avg === null ? "" : fmtPct(u.percent.avg, lang),
    }),
  });
}

/** A page the data window dropped (components/pages/RetiredPage.tsx): noindex, out of the sitemap, the home card. */
export function retiredMetadata(kind: RetiredKind, slug: string, e: RetiredEntry, lang: Lang): Metadata {
  const title = retiredTitle(kind, e, lang),
    key = kind === "trains" ? "train" : kind === "lines" ? "line" : "route";
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description: retiredLead(kind, e, lang),
    path: route(lang, key, slug),
    noindex: true,
  });
}

export function searchTrainMetadata(u: SearchUnit | ScheduledTrain, slug: string, lang: Lang): Metadata {
  if ("scheduleOnly" in u) {
    const t = makeT(lang), name = brandedTrainName(unitName(u));
    return pageMetadata({
      lang, title: t("seo.unit.todayTitle", { name }), socialTitle: t("seo.unit.todayTitle", { name }),
      description: t("seo.unit.todayDesc", { name, route: `${u.origin} → ${u.dest}` }),
      path: route(lang, "train", slug),
    });
  }
  const t = makeT(lang),
    name = unitName(u),
    shown = brandedTrainName(name),
    abroadDest = isForeignStation(u.dest) ? getAbroadDestHistory(name, u.dest) : null;
  const swap = abroadDest !== null && canUseDestHeadline(abroadDest, u),
    avg = swap ? abroadDest.avg : u.avg,
    measured = swap ? abroadDest.measured : u.measured;
  const plan = recentPlan(name),
    routeStr = plan ? `${plan.from} → ${plan.to}` : `${shortStation(shownOrigin(name, u.origin))} → ${shortStation(u.dest)}`,
    today = trainSearchCopy(name, routeStr, lang);
  const title = today?.title ?? t(hasLiveTrain(name) ? "seo.unit.titleLive" : "seo.unit.title", {
    name: shown,
    avg: fmtInt(Math.max(0, Math.round(avg)), lang),
  });
  const span = swap ? spanLabel(abroadDest.firstMonth, abroadDest.lastMonth, lang) : windowSpan(lang);
  const description = today?.description ?? (
    plan ? t("seo.unit.todayDesc", { name: shown, route: routeStr }) : avg < 0
      ? t("seo.unit.descEarly", {
          name: shown,
          route: routeStr,
          avg: fmt1(-avg, lang),
          span,
          n: fmtInt(measured, lang),
        })
      : t(hasLiveTrain(name) ? "seo.unit.descLive" : "seo.unit.descNoPct", {
          rank: "",
          name: shown,
          route: routeStr,
          avg: fmt1(avg, lang),
          span,
          n: fmtInt(measured, lang),
        }));
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description,
    path: route(lang, "train", slug),
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span }),
  });
}

export function monthMetadata(r: MonthReport, lang: Lang): Metadata {
  const t = makeT(lang),
    label = monthLong(r.month, lang),
    title = t("seo.month.title", {
      month: label,
      avg: fmtInt(Math.max(0, Math.round(r.longDistance.avgDelayMin)), lang),
    });
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    path: route(lang, "month", r.month),
    image: "month",
    imagePath: monthImagePath(r.month, "month", lang),
    description: t("seo.month.desc", {
      month: label,
      avg: fmt1(r.longDistance.avgDelayMin, lang),
      canc: fmtShare1(r.longDistance.fullCancelPct, lang),
      runs: fmtInt(r.longDistance.runs, lang),
    }),
    imageAlt: t("seo.month.alt", { month: label, avg: fmt1(r.longDistance.avgDelayMin, lang) }),
  });
}

export function stationMetadata(st: StationPageData, lang: Lang): Metadata {
  const t = makeT(lang),
    span = windowSpan(lang),
    title = t(st.hasLive ? "seo.station.titleLive" : "seo.station.title", {
      name: st.name,
      avg: fmtInt(Math.max(0, Math.round(st.avg)), lang),
    });
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description: t(st.hasLive ? "seo.station.descLive" : "seo.station.desc", {
      name: st.name,
      avg: fmt1(st.avg, lang),
      arrivals: fmtInt(st.arrivals, lang),
      routes: fmtInt(st.fromRoutes.length + st.toRoutes.length, lang),
      span,
    }),
    path: route(lang, "station", st.slug),
  });
}

export function recapMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    {
      recap: { longDistance: ld },
      window: w,
    } = getStats(),
    span = spanLabel(w.firstMonth, w.lastMonth, lang),
    title = t("seo.recap.title", { span, avg: fmt1(ld.avgDelayMin, lang) });
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    path: route(lang, "recap"),
    image: "recap",
    description: t("seo.recap.desc", {
      avg: fmt1(ld.avgDelayMin, lang),
      late: fmtShare1(ld.latePct, lang),
      late60: fmtShare1(ld.late60Pct, lang),
      canc: fmtShare1(ld.cancelledPct, lang),
      n: fmtInt(ld.measured, lang),
      span,
    }),
    imageAlt: t("seo.recap.alt", {
      span,
      avg: fmt1(ld.avgDelayMin, lang),
      late: fmtShare1(ld.latePct, lang),
    }),
  });
}

// Route titles name the towns as people search them ("zug hannover berlin", "zug prag berlin"): "Hannover", not
// "Hannover Hbf"; a station abroad by its town's name in the page's language. H1, description and breadcrumbs keep
// the station names.
const TOWN_ABROAD: Record<string, [de: string, en: string]> = {
  "Amsterdam Centraal": ["Amsterdam", "Amsterdam"],
  "Basel SBB": ["Basel", "Basel"],
  "Bruxelles Midi": ["Brüssel", "Brussels"],
  "København H": ["Kopenhagen", "Copenhagen"],
  "Liège-Guillemins": ["Lüttich", "Liège"],
  "Paris Est": ["Paris", "Paris"],
  "Praha hl.n.": ["Prag", "Prague"],
  Strasbourg: ["Straßburg", "Strasbourg"],
  "Utrecht Centraal": ["Utrecht", "Utrecht"],
  "Warszawa Centralna": ["Warschau", "Warsaw"],
  "Wien Hbf": ["Wien", "Vienna"],
  "Zürich HB": ["Zürich", "Zurich"],
};
const town = (s: string, lang: Lang) =>
  TOWN_ABROAD[s] ? TOWN_ABROAD[s][lang === "de" ? 0 : 1] : s.replace(/ Hbf$/, "");

export function routeMetadata(r: RouteEntry, lang: Lang): Metadata {
  const t = makeT(lang),
    vars = {
      from: r.from,
      to: r.to,
      avg: fmtInt(Math.max(0, Math.round(r.avg)), lang),
      pct: fmtShare1(r.late, lang),
      pct6: fmtShare1(r.late6, lang),
      span: windowSpan(lang),
    };
  const title = t(hasLiveRoute(r.from, r.to) ? "seo.route.titleLive" : "seo.route.title", {
      ...vars,
      from: town(r.from, lang),
      to: town(r.to, lang),
    });
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description: t("seo.route.desc", { ...vars, avg: fmt1(r.avg, lang) }),
    path: route(lang, "route", r.slug),
    imagePath: routeImagePath(getStats().window.lastMonth, r.slug, lang),
    imageAlt: t("seo.route.alt", vars),
  });
}

export function routesMetadata(lang: Lang): Metadata {
  const t = makeT(lang),
    data = getRoutes(),
    worst = data.routes.filter((r) => r.rank !== null).sort((a, b) => b.avg - a.avg)[0],
    span = windowSpan(lang),
    title = t("seo.routes.title");
  return pageMetadata({
    lang,
    title,
    socialTitle: title,
    description: t("seo.routes.desc", {
      n: data.leagueSize,
      from: worst?.from ?? "",
      to: worst?.to ?? "",
      avg: worst ? fmt1(worst.avg, lang) : "",
      span,
    }),
    path: route(lang, "routes"),
    imagePath: routeImagePath(getStats().window.lastMonth, "ranking", lang),
    imageAlt: t("seo.routes.alt", { span }),
  });
}

export function crossBorderRouteMetadata(r: CrossBorderRoute, lang: Lang): Metadata {
  const t = makeT(lang),
    span = r.sourceSpan ? spanLabel(r.sourceSpan.firstMonth, r.sourceSpan.lastMonth, lang) : windowSpan(lang),
    hasHist = r.avg !== null && r.late !== null;
  const title = hasHist
    ? t("cb.title", { from: town(r.from, lang), to: town(r.to, lang), avg: fmtInt(Math.max(0, Math.round(r.avg!)), lang) })
    : t("cb.titleNoHist", { from: town(r.from, lang), to: town(r.to, lang), n: r.trains.length });
  const description = hasHist
    ? t("cb.desc", {
        from: r.from,
        to: r.to,
        n: r.trains.length,
        avg: fmt1(r.avg!, lang),
        pct: fmtShare1(r.late!, lang),
        span,
      })
    : t("cb.descNoHist", { from: r.from, to: r.to, n: r.trains.length });
  return pageMetadata({
    lang,
    title: absTitle(title),
    socialTitle: title,
    description,
    path: route(lang, "route", r.slug),
    imageAlt: t("seo.home.alt", { pct: fmtShare1(networkLate().pct, lang), span }),
  });
}
