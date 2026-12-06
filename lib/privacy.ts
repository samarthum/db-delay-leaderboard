// Privacy page (/privacy/, /de/datenschutz/) and the delay-alert waitlist gate. See docs/notes/alerts.md.
// The rules live in lib/alerts-config.cjs, shared with next.config.mjs, scripts/postbuild.mjs and api/alerts.js.
const config = require("./alerts-config.cjs") as {
  missingController: (c: { name: string; address: string; email: string }) => string[];
  imprintFrom: (env: Record<string, string | undefined>) => { phone: string; kvk: string; vat: string };
  normaliseImprint: (i: { phone: string; kvk: string; vat: string }) => { phone: string; kvk: string; vat: string };
  legalDraft: (env: Record<string, string | undefined>) => boolean;
  UNCONFIRMED_DAYS: number;
  WAITLIST_MONTHS: number;
};

/**
 * Who is responsible for the data (GDPR controller), from the build's env vars NEXT_PUBLIC_CONTROLLER_NAME,
 * _ADDRESS and _EMAIL. Nothing is committed: the owner sets them in Vercel. Literal names so Next can inline them.
 */
export const CONTROLLER = {
  name: (process.env.NEXT_PUBLIC_CONTROLLER_NAME ?? "").trim(),
  address: (process.env.NEXT_PUBLIC_CONTROLLER_ADDRESS ?? "").trim(),
  email: (process.env.NEXT_PUBLIC_CONTROLLER_EMAIL ?? "").trim(),
};

/**
 * The privacy page is published when every controller value is filled in (empty or placeholder values do not
 * count), whether or not the waitlist is on: hosting logs, Web Analytics and live times process personal data
 * anyway. Unpublished, scripts/postbuild.mjs removes the route from out/, so it is a real 404.
 */
export const PRIVACY_PUBLISHED = config.missingController(CONTROLLER).length === 0;

/**
 * Draft view (lib/alerts-config.cjs legalDraft): on a Vercel preview build, or with LEGAL_DRAFT=1, while the
 * controller details are unset, the privacy page and the Impressum render with bracketed placeholders, noindex.
 * Never on production. The waitlist stays off and the API closed (both need the real details).
 */
export const LEGAL_DRAFT = config.legalDraft({
  NEXT_PUBLIC_CONTROLLER_NAME: process.env.NEXT_PUBLIC_CONTROLLER_NAME,
  NEXT_PUBLIC_CONTROLLER_ADDRESS: process.env.NEXT_PUBLIC_CONTROLLER_ADDRESS,
  NEXT_PUBLIC_CONTROLLER_EMAIL: process.env.NEXT_PUBLIC_CONTROLLER_EMAIL,
  VERCEL: process.env.VERCEL,
  VERCEL_ENV: process.env.VERCEL_ENV,
  LEGAL_DRAFT: process.env.LEGAL_DRAFT,
});

/** The privacy page and the Impressum are built (published, or as a draft on a preview). */
export const LEGAL_SHOWN = PRIVACY_PUBLISHED || LEGAL_DRAFT;

/** Optional Impressum lines; "" leaves the line out. next.config.mjs fails the build on a placeholder value. */
export const IMPRINT = config.normaliseImprint(
  config.imprintFrom({
  NEXT_PUBLIC_IMPRINT_PHONE: process.env.NEXT_PUBLIC_IMPRINT_PHONE,
  NEXT_PUBLIC_IMPRINT_KVK: process.env.NEXT_PUBLIC_IMPRINT_KVK,
  NEXT_PUBLIC_IMPRINT_VAT: process.env.NEXT_PUBLIC_IMPRINT_VAT,
  }),
);

/** The Impressum's optional lines as the draft view shows them, so the owner sees where each would go. */
export function shownImprint(lang: "en" | "de") {
  if (!LEGAL_DRAFT) return IMPRINT;
  return lang === "de"
    ? { phone: "[Telefonnummer]", kvk: "[KvK-Nummer, sobald eingetragen]", vat: "[USt-IdNr., falls vorhanden]" }
    : { phone: "[Phone number]", kvk: "[KvK number, once registered]", vat: "[VAT ID, if any]" };
}

/** What the pages print for the controller: the real details, or in the draft view the placeholders. */
export function shownController(lang: "en" | "de") {
  if (!LEGAL_DRAFT) return CONTROLLER;
  return lang === "de"
    ? { name: "[Dein Name]", address: "[Postanschrift mit Land]", email: "[E-Mail-Adresse]" }
    : { name: "[Your name]", address: "[Postal address with country]", email: "[Email address]" };
}

/**
 * Affiliate programmes whose links are on the site, by the name the privacy page gives them (e.g. "Awin"). Empty:
 * there are none yet and the privacy page has no affiliate section. Add a name in the same commit that adds such a
 * link (and label the link itself, docs/notes/legal.md).
 */
export const AFFILIATE_NETWORKS: string[] = [];

/**
 * The waitlist form on train pages: NEXT_PUBLIC_ALERTS_ENABLED=1 and the published privacy page.
 * next.config.mjs fails the build when the flag is on without them (or without double opt-in), and with the flag
 * off swaps the form for a stub so its JS and CSS do not ship.
 */
export const ALERTS_UI = process.env.NEXT_PUBLIC_ALERTS_ENABLED === "1" && PRIVACY_PUBLISHED;

/** Version of the privacy text a signup agreed to. Must equal CONSENT_VERSION in api/alerts.js (unit-tested). */
export const PRIVACY_VERSION = "2026-12-06";

/** Months after which waitlist signups are deleted if alerts have not launched (same number the purge uses). */
export const WAITLIST_MONTHS = config.WAITLIST_MONTHS;

/** Days after which an entry whose address was never confirmed is deleted (same number the purge uses). */
export const UNCONFIRMED_DAYS = config.UNCONFIRMED_DAYS;
