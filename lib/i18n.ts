/**
 * Two languages, two URL trees: English at /, German under /de/. Each tree has its own root layout
 * (route groups in app/), so <html lang> is right on every page of a static export.
 */

export type Lang = "en" | "de";
export const LANGS: readonly Lang[] = ["en", "de"] as const;
export const DEFAULT_LANG: Lang = "en";

export type RouteKey = "home" | "ranking" | "network" | "method" | "recap" | "month" | "months" | "station" | "train" | "trains" | "line" | "routes" | "route" | "change" | "more" | "compensation";

/** URL segment of every page, per language. German pages get German addresses. */
const SEGMENT: Record<Lang, Record<RouteKey, string>> = {
  en: { home: "", ranking: "ranking", network: "network", method: "method", recap: "recap", month: "month", months: "months", station: "station", train: "train", trains: "trains", line: "line", routes: "routes", route: "route", change: "change", more: "more", compensation: "compensation" },
  de: { home: "", ranking: "ranking", network: "netz", method: "methode", recap: "rueckblick", month: "monat", months: "monate", station: "bahnhof", train: "zug", trains: "zuege", line: "linie", routes: "strecken", route: "strecke", change: "umsteigen", more: "mehr", compensation: "entschaedigung" },
};

export function segment(lang: Lang, key: RouteKey): string {
  return SEGMENT[lang][key];
}

/** "/", "/de/", "/worst/", "/de/zug/ice-1541/" */
export function route(lang: Lang, key: RouteKey, slug?: string): string {
  const parts = [lang === "de" ? "de" : "", SEGMENT[lang][key], slug].filter((p): p is string => Boolean(p));
  return parts.length === 0 ? "/" : `/${parts.join("/")}/`;
}

export function langOfPath(pathname: string): Lang {
  return pathname === "/de" || pathname.startsWith("/de/") ? "de" : "en";
}

/** Localized slug pairs for passenger-rights sub-guides under /compensation/ and /de/entschaedigung/. */
const COMP_SLUG_PAIRS: readonly [string, string][] = [
  ["train-binding-lifted", "zugbindung-aufgehoben"],
  ["deutschlandticket-delay", "deutschlandticket-verspaetung"],
  ["hotel-taxi-missed-last-train", "hotel-taxi-letzter-zug"],
  ["bahncard-100-season-ticket", "bahncard-100-zeitkarte"],
];

/** The same page in the other language: "/worst/" -> "/de/schlechteste/". Unknown paths go home. */
export function otherLangPath(pathname: string): { lang: Lang; path: string } {
  const from = langOfPath(pathname);
  const to: Lang = from === "en" ? "de" : "en";
  const rest = (from === "de" ? pathname.replace(/^\/de\/?/, "/") : pathname).split("/").filter(Boolean);
  const [seg, slug] = rest;
  if (!seg) return { lang: to, path: route(to, "home") };
  const key = (Object.keys(SEGMENT[from]) as RouteKey[]).find((k) => k !== "home" && SEGMENT[from][k] === seg);
  if (!key) return { lang: to, path: route(to, "home") };
  if (key === "compensation" && slug) {
    const pair = COMP_SLUG_PAIRS.find(([en, de]) => (from === "en" ? en : de) === slug);
    const mapped = pair ? (to === "en" ? pair[0] : pair[1]) : undefined;
    return { lang: to, path: mapped ? route(to, key, mapped) : route(to, key) };
  }
  return { lang: to, path: route(to, key, slug) };
}

/** BCP 47 tag for Intl and metadata. */
export const LOCALE: Record<Lang, string> = { en: "en-GB", de: "de-DE" };
export const OG_LOCALE: Record<Lang, string> = { en: "en_GB", de: "de_DE" };
