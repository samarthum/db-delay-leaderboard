import { CLAIM_FORM_SLUG, COMP_GUIDES } from "./compGuides";

export type Lang = "en" | "de";
export const LANGS: readonly Lang[] = ["en", "de"] as const;
export const DEFAULT_LANG: Lang = "en";
export type RouteKey =
  | "home"
  | "ranking"
  | "network"
  | "method"
  | "recap"
  | "month"
  | "months"
  | "station"
  | "train"
  | "trains"
  | "line"
  | "routes"
  | "route"
  | "change"
  | "transfer"
  | "alarm"
  | "work"
  | "arrive"
  | "earlier"
  | "more"
  | "compensation"
  | "dticket"
  | "flixtrain"
  | "commute"
  | "privacy"
  | "imprint";

const SEGMENT: Record<Lang, Record<RouteKey, string>> = {
  en: {
    home: "",
    ranking: "ranking",
    network: "network",
    method: "method",
    recap: "recap",
    month: "month",
    months: "months",
    station: "station",
    train: "train",
    trains: "trains",
    line: "line",
    routes: "routes",
    route: "route",
    change: "change",
    transfer: "transfer-times",
    alarm: "train-alerts",
    work: "commute",
    arrive: "arrive-by",
    earlier: "earlier-train",
    more: "more",
    compensation: "compensation",
    dticket: "deutschlandticket",
    flixtrain: "flixtrain",
    commute: "commuter-allowance",
    privacy: "privacy",
    imprint: "imprint",
  },
  de: {
    home: "",
    ranking: "ranking",
    network: "netz",
    method: "methode",
    recap: "rueckblick",
    month: "monat",
    months: "monate",
    station: "bahnhof",
    train: "zug",
    trains: "zuege",
    line: "linie",
    routes: "strecken",
    route: "strecke",
    change: "umsteigen",
    transfer: "umstiegszeit",
    alarm: "zugalarm",
    work: "pendeln",
    arrive: "ankunftszeit",
    earlier: "frueherer-zug",
    more: "mehr",
    compensation: "entschaedigung",
    dticket: "deutschlandticket",
    flixtrain: "flixtrain",
    commute: "pendlerpauschale",
    privacy: "datenschutz",
    imprint: "impressum",
  },
};
const COMP_SLUG_PAIRS: readonly [string, string][] = [
  ...COMP_GUIDES.map((g): [string, string] => [g.slug.en, g.slug.de]),
  [CLAIM_FORM_SLUG.en, CLAIM_FORM_SLUG.de],
];

export const segment = (lang: Lang, key: RouteKey) => SEGMENT[lang][key];
export const route = (lang: Lang, key: RouteKey, slug?: string) => {
  const parts = [lang === "de" ? "de" : "", SEGMENT[lang][key], slug].filter((p): p is string => Boolean(p));
  return parts.length ? `/${parts.join("/")}/` : "/";
};
export const langOfPath = (pathname: string): Lang =>
  pathname === "/de" || pathname.startsWith("/de/") ? "de" : "en";

export function otherLangPath(pathname: string): { lang: Lang; path: string } {
  const from = langOfPath(pathname),
    to: Lang = from === "en" ? "de" : "en";
  const [seg, slug] = (from === "de" ? pathname.replace(/^\/de\/?/, "/") : pathname)
    .split("/")
    .filter(Boolean);
  const key = seg
    ? (Object.keys(SEGMENT[from]) as RouteKey[]).find((k) => k !== "home" && SEGMENT[from][k] === seg)
    : undefined;
  if (!key) return { lang: to, path: route(to, "home") };
  if (key === "compensation" && slug) {
    const pair = COMP_SLUG_PAIRS.find(([en, de]) => (from === "en" ? en : de) === slug);
    const mapped = pair ? (to === "en" ? pair[0] : pair[1]) : undefined;
    return { lang: to, path: mapped ? route(to, key, mapped) : route(to, key) };
  }
  return { lang: to, path: route(to, key, slug) };
}

export const LOCALE: Record<Lang, string> = { en: "en-GB", de: "de-DE" };
export const OG_LOCALE: Record<Lang, string> = { en: "en_GB", de: "de_DE" };
