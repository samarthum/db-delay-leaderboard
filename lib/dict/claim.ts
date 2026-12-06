import { format, type Vars } from "@/lib/t";
import type { Lang } from "@/lib/i18n";
import { CLAIM_EN } from "./claim-en";
import { CLAIM_DE } from "./claim-de";

// Strings of the claim form page only (components/ClaimForm.tsx, components/pages/ClaimFormPage.tsx), so the shared
// dictionary chunk that every page loads does not carry them.
export type ClaimKey = keyof typeof CLAIM_EN;
export const makeClaimT = (lang: Lang) => {
  const dict: Record<ClaimKey, string> = lang === "de" ? CLAIM_DE : CLAIM_EN;
  return (key: ClaimKey, vars?: Vars) => format(dict[key], vars);
};
export type ClaimT = ReturnType<typeof makeClaimT>;
