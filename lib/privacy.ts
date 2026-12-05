// Privacy page (/privacy/, /de/datenschutz/) and the delay-alert waitlist gate. See docs/notes/alerts.md.

/** Build-time switch for the waitlist form on train pages and the privacy page. Off unless exactly "1". */
export const ALERTS_UI = process.env.NEXT_PUBLIC_ALERTS_ENABLED === "1";

/**
 * Who is responsible for the data. The owner fills these in before switching the waitlist on;
 * a build with NEXT_PUBLIC_ALERTS_ENABLED=1 fails while any of them is still a [PLACEHOLDER].
 */
export const CONTROLLER = {
  name: "[NAME]",
  address: "[ADDRESS]",
  email: "[CONTACT EMAIL]",
};
export const PRIVACY_READY = !Object.values(CONTROLLER).some((v) => /^\[.*\]$/.test(v.trim()));

/** Version of the privacy text a signup agreed to. Must equal CONSENT_VERSION in api/alerts.js (unit-tested). */
export const PRIVACY_VERSION = "2026-12-05";

/** Months after which waitlist signups are deleted if alerts have not launched. */
export const WAITLIST_MONTHS = 12;

/**
 * What the privacy route does at build time:
 * - "off": waitlist flag off. The route renders the site's not-found page; nothing with placeholders ships.
 * - "draft": flag on, placeholders still there, ALERTS_PRIVACY_DRAFT=1 set for a local check. noindex + draft line.
 * - "live": flag on and every controller field filled.
 * Flag on with placeholders and no draft override throws, so production cannot ship them.
 */
export function privacyMode(): "off" | "draft" | "live" {
  if (!ALERTS_UI) return "off";
  if (PRIVACY_READY) return "live";
  if (process.env.ALERTS_PRIVACY_DRAFT === "1") return "draft";
  throw new Error(
    "NEXT_PUBLIC_ALERTS_ENABLED=1 but lib/privacy.ts still has [PLACEHOLDER] controller details. Fill them in first (docs/notes/alerts.md).",
  );
}
