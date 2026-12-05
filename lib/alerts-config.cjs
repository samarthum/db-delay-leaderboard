// Gates for the privacy page and the delay-alert waitlist (docs/notes/alerts.md). CommonJS so that
// next.config.mjs, scripts/postbuild.mjs, api/alerts.js and lib/privacy.ts all read the same rules.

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

const PLACEHOLDER =
  /^\s*$|^\(.*\)$|\[[^\]]*\]|<[^>]*>|\{[^}]*\}|\b(?:todo|tbd|tba|fixme|placeholder|changeme|lorem|ipsum|x{3,}|dummy)\b|^(?:name|address|e-?mail|contact e-?mail|n\/?a|none|-+|\.+)$/i;
const EMAIL = /^[^\s@]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,63}$/i;
// RFC 2606 / 6761 names exist only as examples.
const EXAMPLE_DOMAIN = /@(?:[^@]*\.)?(?:example\.(?:com|org|net)|[^@]*\.(?:example|test|invalid|localhost))$/i;

const clean = (v) => (typeof v === "string" ? v.trim() : "");

/** The three controller values from an env-like object, trimmed ("" when unset). */
function controllerFrom(env) {
  return {
    name: clean(env[CONTROLLER_ENV.name]),
    address: clean(env[CONTROLLER_ENV.address]),
    email: clean(env[CONTROLLER_ENV.email]),
  };
}

/** Env var names whose value is missing or a placeholder. Empty list = the privacy page can be published. */
function missingController(c) {
  const bad = [];
  if (PLACEHOLDER.test(c.name) || c.name.length < 2) bad.push(CONTROLLER_ENV.name);
  // A postal address has a house number or postcode.
  if (PLACEHOLDER.test(c.address) || !/\d/.test(c.address) || c.address.length < 8) bad.push(CONTROLLER_ENV.address);
  if (PLACEHOLDER.test(c.email) || !EMAIL.test(c.email) || EXAMPLE_DOMAIN.test(c.email)) bad.push(CONTROLLER_ENV.email);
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

module.exports = { CONTROLLER_ENV, DOUBLE_OPT_IN, controllerFrom, missingController, buildProblems, apiOpen };
