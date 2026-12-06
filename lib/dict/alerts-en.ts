// Waitlist form strings (components/AlertSignup.tsx only). Kept out of the shared dictionary so pages without
// the form (every page while the waitlist is off) do not ship them. Parity: scripts/check-dict.mjs.
export const ALERTS_EN = {
  "alert.lead": "Delay alerts by email aren't live yet. Sign up and we'll write once they start for {train}.",
  "alert.label": "Your email address",
  "alert.placeholder": "Email address",
  "alert.button": "Sign up",
  "alert.done": "Thanks. Please confirm with the link we just emailed you.",
  "alert.known": "You've signed up for this train.",
  "alert.error": "That didn't work. Please try again in a moment.",
  "alert.invalid": "Please check the email address.",
  "alert.consent": "We use your email address only for these alerts, starting with one email to confirm it. You can withdraw your consent any time.",
  "alert.privacy": "Privacy",
};
