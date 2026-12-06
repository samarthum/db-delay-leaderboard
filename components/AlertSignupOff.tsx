import type { Lang } from "@/lib/i18n";
import type { AlertSignupProps } from "./AlertSignup";

// Stand-in for AlertSignup while the waitlist is off: next.config.mjs aliases "@/components/AlertSignup" here, so
// the real form's JS and CSS are not built into any page. The type import is erased and pulls nothing in.
export function AlertSignup(_: AlertSignupProps) {
  return null;
}

export function AlertJumpLink(_: { lang: Lang }) {
  return null;
}
