// Vercel Function: the "tell me when this train is late" waitlist (docs/notes/alerts.md).
// POST /api/alerts/ {email, train, on?, off?, lang, website} -> one private Vercel Blob per signup.
// Off (503, nothing written) unless ALERTS_ENABLED=1, NEXT_PUBLIC_ALERTS_ENABLED=1, the privacy page's controller
// details are set and double opt-in is built (lib/alerts-config.cjs), so it can never collect while the form or the
// privacy page is off. Never stores or logs IP address, user agent or email.
const crypto = require("crypto");
const config = require("../lib/alerts-config.cjs");

// Must equal PRIVACY_VERSION in lib/privacy.ts (tests/unit/alerts.mjs checks): the privacy text the visitor agreed to.
const CONSENT_VERSION = "2026-12-05";
const MAX_BODY = 2048;
const EMAIL_RE =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
// Train page slugs are "<type>-<number>" (lib/searchCore.ts trainPageSlug), e.g. ice-1541, ic-2013, flx-1802.
const TRAIN_RE = /^(?:ice|ic|ec|ece|rj|rjx|tgv|flx|wb|nj|en)-\d{1,5}[a-z]?$/;
// Stop names as the train page carries them in ?on=&off= (lib/trip.ts: at most 80 characters).
const STOP_RE = /^[\p{L}\p{M}\p{N} '(),./-]{1,80}$/u;
// Per-instance guard only (each warm instance counts on its own); the real limit is a Vercel Firewall rule.
const WINDOW_MS = 60000,
  MAX_PER_WINDOW = 20;
let recent = [];

// Test seams: a fake put(), and the double opt-in switch (lib/alerts-config.cjs keeps it false until it is built).
const deps = { put: null, doubleOptIn: undefined };
const getPut = () => deps.put || require("@vercel/blob").put;

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

const hostOf = (v) => {
  try {
    return new URL(String(v)).host.toLowerCase();
  } catch {
    return null;
  }
};
function allowedHosts() {
  const hosts = new Set(["zugmonitor.de", "www.zugmonitor.de"]);
  for (const k of ["VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"])
    if (process.env[k]) hosts.add(process.env[k].toLowerCase());
  return hosts;
}
// Same-origin only: the page that sends the form must be this site (Origin, or Referer when a browser sends no Origin).
function sameOrigin(req) {
  const h = req.headers || {},
    from = hostOf(h.origin) || hostOf(h.referer);
  if (!from) return false;
  const self = String(h["x-forwarded-host"] || h.host || "").toLowerCase();
  if (self && from === self) return true;
  if (allowedHosts().has(from)) return true;
  // Local dev (next dev, tests/tools/serve.mjs) outside production deployments.
  return process.env.VERCEL_ENV !== "production" && /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(from);
}

// A short, data-free label for the logs: the error's class name (BlobStoreNotFoundError, BlobAccessError,
// BlobStoreSuspendedError, ...), never its message, which could carry request data.
const kind = (e) => {
  const n = e && e.constructor && e.constructor.name;
  return typeof n === "string" && /^[A-Za-z]{1,60}$/.test(n) ? n : "unknown";
};

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}
async function readBody(req) {
  const len = Number((req.headers || {})["content-length"]);
  if (Number.isFinite(len) && len > MAX_BODY) throw new HttpError(413, "size");
  let text;
  if (req.body !== undefined && req.body !== null) {
    // Vercel's Node helpers may have parsed the body already.
    const b = req.body;
    text = Buffer.isBuffer(b) ? b.toString("utf8") : typeof b === "string" ? b : JSON.stringify(b);
  } else {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) throw new HttpError(413, "size");
      chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    }
    text = Buffer.concat(chunks).toString("utf8");
  }
  if (Buffer.byteLength(text, "utf8") > MAX_BODY) throw new HttpError(413, "size");
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("shape");
    return v;
  } catch {
    throw new HttpError(400, "body");
  }
}

const str = (v) => (typeof v === "string" ? v : null);
function validate(b) {
  const raw = str(b.email);
  const email = raw === null ? "" : raw.trim().toLowerCase();
  if (email.length < 6 || email.length > 254 || email.indexOf("@") > 64 || !EMAIL_RE.test(email))
    return { error: "email" };
  const train = str(b.train) ?? "";
  if (!TRAIN_RE.test(train)) return { error: "train" };
  const on = str(b.on)?.trim() || null,
    off = str(b.off)?.trim() || null;
  if (on || off) {
    if (!on || !off || on === off || !STOP_RE.test(on) || !STOP_RE.test(off)) return { error: "stops" };
  }
  const lang = b.lang;
  if (lang !== "en" && lang !== "de") return { error: "lang" };
  return { value: { email, train, on, off, lang } };
}

// alerts/<yyyy-mm>/<yyyymmddThhmmssZ>-<uuid>.json (UTC). The signup time is in the pathname, so the retention purge
// (scripts/alerts-export.mjs) works from list() alone and never reads a blob. No personal data in the path.
function blobPath(at) {
  const iso = at.toISOString(); // 2026-12-05T10:00:00.000Z
  const stamp = `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
  return `alerts/${iso.slice(0, 7)}/${stamp}-${crypto.randomUUID()}.json`;
}

function rateLimited(now) {
  recent = recent.filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) return true;
  recent.push(now);
  return false;
}

async function handler(req, res) {
  if (!config.apiOpen(process.env, deps.doubleOptIn ?? config.DOUBLE_OPT_IN))
    return send(res, 503, { ok: false, error: "disabled" });
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "method" });
  }
  if (!sameOrigin(req)) return send(res, 403, { ok: false, error: "origin" });
  if (!/^application\/json\b/i.test(String((req.headers || {})["content-type"] || "")))
    return send(res, 415, { ok: false, error: "type" });
  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { ok: false, error: e.message });
    // Anything else (a broken stream, the platform's own body parser) answers the documented code, never its message.
    console.error("alerts: body read failed", kind(e));
    return send(res, 400, { ok: false, error: "body" });
  }
  // Honeypot: a field people never see. Bots that fill it get a quiet success and nothing is written.
  if (body.website !== undefined && body.website !== "") return send(res, 200, { ok: true });
  const v = validate(body);
  if (v.error) return send(res, 400, { ok: false, error: v.error });
  const now = Date.now();
  if (rateLimited(now)) return send(res, 429, { ok: false, error: "busy" });
  const at = new Date(now);
  const record = {
    email: v.value.email,
    train: v.value.train,
    on: v.value.on,
    off: v.value.off,
    lang: v.value.lang,
    createdAt: at.toISOString(),
    consentVersion: CONSENT_VERSION,
  };
  try {
    await getPut()(blobPath(at), JSON.stringify(record), {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
    });
  } catch (e) {
    // No message: it could carry request data. The class name tells "store not connected", "public store" and
    // "quota exceeded / store suspended" apart.
    console.error("alerts: store write failed", kind(e));
    return send(res, 500, { ok: false, error: "server" });
  }
  return send(res, 200, { ok: true });
}

module.exports = handler;
module.exports.deps = deps;
module.exports.CONSENT_VERSION = CONSENT_VERSION;
module.exports.blobPath = blobPath;
module.exports._reset = () => {
  recent = [];
};
