// Shared by the legal pages, their metadata and the train-page waitlist.
type Controller = { name: string; address: string; email: string };
const config = require("./alerts-config.cjs") as {
  missingController: (c: Controller) => string[];
  missingPrivacyContact: (c: Controller) => string[];
  imprintFrom: (env: Record<string, string | undefined>) => { phone: string; kvk: string; vat: string };
  normaliseImprint: (i: { phone: string; kvk: string; vat: string }) => { phone: string; kvk: string; vat: string };
  legalDraft: (env: Record<string, string | undefined>, published: boolean) => boolean;
  signupAction: (env: Record<string, string | undefined>) => string | null;
};

export const CONTROLLER = {
  name: (process.env.NEXT_PUBLIC_CONTROLLER_NAME ?? "").trim(),
  address: (process.env.NEXT_PUBLIC_CONTROLLER_ADDRESS ?? "").trim(),
  email: (process.env.NEXT_PUBLIC_CONTROLLER_EMAIL ?? "").trim(),
};

export const PRIVACY_PUBLISHED = config.missingPrivacyContact(CONTROLLER).length === 0;
export const IMPRINT_PUBLISHED = config.missingController(CONTROLLER).length === 0;

const draftEnv = {
  VERCEL: process.env.VERCEL,
  VERCEL_ENV: process.env.VERCEL_ENV,
  LEGAL_DRAFT: process.env.LEGAL_DRAFT,
};
export const PRIVACY_DRAFT = config.legalDraft(draftEnv, PRIVACY_PUBLISHED);
export const IMPRINT_DRAFT = config.legalDraft(draftEnv, IMPRINT_PUBLISHED);
export const PRIVACY_SHOWN = PRIVACY_PUBLISHED || PRIVACY_DRAFT;
export const IMPRINT_SHOWN = IMPRINT_PUBLISHED || IMPRINT_DRAFT;

const imprint = config.normaliseImprint(
  config.imprintFrom({
    NEXT_PUBLIC_IMPRINT_PHONE: process.env.NEXT_PUBLIC_IMPRINT_PHONE,
    NEXT_PUBLIC_IMPRINT_KVK: process.env.NEXT_PUBLIC_IMPRINT_KVK,
    NEXT_PUBLIC_IMPRINT_VAT: process.env.NEXT_PUBLIC_IMPRINT_VAT,
  }),
);

export function shownImprint(lang: "en" | "de") {
  if (!IMPRINT_DRAFT) return imprint;
  return lang === "de"
    ? { phone: "[Telefonnummer]", kvk: "[KvK-Nummer, sobald eingetragen]", vat: "[USt-IdNr., falls vorhanden]" }
    : { phone: "[Phone number]", kvk: "[KvK number, once registered]", vat: "[VAT ID, if any]" };
}

export function shownController(lang: "en" | "de", draft: boolean): Controller {
  if (!draft) return CONTROLLER;
  return lang === "de"
    ? { name: "[Dein Name]", address: "[Postanschrift mit Land]", email: "[E-Mail-Adresse]" }
    : { name: "[Your name]", address: "[Postal address with country]", email: "[Email address]" };
}

export const AFFILIATE_NETWORKS: string[] = [];

export const ALERTS_ACTION = config.signupAction({
  NEXT_PUBLIC_ALERTS_ENABLED: process.env.NEXT_PUBLIC_ALERTS_ENABLED,
  NEXT_PUBLIC_ALERTS_BUTTONDOWN_USERNAME: process.env.NEXT_PUBLIC_ALERTS_BUTTONDOWN_USERNAME,
  NEXT_PUBLIC_CONTROLLER_NAME: CONTROLLER.name,
  NEXT_PUBLIC_CONTROLLER_EMAIL: CONTROLLER.email,
});

export const PRIVACY_VERSION = "2026-12-06";
