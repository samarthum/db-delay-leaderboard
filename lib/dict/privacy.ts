import { format, type Vars } from "@/lib/t";
import type { Lang } from "@/lib/i18n";
import { PRIVACY_EN } from "./privacy-en";
import { PRIVACY_DE } from "./privacy-de";

// Strings of the privacy page, its metadata and its footer link. Server components only (PrivacyPage, lib/seo.ts
// privacyMetadata, components/shell/RootShell.tsx): they render to HTML, so the notice never reaches a client JS
// chunk. A "use client" file importing this module fails scripts/check-dict.mjs.
export type PrivacyKey = keyof typeof PRIVACY_EN;
export const makePrivacyT = (lang: Lang) => {
  const dict: Record<PrivacyKey, string> = lang === "de" ? PRIVACY_DE : PRIVACY_EN;
  return (key: PrivacyKey, vars?: Vars) => format(dict[key], vars);
};
