import { format, type Vars } from "@/lib/t";
import type { Lang } from "@/lib/i18n";
import { ALERTS_EN } from "./alerts-en";
import { ALERTS_DE } from "./alerts-de";

// Strings of the waitlist form only (components/AlertSignup.tsx). That file is aliased to a stub while the waitlist
// is off (next.config.mjs), so these strings ship only with the form, never in the shared dictionary chunk.
export type AlertKey = keyof typeof ALERTS_EN;
export const makeAlertT = (lang: Lang) => {
  const dict: Record<AlertKey, string> = lang === "de" ? ALERTS_DE : ALERTS_EN;
  return (key: AlertKey, vars?: Vars) => format(dict[key], vars);
};
