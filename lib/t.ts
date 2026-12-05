import { DE, EN, type Key } from "./dict";
import type { Lang } from "./i18n";

export type { Key };
export type Vars = Record<string, string | number>;
export type T = (key: Key, vars?: Vars) => string;
export const format = (template: string, vars?: Vars) =>
  vars ? template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : template;
export const makeT = (lang: Lang): T => {
  const dict: Record<Key, string> = lang === "de" ? DE : EN;
  return (key, vars) => format(dict[key], vars);
};
