import type { Lang } from "./i18n";
import { migrateTrainHref } from "./saved";

/** A page the visitor looked at, kept on this device only (localStorage), newest first. */
export interface Recent {
  href: string;
  title: string;
  sub?: string;
  value?: string;
  /** "ICE 1541" for long-distance trains that have a live lookup (the home page shows today's run). */
  live?: string;
}

const KEY = "gp-recent-v1";
const MAX = 5;

const pathOf = (href: string) => href.split("?")[0];

function normalize(items: Recent[], lang: Lang): Recent[] {
  const seen = new Set<string>();
  const out: Recent[] = [];
  for (const r of items) {
    const href = migrateTrainHref(r.href, lang);
    const key = pathOf(href);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(href === r.href ? r : { ...r, href });
  }
  return out;
}

function all(): Record<Lang, Recent[]> {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    return {
      en: Array.isArray(v.en) ? normalize(v.en, "en") : [],
      de: Array.isArray(v.de) ? normalize(v.de, "de") : [],
    };
  } catch {
    return { en: [], de: [] };
  }
}

export function readRecent(lang: Lang): Recent[] {
  if (typeof window === "undefined") return [];
  return all()[lang].slice(0, MAX);
}

export function remember(lang: Lang, item: Recent) {
  try {
    const a = all();
    const key = pathOf(item.href);
    a[lang] = [item, ...a[lang].filter((r) => pathOf(r.href) !== key)].slice(0, MAX);
    window.localStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    // private mode or storage full: nothing to remember
  }
}

/** "/" and "/de/" are the search page itself. */
export function isHome(pathname: string): boolean {
  return pathname === "/" || pathname === "/de" || pathname === "/de/";
}
