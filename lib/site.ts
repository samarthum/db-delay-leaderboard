import type { Category } from "./types";
import { route, type Lang } from "./i18n";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://zugmonitor.de").replace(/\/+$/, "");
export const SITE_NAME = "Zugmonitor";
export const REPO_URL = "https://github.com/samarthum/db-delay-leaderboard";
export const DATA_SOURCE_URL = "https://github.com/piebro/deutsche-bahn-data";
export const OG_SIZE = { width: 1200, height: 630 } as const;

export const unitHref = (u: { category: Category; slug: string }, lang: Lang = "en") =>
  route(lang, u.category === "longDistance" ? "train" : "line", u.slug);
export const absoluteUrl = (path: string) => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
export const ogImagePath = (lastMonth: string, name: string, lang: Lang = "en") =>
  `/og/${lastMonth}/${lang === "de" ? "de/" : ""}${name}.png`;
export const portraitPath = (lastMonth: string, slug: string, lang: Lang = "en") =>
  ogImagePath(lastMonth, `${slug}-portrait`, lang);
export const routeImagePath = (lastMonth: string, name: string, lang: Lang = "en") =>
  `/og/routes/${lastMonth}/${lang === "de" ? "de/" : ""}${name}.png`;
export const monthImagePath = (month: string, name: string, lang: Lang = "en") =>
  `/og/months/${month}/${lang === "de" ? "de/" : ""}${name}.png`;
