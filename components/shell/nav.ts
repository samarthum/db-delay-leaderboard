import { route, type Lang } from "@/lib/i18n";
import type { Key } from "@/lib/t";

export interface NavItem {
  key: string;
  label: Key;
  sub?: Key;
  href: (lang: Lang) => string;
  match: string[];
  icon?: "search" | "change" | "ranking" | "network";
}
const at = (key: Parameters<typeof route>[1]) => (l: Lang) => route(l, key);

export const TABS: NavItem[] = [
  {
    key: "home",
    label: "nav.search",
    href: at("home"),
    match: ["", "route", "train", "trains", "line"],
    icon: "search",
  },
  { key: "change", label: "nav.change", href: at("change"), match: ["change"], icon: "change" },
  {
    key: "ranking",
    label: "nav.ranking",
    href: at("ranking"),
    match: ["routes", "ranking"],
    icon: "ranking",
  },
  {
    key: "network",
    label: "nav.network",
    href: at("network"),
    match: ["network", "station"],
    icon: "network",
  },
];
export const FOOTER_LINKS: NavItem[] = [
  {
    key: "compensation",
    label: "nav.compensation",
    sub: "nav.compensation.sub",
    href: at("compensation"),
    match: ["compensation"],
  },
  {
    key: "dticket",
    label: "dt.nav",
    sub: "dt.nav.sub",
    href: at("dticket"),
    match: ["deutschlandticket"],
  },
  {
    key: "flixtrain",
    label: "flx.nav",
    sub: "flx.nav.sub",
    href: at("flixtrain"),
    match: ["flixtrain"],
  },
  {
    key: "commute",
    label: "ct.nav",
    sub: "ct.nav.sub",
    href: at("commute"),
    match: ["commuter-allowance"],
  },
  {
    key: "recap",
    label: "nav.recap",
    sub: "nav.recap.sub",
    href: at("recap"),
    match: ["recap", "month", "months"],
  },
  { key: "method", label: "nav.method", sub: "nav.method.sub", href: at("method"), match: ["method"] },
];
// The Deutschlandticket, FlixTrain and commuter-allowance pages stay out of the desktop header, which has no room for a
// ninth item in German.
export const DESKTOP: NavItem[] = [
  ...TABS,
  ...FOOTER_LINKS.filter((i) => !["dticket", "flixtrain", "commute"].includes(i.key)),
];

const GERMAN: Record<string, string> = {
  strecke: "route",
  strecken: "routes",
  zug: "train",
  zuege: "trains",
  linie: "line",
  bahnhof: "station",
  netz: "network",
  methode: "method",
  rueckblick: "recap",
  monat: "month",
  monate: "months",
  umsteigen: "change",
  mehr: "more",
  entschaedigung: "compensation",
  datenschutz: "privacy",
  impressum: "imprint",
  pendlerpauschale: "commuter-allowance",
};
export function isActive(item: NavItem, pathname: string): boolean {
  const parts = pathname.split("/").filter(Boolean),
    seg = parts[0] === "de" ? (parts[1] ?? "") : (parts[0] ?? "");
  return item.match.includes(GERMAN[seg] ?? seg);
}
