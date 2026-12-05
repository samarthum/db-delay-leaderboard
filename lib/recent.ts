import type { Lang } from "./i18n";
import { migrateTrainHref } from "./saved";

export interface Recent {
  href: string;
  title: string;
  sub?: string;
  value?: string;
  live?: string;
}

const KEY = "gp-recent-v1",
  pathOf = (href: string) => href.split("?")[0];

function normalize(items: Recent[], lang: Lang): Recent[] {
  const seen = new Set<string>(),
    out: Recent[] = [];
  for (const r of items) {
    const href = migrateTrainHref(r.href, lang),
      k = pathOf(href);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(href === r.href ? r : { ...r, href });
    }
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

export const readRecent = (lang: Lang): Recent[] =>
  typeof window === "undefined" ? [] : all()[lang].slice(0, 5);

export function remember(lang: Lang, item: Recent) {
  try {
    const a = all(),
      k = pathOf(item.href);
    a[lang] = [item, ...a[lang].filter((r) => pathOf(r.href) !== k)].slice(0, 5);
    window.localStorage.setItem(KEY, JSON.stringify(a));
  } catch {}
}

export const isHome = (pathname: string) => pathname === "/" || pathname === "/de" || pathname === "/de/";
