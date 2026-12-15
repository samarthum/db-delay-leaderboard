import { CLAIM_FORM_SLUG, COMP_GUIDES } from "./compGuides";
import { makeClaimT } from "./dict/claim";
import { getCrossBorderRoutes } from "./crossBorderRoutes";
import { getAllTrainSlugs, getCompensation, getFlixHub, getLast7AsOf, getRoutes, getStats } from "./data";
import { fmt1, fmtInt, fmtShare1, monthLong, spanLabel } from "./format";
import { route, type Lang, type RouteKey } from "./i18n";
import { plainText } from "./jsonld";
import { methodItems } from "./methodFaq";
import { getLatestMonthSlug, getMonthReport } from "./months";
import { getAllStations } from "./stations";
import { shortStation } from "./routeSlug";
import { DATA_SOURCE_URL, REPO_URL, SITE_NAME, SITE_URL, absoluteUrl, unitHref } from "./site";
import { makeT, type Key } from "./t";

const RAW_STATS = `${REPO_URL.replace("github.com", "raw.githubusercontent.com")}/main/data/stats.json`;
const url = (lang: Lang, key: RouteKey, slug?: string) => absoluteUrl(route(lang, key, slug));
/** [route, title EN, title DE, about EN, about DE, sub-page slug] */
const PAGES: [RouteKey, string, string, string, string, string?][] = [
  [
    "home",
    "Home: search a train, route or station",
    "Startseite: Zug, Strecke oder Bahnhof suchen",
    "How late a train is today (live, from Deutsche Bahn's API and Transitous for cross-border trains) and how late it has run before.",
    "Wie spät ein Zug heute ist (live von der DB-API und Transitous für grenzüberschreitende Züge) und wie pünktlich er im Rückblick war.",
  ],
  [
    "ranking",
    "Rankings",
    "Ranglisten",
    "The most delayed routes, long-distance trains and regional lines, by average delay.",
    "Die unpünktlichsten Strecken, Fernzüge und Regional-Linien nach durchschnittlicher Verspätung.",
  ],
  [
    "routes",
    "All routes",
    "Alle Strecken",
    "Every domestic and cross-border long-distance route with its own page, ranked and listed A to Z.",
    "Alle inländischen und grenzüberschreitenden Fernverkehrs-Strecken mit eigener Seite.",
  ],
  [
    "trains",
    "All long-distance trains",
    "Alle Fernzüge",
    "Directory of all regular ICE, IC, EC, RJX, FLX and TGV trains with live status, 7-day history and 12-month averages.",
    "Verzeichnis aller regelmäßigen ICE-, IC-, EC-, RJX-, FLX- und TGV-Züge mit Live-Stand, 7-Tage-Verlauf und 12-Monats-Schnitt.",
  ],
  [
    "flixtrain",
    "FlixTrain delays",
    "FlixTrain Verspätung",
    // The comparison is filled in by pagesNow(), from the view the hub shows (getFlixHub).
    "How late FlixTrain (FLX) trains run{vs}, FlixTrain's regular trains, and how to claim compensation from Flix rather than DB.",
    "Wie pünktlich FlixTrain-Züge (FLX){vs} sind, die regelmäßigen FlixTrain-Züge und wie du Entschädigung bei Flix statt bei der DB beantragst.",
  ],
  [
    "alarm",
    makeT("en")("alarm.title"), makeT("de")("alarm.title"),
    makeT("en")("alarm.desc"), makeT("de")("alarm.desc"),
  ],
  [
    "work",
    makeT("en")("work.title"), makeT("de")("work.title"),
    makeT("en")("work.desc"), makeT("de")("work.desc"),
  ],
  [
    "arrive",
    makeT("en")("by.title"),
    makeT("de")("by.title"),
    makeT("en")("by.desc"),
    makeT("de")("by.desc"),
  ],
  [
    "transfer",
    makeT("en")("transfer.title", { gap: 10 }),
    makeT("de")("transfer.title", { gap: 10 }),
    makeT("en")("transfer.desc"),
    makeT("de")("transfer.desc"),
  ],
  [
    "change",
    "Change trains",
    "Umstiege",
    "How often a change between two long-distance trains worked, by station and planned change time.",
    "Wie oft ein Umstieg zwischen zwei Fernzügen nach Bahnhof und geplanter Umsteigezeit klappt.",
  ],
  [
    "compensation",
    "Compensation for a late train",
    "Entschädigung bei Verspätung",
    "What you can claim from Deutsche Bahn: 25% of the fare from 60 minutes late, 50% from 120, calculator and claim steps.",
    "Fahrgastrechte bei der Deutschen Bahn: 25 % ab 60 Minuten Verspätung, 50 % ab 120 Minuten, Rechner und Antrag.",
  ],
  [
    "dticket",
    "Deutschlandticket: where it is valid",
    "Deutschlandticket: wo es gilt",
    "Where the Deutschlandticket is valid (all local and regional transport, the ICE and IC sections where states recognise it, lines abroad), its price and how to cancel.",
    "Wo das Deutschlandticket gilt (gesamter Nahverkehr, ICE- und IC-Strecken mit Freigabe, Strecken ins Ausland), was es kostet und wie man kündigt.",
  ],
  [
    "dticket",
    "Deutschlandticket on ICE and IC",
    "Deutschlandticket im ICE und IC",
    "The ICE and IC sections where the Deutschlandticket counts, between which stations and until when, with the trains tracked on each.",
    "Die ICE- und IC-Strecken, auf denen das Deutschlandticket gilt, zwischen welchen Bahnhöfen und bis wann, mit den erfassten Zügen.",
    "ice-ic",
  ],
  [
    "commute",
    "Commuter allowance 2026 by train",
    "Pendlerpauschale 2026 mit der Bahn",
    "The 2026 commuter allowance (38 cents per km from the first km), a calculator against the €1,230 lump sum and a Deutschlandticket, and commuter routes with their shortest road distance.",
    "Die Pendlerpauschale 2026 (38 Cent pro Kilometer ab dem ersten), ein Rechner mit Vergleich zu 1.230 € Pauschbetrag und Deutschlandticket und Pendlerstrecken mit kürzester Straßenentfernung.",
  ],
  [
    "months",
    "Monthly punctuality reports",
    "Monatsberichte zur Pünktlichkeit",
    "Month-by-month Deutsche Bahn delay averages for long-distance and regional trains, with links to monthly report cards.",
    "Durchschnittliche Verspätung im Fern- und Regionalverkehr Monat für Monat mit allen Monatsberichten.",
  ],
  [
    "recap",
    "Recap",
    "Rückblick",
    "Long-distance trains in Germany in numbers over the whole 12-month window.",
    "Der Fernverkehr in Deutschland in Zahlen über die letzten 12 Monate.",
  ],
  [
    "network",
    "Network",
    "Netz",
    "Delay by station on a map and month by month across 82 major stations.",
    "Verspätung nach Bahnhof auf einer Karte und im Monatsverlauf für 82 große Bahnhöfe.",
  ],
  [
    "method",
    "How we measure",
    "Methodik",
    "Where the data comes from, how delay is counted and what the numbers leave out.",
    "Woher die Daten kommen, wie Verspätung gezählt wird und was nicht in den Zahlen steckt.",
  ],
];
/** PAGES with the FlixTrain line matching what the hub shows: against DB's ICE and IC with types.json, against ICE
 *  trains alone while only the 60+ shares exist, no comparison without either. */
const pagesNow = () => {
  const { full, lite } = getFlixHub(),
    en = full ? " compared with DB's ICE and IC" : lite ? " compared with DB's ICE trains" : "",
    de = full ? " im Vergleich zu ICE und IC der DB" : lite ? " im Vergleich zu ICE-Zügen der DB" : "";
  return PAGES.map((row): (typeof PAGES)[number] =>
    row[0] === "flixtrain" ? [row[0], row[1], row[2], row[3].replace("{vs}", en), row[4].replace("{vs}", de), row[5]] : row,
  );
};

function facts(lang: Lang = "en") {
  const stats = getStats(),
    w = stats.window;
  return {
    stats,
    w,
    ld: stats.recap.longDistance,
    comp: getCompensation(),
    last7: getLast7AsOf(),
    span: spanLabel(w.firstMonth, w.lastMonth, lang),
  };
}
const topRoutes = (n: number, lang: Lang = "en") =>
  getRoutes()
    .routes.filter((r) => r.rank !== null)
    .sort((a, b) => b.avg - a.avg)
    .slice(0, n)
    .map((r) =>
      lang === "de"
        ? `- [${r.from} → ${r.to}](${url("de", "route", r.slug)}): im Schnitt ${fmt1(r.avg, "de")} Min. zu spät, ${fmtShare1(r.late, "de")} von ${fmtInt(r.trips, "de")} Fahrten 15+ Min., ${fmtShare1(r.late6, "de")} 6+ Min., ${fmtShare1(r.canc, "de")} Ausfälle`
        : `- [${r.from} → ${r.to}](${url("en", "route", r.slug)}): ${fmt1(r.avg)} min late on average, ${fmtShare1(r.late)} of ${fmtInt(r.trips)} trips 15+ min late, ${fmtShare1(r.late6)} 6+ min late, ${fmtShare1(r.canc)} cancelled`,
    );
const topCrossBorder = (n: number, lang: Lang = "en") =>
  getCrossBorderRoutes()
    .filter((r) => r.avg !== null)
    .slice(0, n)
    .map((r) =>
      lang === "de"
        ? `- [${r.from} → ${r.to}](${url("de", "route", r.slug)}): im Schnitt ${fmt1(r.avg!, "de")} Min. zu spät am Ziel (${r.trains.length} direkte Fernzüge)`
        : `- [${r.from} → ${r.to}](${url("en", "route", r.slug)}): ${fmt1(r.avg!)} min late on average at ${r.to} (${r.trains.length} direct long-distance trains)`,
    );
const topStations = (n: number, lang: Lang = "en") =>
  [...getAllStations()]
    .sort((a, b) => b.arrivals - a.arrivals)
    .slice(0, n)
    .map((s) =>
      lang === "de"
        ? `- [${s.name}](${url("de", "station", s.slug)}): im Schnitt ${fmt1(s.avg, "de")} Min. Ankunftsverspätung bei ${fmtInt(s.arrivals, "de")} Ankünften (Fern- und Regionalverkehr), ${s.fromRoutes.length + s.toRoutes.length} direkte Fernverkehrs-Strecken${s.hasLive ? ", Live-Abfahrten" : ""}`
        : `- [${s.name}](${url("en", "station", s.slug)}) ([Deutsch](${url("de", "station", s.slug)})): ${fmt1(s.avg)} min avg arrival delay across ${fmtInt(s.arrivals)} arrivals of all trains (long-distance and regional); ${s.fromRoutes.length + s.toRoutes.length} direct long-distance routes${s.hasLive ? ", live departures" : ""}`,
    );
const compGuideLines = (lang: Lang) => {
  const t = makeT(lang);
  const c = makeClaimT(lang);
  return [
    ...COMP_GUIDES.map(
      (g) =>
        `- [${t(`${g.prefix}.navTitle` as Key)}](${url(lang, "compensation", g.slug[lang])}): ${t(`${g.prefix}.navSub` as Key)}`,
    ),
    `- [${c("claim.navTitle")}](${url(lang, "compensation", CLAIM_FORM_SLUG[lang])}): ${c("claim.navSub")}`,
  ];
};

function latestMonthLines(lang: Lang = "en"): string[] {
  const r = getMonthReport(getLatestMonthSlug()),
    label = monthLong(r.month, lang),
    ld = r.longDistance,
    worst = r.worstTrains[0];
  return lang === "de"
    ? [
        `## Aktueller Monatsbericht (${label})`,
        "",
        `- [Monatsbericht ${label}](${url("de", "month", r.month)}): Fernzüge kamen im Schnitt ${fmt1(ld.avgDelayMin, "de")} Min. zu spät an (Median ${fmt1(ld.medianDelayMin, "de")} Min., ${fmtShare1(ld.fullCancelPct, "de")} von ${fmtInt(ld.runs, "de")} geplanten Fahrten ausgefallen; ${fmtInt(ld.measured, "de")} Fahrten gemessen).${worst ? ` Unpünktlichster Zug: ${worst.name} (${fmt1(worst.avg, "de")} Min. im Schnitt).` : ""}`,
      ]
    : [
        `## Latest monthly report card (${label})`,
        "",
        `- [${label} report card](${url("en", "month", r.month)}) ([Deutsch](${url("de", "month", r.month)})): long-distance trains averaged ${fmt1(ld.avgDelayMin)} min late (median ${fmt1(ld.medianDelayMin)} min, ${fmtShare1(ld.fullCancelPct)} of ${fmtInt(ld.runs)} scheduled trips cancelled; ${fmtInt(ld.measured)} trips measured).${worst ? ` Most delayed train: ${worst.name} (${fmt1(worst.avg)} min avg).` : ""}`,
      ];
}

function enHeader(): string[] {
  const { ld, span, stats, last7 } = facts("en");
  return [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_NAME} (${SITE_URL}) shows how late trains of Deutsche Bahn (DB) in Germany are: today's live delay of a train (including cross-border arrivals in Amsterdam, Brussels, Zurich, Vienna and more), 7-day daily history, and 12-month punctuality stats. English and German. Independent; not affiliated with Deutsche Bahn. Free, no account.`,
    "",
    `Headline numbers, ${span}: long-distance trains (ICE, IC, EC and similar) arrived ${fmt1(ld.avgDelayMin)} minutes late on average at their last stop. ${fmtShare1(ld.latePct)} of ${fmtInt(ld.measured)} measured trips were 15 or more minutes late, ${fmtShare1(ld.late6Pct)} were 6 or more minutes late (DB's own punctuality threshold), ${fmtShare1(ld.late60Pct)} were an hour or more late, and ${fmtShare1(ld.cancelledPct)} of scheduled trips were cancelled.`,
    "",
    `Coverage & freshness: ${fmtInt(getAllTrainSlugs().length)} regular long-distance trains, ${fmtInt(getRoutes().routes.length)} domestic routes, ${fmtInt(getCrossBorderRoutes().length)} cross-border corridors, and 82 major stations. For cross-border trains ending in the Netherlands, Belgium, or Switzerland, historical arrival delays use actual foreign-terminus records (rijdendetreinen.nl, Railtime/Infrabel, opentransportdata.swiss) rather than stopping at the German border. The 12-month archive refreshes monthly (last build ${stats.generatedAt.slice(0, 10)}); per-train 7-day history refreshes daily${last7 ? ` (latest ${last7})` : ""}. Live status for a train today is fetched in the visitor's browser from DB's Timetables API and Transitous; it is not part of the static page text, so do not quote today's delay from this file or a cached page.`,
  ];
}

export function llmsTxt(): string {
  const { span } = facts("en");
  return [
    ...enHeader(),
    "",
    "## Pages",
    "",
    ...pagesNow().map(([k, en, , about, , sub]) => `- [${en}](${url("en", k, sub)}): ${about}`),
    "",
    "## Passenger rights guides",
    "",
    ...compGuideLines("en"),
    "",
    "## Deutsch",
    "",
    `- [Deutsche Übersicht (de/llms.txt)](${absoluteUrl("/de/llms.txt")}): deutsche Fassung dieser Übersicht inklusive Methodik-FAQ.`,
    ...pagesNow().map(([k, , de, , , sub]) => `- [${de}](${url("de", k, sub)})`),
    "",
    ...latestMonthLines("en"),
    "",
    `## The most delayed routes (${span})`,
    "",
    ...topRoutes(10, "en"),
    "",
    "## Cross-border routes",
    "",
    ...topCrossBorder(10, "en"),
    "",
    "## Major stations",
    "",
    ...topStations(10, "en"),
    "",
    "## Data and citation",
    "",
    `- [Full text version with method and rankings](${absoluteUrl("/llms-full.txt")}): everything above plus the method Q&A and longer rankings in one file.`,
    `- [Statistics as JSON](${RAW_STATS}): the numbers behind the site (CC BY 4.0 data, MIT code).`,
    `- [Source code](${REPO_URL}): pipeline, data files and the licence of each source.`,
    `- [Source data](${DATA_SOURCE_URL}): Deutsche Bahn data collected by piebro, CC BY 4.0.`,
    `- Page addresses: /route/<from>-<to>/ for a domestic or cross-border route (for example /route/frankfurt-hbf-amsterdam-centraal/), /trains/ for all long-distance trains, /train/<type>-<number>/ for any regular long-distance train (for example /train/ice-220/ or /train/ice-1541/), /station/<slug>/ for a major station (for example /station/muenchen-hbf/), /months/ and /month/<YYYY-MM>/ for monthly report cards, /line/<name>-<stations>/ for a ranked regional line. German: /de/strecke/, /de/zuege/, /de/zug/, /de/bahnhof/, /de/monate/, /de/monat/, /de/linie/.`,
    "",
    `Cite as: "${SITE_NAME}, ${SITE_URL}, delay statistics ${span}, from Deutsche Bahn data (CC BY 4.0)". Link to the page the number came from.`,
    "",
  ].join("\n");
}

export function llmsDeTxt(): string {
  const { ld, span, stats, comp, last7 } = facts("de"),
    t = makeT("de");
  return [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_NAME} (${SITE_URL}/de/) zeigt, wie pünktlich Züge der Deutschen Bahn (DB) in Deutschland sind: heutige Live-Verspätung (inklusive Auslandszielen wie Amsterdam, Brüssel, Zürich und Wien), 7-Tage-Verlauf und 12-Monats-Statistik. Unabhängig, keine Verbindung zur Deutschen Bahn, kostenlos und ohne Anmeldung.`,
    "",
    `Eckdaten (${span}): Fernzüge (ICE, IC, EC u. a.) kamen am Ziel im Schnitt ${fmt1(ld.avgDelayMin, "de")} Minuten zu spät an. ${fmtShare1(ld.latePct, "de")} von ${fmtInt(ld.measured, "de")} gemessenen Fahrten hatten 15 oder mehr Minuten Verspätung, ${fmtShare1(ld.late6Pct, "de")} hatten 6 oder mehr Minuten (DB-Pünktlichkeitsgrenze), ${fmtShare1(ld.late60Pct, "de")} eine Stunde oder mehr, und ${fmtShare1(ld.cancelledPct, "de")} der geplanten Fahrten fielen aus.`,
    "",
    `Umfang & Aktualität: ${fmtInt(getAllTrainSlugs().length, "de")} regelmäßige Fernzüge, ${fmtInt(getRoutes().routes.length, "de")} Inlandsstrecken, ${fmtInt(getCrossBorderRoutes().length, "de")} grenzüberschreitende Verbindungen und 82 große Bahnhöfe. Für Züge mit Ziel in den Niederlanden, Belgien oder der Schweiz stammen die historischen Zielverspätungen aus den jeweiligen ausländischen Bahnarchiven (rijdendetreinen.nl, Railtime/Infrabel, opentransportdata.swiss). Das 12-Monats-Archiv wird monatlich aktualisiert (Stand ${stats.generatedAt.slice(0, 10)}), der 7-Tage-Verlauf täglich${last7 ? ` (Stand ${last7})` : ""}. Live-Daten für heute werden direkt im Browser über DB-Timetables-API und Transitous geladen — heutige Verspätungen deshalb nicht aus dieser Datei zitieren.`,
    "",
    "## Seiten",
    "",
    ...pagesNow().map(([k, , de, , aboutDe, sub]) => `- [${de}](${url("de", k, sub)}): ${aboutDe}`),
    "",
    ...latestMonthLines("de"),
    "",
    `## Die unpünktlichsten Strecken (${span})`,
    "",
    ...topRoutes(15, "de"),
    "",
    "## Grenzüberschreitende Strecken",
    "",
    ...topCrossBorder(12, "de"),
    "",
    "## Große Bahnhöfe",
    "",
    ...topStations(12, "de"),
    "",
    "## Entschädigung bei Verspätung (Fahrgastrechte)",
    "",
    `${t("comp2.rule.aria")} ${t("comp2.sub")} Im gemessenen Zeitraum erreichten ${fmtShare1(comp.network.p60, "de")} der Fernzüge ihr Ziel 60+ Minuten zu spät und ${fmtShare1(comp.network.p120, "de")} 120+ Minuten zu spät. Rechner und Antrag: ${url("de", "compensation")}`,
    "",
    ...compGuideLines("de"),
    "",
    "## Methodik (Fragen und Antworten)",
    "",
    ...methodItems("de").flatMap((item) => [
      `### ${item.q}`,
      "",
      ...item.paras.map(plainText),
      ...(item.bullets?.map((b) => `- ${b}`) ?? []),
      "",
    ]),
    "## Daten, Quellen und Zitierung",
    "",
    `- [Englische Vollversion (llms-full.txt)](${absoluteUrl("/llms-full.txt")})`,
    `- [Statistik als JSON](${RAW_STATS}) (CC BY 4.0 Daten, MIT Code)`,
    `- [Quellcode](${REPO_URL})`,
    `- [Rohdaten](${DATA_SOURCE_URL}) (Deutsche-Bahn-Daten via piebro, CC BY 4.0)`,
    "",
    `Zitierhinweis: "${SITE_NAME}, ${SITE_URL}/de/, Verspätungsstatistik ${span}, auf Basis von Deutsche-Bahn-Daten (CC BY 4.0)".`,
    "",
  ].join("\n");
}

export function llmsFullTxt(): string {
  const { comp, span, stats } = facts("en"),
    t = makeT("en");
  const topTrains = stats.rankings.longDistance.minutes
    .slice(0, 25)
    .map(
      (u) =>
        `- [${u.name}](${absoluteUrl(unitHref(u, "en"))}) (${shortStation(u.origin)} → ${shortStation(u.dest)}): ${fmt1(u.minutes.avg)} min late on average over ${fmtInt(u.measured)} trips`,
    );
  const topLines = stats.rankings.regional.minutes
    .slice(0, 15)
    .map(
      (u) =>
        `- [${u.name} ${shortStation(u.origin)} ↔ ${shortStation(u.dest)}](${absoluteUrl(unitHref(u, "en"))}): ${fmt1(u.minutes.avg)} min late on average over ${fmtInt(u.measured)} trips`,
    );
  return [
    ...enHeader(),
    "",
    "## Pages",
    "",
    ...pagesNow().map(([k, en, , about, , sub]) => `- [${en}](${url("en", k, sub)}) · [Deutsch](${url("de", k, sub)}): ${about}`),
    "",
    ...latestMonthLines("en"),
    "",
    `## The 25 most delayed routes among the ${fmtInt(getRoutes().leagueSize)} busiest (${span})`,
    "",
    ...topRoutes(25, "en"),
    "",
    "## Cross-border routes",
    "",
    ...topCrossBorder(20, "en"),
    "",
    "## The 25 most delayed long-distance trains",
    "",
    ...topTrains,
    "",
    "## The 15 most delayed regional lines",
    "",
    ...topLines,
    "",
    "## Busiest major stations",
    "",
    ...topStations(15, "en"),
    "",
    "## Compensation, in one paragraph",
    "",
    `${t("comp2.rule.aria")} ${t("comp2.sub")} In the period measured, ${fmtShare1(comp.network.p60)} of long-distance trips reached their last stop 60+ minutes late and ${fmtShare1(comp.network.p120)} 120+ minutes late. Details and how to claim: ${url("en", "compensation")}`,
    "",
    ...compGuideLines("en"),
    "",
    "## How we measure (questions and answers)",
    "",
    ...methodItems("en").flatMap((item) => [
      `### ${item.q}`,
      "",
      ...item.paras.map(plainText),
      ...(item.bullets?.map((b) => `- ${b}`) ?? []),
      "",
    ]),
    "## Licence",
    "",
    `Data: Deutsche Bahn via piebro/deutsche-bahn-data, CC BY 4.0. Foreign arrival history: rijdendetreinen.nl (NL), Railtime/Infrabel (BE), opentransportdata.swiss (CH). Station coordinates: Trainline stations (ODbL). Code: MIT. See ${REPO_URL} for each source and its licence.`,
    "",
  ].join("\n");
}
