import { route, type Lang } from "./i18n";

const LD_TRAIN_Q = /^(ICE|IC|EC|ECE|RJ|RJX|TGV|FLX|WB|EN|NJ)\s+(\d+[a-z]?)$/i;

/** Migrate legacy saved/recent query URLs ("/?q=ICE+1103") to canonical static train page URLs ("/train/ice-1103/"). */
export function migrateTrainHref(href: string, lang: Lang): string {
  try {
    const u = new URL(href, "https://zugmonitor.de");
    const home = route(lang, "home");
    if (u.pathname !== home || u.searchParams.has("u") || u.searchParams.has("s") || u.searchParams.get("r") === "1") return href;
    const q = (u.searchParams.get("q") ?? "").trim();
    const m = LD_TRAIN_Q.exec(q);
    if (!m) return href;
    return route(lang, "train", `${m[1]}-${m[2]}`.toLowerCase());
  } catch {
    return href;
  }
}

/** A train or route the visitor starred. Kept on this device only (localStorage); no account. */
export interface Saved {
  kind: "train" | "route";
  href: string;
  title: string;
  sub: string;
  /** Average minutes late, as the page showed it when saved. */
  avg: number;
  /** "ICE 1541" for trains that have a live lookup. */
  live?: string;
}

const KEY = "gp-saved-v1";
const MAX = 8;
const EVENT = "gp:saved";

function normalize(items: Saved[], lang: Lang): Saved[] {
  const seen = new Set<string>();
  const out: Saved[] = [];
  for (const s of items) {
    const href = s.kind === "train" ? migrateTrainHref(s.href, lang) : s.href;
    if (seen.has(href)) continue;
    seen.add(href);
    out.push(href === s.href ? s : { ...s, href });
  }
  return out;
}

function all(): Record<Lang, Saved[]> {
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

export function readSaved(lang: Lang): Saved[] {
  if (typeof window === "undefined") return [];
  return all()[lang];
}

export function isSaved(lang: Lang, href: string): boolean {
  return readSaved(lang).some((s) => s.href === href);
}

export function toggleSaved(lang: Lang, item: Saved): boolean {
  const a = all();
  const on = a[lang].some((s) => s.href === item.href);
  a[lang] = on ? a[lang].filter((s) => s.href !== item.href) : [item, ...a[lang]].slice(0, MAX);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    // private mode: nothing kept
  }
  window.dispatchEvent(new Event(EVENT));
  return !on;
}

export function onSavedChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}
