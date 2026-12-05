// Gates for the privacy page and the delay-alert waitlist (docs/notes/alerts.md). CommonJS so that
// next.config.mjs, scripts/postbuild.mjs, api/alerts.js and lib/privacy.ts all read the same rules.
const { domainToASCII } = require("node:url");

/** Who is responsible for the data (GDPR controller): set in Vercel env vars, never committed. */
const CONTROLLER_ENV = {
  name: "NEXT_PUBLIC_CONTROLLER_NAME",
  address: "NEXT_PUBLIC_CONTROLLER_ADDRESS",
  email: "NEXT_PUBLIC_CONTROLLER_EMAIL",
};

/**
 * Double opt-in at signup (a confirmation email with a link, sent right away) is NOT built: there is no email
 * service. Until it is built and this is set to true, the waitlist cannot be switched on: a build with
 * NEXT_PUBLIC_ALERTS_ENABLED=1 fails and api/alerts.js answers 503. See docs/notes/alerts.md "Switching it on".
 */
const DOUBLE_OPT_IN = false;

/** Retention promised in the privacy text (privacy.alerts.p3). Read by lib/privacy.ts and scripts/alerts-export.mjs. */
const UNCONFIRMED_DAYS = 30;
const WAITLIST_MONTHS = 12;

const PLACEHOLDER =
  /^\s*$|^\(.*\)$|\[[^\]]*\]|<[^>]*>|\{[^}]*\}|\b(?:todo|tbd|tba|fixme|placeholder|changeme|lorem|ipsum|x{3,}|dummy)\b|^(?:name|address|e-?mail|contact e-?mail|n\/?a|none|-+|\.+)$/i;
// The usual German and English dummy values (Max/Erika Mustermann, Musterstraße 1, 12345 Musterstadt, Test, John
// Doe). "muster..." as the start of a word, "test" only as a whole word or "Teststraße", so real names and places
// (Beispielfrau, Testorf) still pass.
const DUMMY_TEXT = /(?:^|[^\p{L}])(?:muster\p{L}*|test|teststra(?:ß|ss)e)(?![\p{L}])|\b(?:john|jane)\s+doe\b/iu;
// Email local parts and domain labels that only ever appear in examples.
const DUMMY_LOCAL = /^(?:test|max\.?mustermann|erika\.?mustermann|mustermann|musterfrau|john\.?doe|jane\.?doe|no-?reply)$/;
const DUMMY_LABEL = /^(?:example|beispiel|muster|mustermann|musterfrau|musterfirma|musterstadt|test)$/;
// RFC 2606 / 6761 names exist only as examples.
const EXAMPLE_DOMAIN = /(?:^|\.)(?:example\.(?:com|org|net)|[^.]+\.(?:example|test|invalid|localhost))$/;

// One email rule for the API (api/alerts.js), the erase command (scripts/alerts-export.mjs) and the controller
// gate. The form (components/AlertSignup.tsx) uses the same local-part rule. Local part: a dot-atom of ASCII atext
// plus Unicode letters, marks and digits (RFC 6531 addresses such as jörg@...), at most 64 bytes in UTF-8. Domain:
// converted to ASCII (IDNA, punycode) with node:url domainToASCII, then labels of letters, digits and inner hyphens
// with a 2+ letter or xn-- top-level label.
const LOCAL_ATOM = "[a-z0-9!#$%&'*+/=?^_`{|}~\\p{L}\\p{M}\\p{N}-]+";
const LOCAL_RE = new RegExp(`^${LOCAL_ATOM}(?:\\.${LOCAL_ATOM})*$`, "u");
const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

/**
 * The stored form of an email address, or null when it is not a valid address. Trimmed, NFC, lowercased; the
 * domain in its ASCII (punycode) form, so "Jörg@Müller.de" is stored as "jörg@xn--mller-kva.de". The local part keeps
 * its Unicode letters. Every place that compares addresses (the export's dedupe, --delete-email) uses this form.
 */
function normaliseEmail(raw) {
  if (typeof raw !== "string") return null;
  const v = raw.trim().normalize("NFC").toLowerCase();
  const at = v.lastIndexOf("@");
  if (at < 1 || v.indexOf("@") !== at) return null;
  const local = v.slice(0, at),
    domain = domainToASCII(v.slice(at + 1));
  if (Buffer.byteLength(local, "utf8") > 64 || !LOCAL_RE.test(local)) return null;
  if (!domain || domain.length > 253 || !DOMAIN_RE.test(domain)) return null;
  const email = `${local}@${domain}`;
  return email.length >= 6 && email.length <= 254 ? email : null;
}

const clean = (v) => (typeof v === "string" ? v.trim() : "");

/** The three controller values from an env-like object, trimmed ("" when unset). */
function controllerFrom(env) {
  return {
    name: clean(env[CONTROLLER_ENV.name]),
    address: clean(env[CONTROLLER_ENV.address]),
    email: clean(env[CONTROLLER_ENV.email]),
  };
}

/** True when the controller email is a real-looking, valid address (IDN allowed; no scheme, no example domains). */
function controllerEmailOk(raw) {
  if (PLACEHOLDER.test(raw) || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return false; // e.g. "mailto:a@b.de"
  const email = normaliseEmail(raw);
  if (!email) return false;
  const at = email.lastIndexOf("@"),
    local = email.slice(0, at),
    domain = email.slice(at + 1);
  return !DUMMY_LOCAL.test(local) && !EXAMPLE_DOMAIN.test(domain) && !domain.split(".").some((l) => DUMMY_LABEL.test(l));
}

/** Env var names whose value is missing, a placeholder or a dummy. Empty list = the privacy page can be published. */
function missingController(c) {
  const bad = [];
  if (PLACEHOLDER.test(c.name) || DUMMY_TEXT.test(c.name) || c.name.length < 2) bad.push(CONTROLLER_ENV.name);
  // A postal address has a house number, PO box number or postcode.
  if (PLACEHOLDER.test(c.address) || DUMMY_TEXT.test(c.address) || !/\d/.test(c.address) || c.address.length < 8)
    bad.push(CONTROLLER_ENV.address);
  if (!controllerEmailOk(c.email)) bad.push(CONTROLLER_ENV.email);
  return bad;
}

const formFlag = (env) => env.NEXT_PUBLIC_ALERTS_ENABLED === "1";

/**
 * Why a build must stop. The waitlist form needs the privacy page (controller details) and double opt-in.
 * Returns [] when the build may go on (always, with the form flag off).
 */
function buildProblems(env, doubleOptIn = DOUBLE_OPT_IN) {
  if (!formFlag(env)) return [];
  const out = [];
  const missing = missingController(controllerFrom(env));
  if (missing.length)
    out.push(`NEXT_PUBLIC_ALERTS_ENABLED=1 needs the privacy page, but these are unset or placeholders: ${missing.join(", ")}.`);
  if (!doubleOptIn)
    out.push("NEXT_PUBLIC_ALERTS_ENABLED=1 needs double opt-in (a confirmation email at signup), which is not built: DOUBLE_OPT_IN in lib/alerts-config.cjs is false.");
  return out;
}

/** The API writes only when every switch is on, so it can never collect while the form or privacy page is off. */
function apiOpen(env, doubleOptIn = DOUBLE_OPT_IN) {
  return (
    env.ALERTS_ENABLED === "1" && formFlag(env) && doubleOptIn && missingController(controllerFrom(env)).length === 0
  );
}

module.exports = {
  CONTROLLER_ENV,
  DOUBLE_OPT_IN,
  UNCONFIRMED_DAYS,
  WAITLIST_MONTHS,
  LOCAL_ATOM,
  normaliseEmail,
  controllerFrom,
  missingController,
  buildProblems,
  apiOpen,
};
