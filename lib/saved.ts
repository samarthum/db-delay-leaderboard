import { route, type Lang } from "./i18n";

const LD_TRAIN_Q = /^(ICE|IC|EC|ECE|RJ|RJX|TGV|FLX|WB|EN|NJ)\s+(\d+[a-z]?)$/i;

export function migrateTrainHref(href: string, lang: Lang): string {
  try {
    const u = new URL(href, "https://zugmonitor.de");
    if (
      u.pathname !== route(lang, "home") ||
      u.searchParams.has("u") ||
      u.searchParams.has("s") ||
      u.searchParams.get("r") === "1"
    )
      return href;
    const m = LD_TRAIN_Q.exec((u.searchParams.get("q") ?? "").trim());
    return m ? route(lang, "train", `${m[1]}-${m[2]}`.toLowerCase()) : href;
  } catch {
    return href;
  }
}

export interface Saved {
  kind: "train" | "route" | "change";
  href: string;
  title: string;
  sub: string;
  avg?: number;
  live?: string;
}

const KEY = "gp-saved-v1",
  EVENT = "gp:saved";

function normalize(items: Saved[], lang: Lang): Saved[] {
  const seen = new Set<string>(),
    out: Saved[] = [];
  for (const s of items) {
    const href = s.kind === "train" ? migrateTrainHref(s.href, lang) : s.href;
    if (!seen.has(href)) {
      seen.add(href);
      out.push(href === s.href ? s : { ...s, href });
    }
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

export const readSaved = (lang: Lang): Saved[] => (typeof window === "undefined" ? [] : all()[lang]);
export const isSaved = (lang: Lang, href: string) => readSaved(lang).some((s) => s.href === href);

export function toggleSaved(lang: Lang, item: Saved): boolean | "failed" | "full" {
  const a = all(),
    on = a[lang].some((s) => s.href === item.href);
  if (!on && a[lang].length >= 8) return "full";
  a[lang] = on ? a[lang].filter((s) => s.href !== item.href) : [item, ...a[lang]];
  try {
    window.localStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    return "failed";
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
