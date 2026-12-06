// Export or prune the delay-alert waitlist (private Vercel Blob store; docs/notes/alerts.md).
// Needs the store's credentials in the environment (never commit them):
//   node --env-file=.env.local scripts/alerts-export.mjs > waitlist.csv     # CSV, one row per email + train
//   ... scripts/alerts-export.mjs --json                                     # all raw records as JSON lines
//   ... scripts/alerts-export.mjs --delete-email rider@example.de [--yes]    # erase one person (GDPR request)
//   ... scripts/alerts-export.mjs --purge waitlist [--yes]                   # retention, while alerts are not live
//   ... scripts/alerts-export.mjs --purge live [--yes]                       # retention, once alerts run
// Deletions are a dry run (counts only) unless --yes is given. Arguments are parsed strictly: an unknown argument,
// a repeated one, or a flag that needs a value without one (or with another flag in its place) stops with the usage
// text on stderr and exit code 2, before the store is touched and without printing any data.
//
// Retention (privacy.alerts.p3; numbers in lib/alerts-config.cjs):
//   --purge waitlist   deletes unconfirmed entries older than UNCONFIRMED_DAYS (30) and EVERY entry older than
//                      WAITLIST_MONTHS (12): alerts have not started, so nobody's entry may outlive 12 months.
//   --purge live       deletes unconfirmed entries older than UNCONFIRMED_DAYS only; confirmed entries are never
//                      deleted by the purge (they stay until the person unsubscribes or asks for erasure).
// An entry counts as confirmed when its pathname is under alerts/confirmed/ (CONFIRMED_PREFIX). Nothing writes there
// yet: the double-opt-in task must move an entry there when its link is clicked (same file name, record with
// confirmedAt). Until then every entry is unconfirmed, so both modes delete everything older than 30 days.
//
// Cost on Vercel Blob Hobby (2,000 Advanced and 10,000 Simple Operations a month; over either, the store is blocked
// for 30 days, reads included): every list() page (up to 1,000 blobs) is one Advanced Operation, every blob read is
// one Simple Operation, deletes are free. The purge reads no blob: the signup time and the confirmed state are in the
// pathname (api/alerts.js blobPath). Export and --delete-email read every blob (the email is deliberately not in the
// path).
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const config = createRequire(import.meta.url)("../lib/alerts-config.cjs");
export const CONFIRMED_PREFIX = "alerts/confirmed/";
export const USAGE = `usage: node --env-file=.env.local scripts/alerts-export.mjs [--json]
       node --env-file=.env.local scripts/alerts-export.mjs --delete-email <address> [--yes]
       node --env-file=.env.local scripts/alerts-export.mjs --purge <waitlist|live> [--yes]
Deletions are a dry run unless --yes is given. See docs/notes/alerts.md.`;

export class UsageError extends Error {}

/**
 * Strict argument parsing. Returns { mode: "export" | "json" | "erase" | "purge", email?, purge?, yes }.
 * Throws UsageError on anything unexpected; the caller prints USAGE and exits 2 without touching the store.
 */
export function parseArgs(argv) {
  const takesValue = new Set(["--delete-email", "--purge"]),
    plain = new Set(["--json", "--yes"]),
    got = new Map();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (got.has(a)) throw new UsageError(`${a} given twice`);
    if (plain.has(a)) got.set(a, true);
    else if (takesValue.has(a)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--") || v.trim() === "") throw new UsageError(`${a} needs a value`);
      got.set(a, v);
      i++;
    } else throw new UsageError(`unknown argument ${JSON.stringify(a)}`);
  }
  const yes = got.has("--yes");
  const actions = ["--delete-email", "--purge", "--json"].filter((k) => got.has(k));
  if (actions.length > 1) throw new UsageError(`use only one of ${actions.join(", ")}`);
  if (got.has("--delete-email")) {
    // The same normalisation as the API stores (lib/alerts-config.cjs), so "Jörg@Müller.de" finds jörg@xn--mller-kva.de.
    const email = config.normaliseEmail(got.get("--delete-email"));
    if (!email) throw new UsageError("--delete-email needs a valid address");
    return { mode: "erase", email, yes };
  }
  if (got.has("--purge")) {
    const purge = got.get("--purge");
    if (purge !== "waitlist" && purge !== "live") throw new UsageError("--purge needs waitlist or live");
    return { mode: "purge", purge, yes };
  }
  if (yes) throw new UsageError("--yes only goes with --delete-email or --purge");
  return { mode: got.has("--json") ? "json" : "export", yes: false };
}

const COLS = ["email", "train", "on", "off", "lang", "createdAt", "consentVersion", "confirmedAt"];
// Quote every cell, and defuse spreadsheet formulas (OWASP CSV injection): a value starting with = + - @ tab or CR is
// prefixed with '. The API's email rule allows a local part such as "=cmd|..." so validation alone does not prevent it.
const csvCell = (v) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

async function listAll(blob) {
  const out = [];
  let cursor;
  do {
    const page = await blob.list({ prefix: "alerts/", cursor, limit: 1000 });
    for (const b of page.blobs) if (b.pathname.endsWith(".json")) out.push(b);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

async function readAll(blob, listed) {
  const out = [];
  for (const b of listed) {
    const got = await blob.get(b.pathname, { access: "private", useCache: false });
    if (!got) continue;
    const text = await new Response(got.stream).text();
    try {
      out.push({ pathname: b.pathname, record: JSON.parse(text) });
    } catch {
      console.error(`skipping unreadable ${b.pathname}`);
    }
  }
  return out;
}

/** Signup time from the pathname (alerts/<yyyy-mm>/<yyyymmddThhmmssZ>-<uuid>.json); else list()'s uploadedAt. */
export function signupTime(b) {
  const m = /\/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-[^/]+\.json$/.exec(b.pathname);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  const up = b.uploadedAt instanceof Date ? b.uploadedAt.getTime() : Date.parse(b.uploadedAt ?? "");
  return Number.isFinite(up) ? up : NaN;
}

export const isConfirmed = (b) => b.pathname.startsWith(CONFIRMED_PREFIX);

/** Which listed entries the purge deletes at time now (see the header). Undated entries are kept. */
export function purgeSelect(listed, mode, now) {
  const unconfirmedCutoff = now - config.UNCONFIRMED_DAYS * 86400000;
  const allCutoff = new Date(now);
  allCutoff.setUTCMonth(allCutoff.getUTCMonth() - config.WAITLIST_MONTHS);
  return listed.filter((b) => {
    const t = signupTime(b);
    if (Number.isNaN(t)) return false;
    if (!isConfirmed(b)) return t < unconfirmedCutoff;
    return mode === "waitlist" && t < allCutoff.getTime();
  });
}

export async function run(argv, blob, write = (s) => process.stdout.write(s), now = Date.now()) {
  // Parse everything before the store is touched: a usage error never lists, reads, deletes or prints data.
  const opts = parseArgs(argv);
  const listed = await listAll(blob);

  if (opts.mode === "purge") {
    const doomed = purgeSelect(listed, opts.purge, now);
    const undated = listed.filter((b) => Number.isNaN(signupTime(b))).length;
    if (undated) console.error(`${undated} entries have no readable date and were kept`);
    if (opts.yes && doomed.length) await blob.del(doomed.map((b) => b.pathname));
    write(`${opts.yes ? "deleted" : "would delete (dry run, add --yes)"} ${doomed.length} of ${listed.length} entries\n`);
    return doomed.length;
  }

  if (opts.mode === "erase") {
    const all = await readAll(blob, listed);
    const doomed = all.filter(({ record: r }) => r.email === opts.email);
    if (opts.yes && doomed.length) await blob.del(doomed.map((d) => d.pathname));
    write(`${opts.yes ? "deleted" : "would delete (dry run, add --yes)"} ${doomed.length} of ${all.length} entries\n`);
    return doomed.length;
  }

  const all = await readAll(blob, listed);
  if (opts.mode === "json") {
    for (const { record } of all) write(`${JSON.stringify(record)}\n`);
    return all.length;
  }
  // One row per email + train: the earliest signup wins.
  const rows = new Map();
  for (const { record: r } of all.sort((a, b) => String(a.record.createdAt).localeCompare(String(b.record.createdAt)))) {
    const k = `${r.email}\u0000${r.train}`;
    if (!rows.has(k)) rows.set(k, r);
  }
  write(`${COLS.join(",")}\n`);
  for (const r of rows.values()) write(`${COLS.map((c) => csvCell(r[c])).join(",")}\n`);
  return rows.size;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const argv = process.argv.slice(2);
  try {
    parseArgs(argv);
  } catch (e) {
    console.error(`alerts-export: ${e.message}\n${USAGE}`);
    process.exit(2);
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    console.error("Set the waitlist store's credentials first (vercel env pull .env.local). See docs/notes/alerts.md.");
    process.exit(2);
  }
  const blob = await import("@vercel/blob");
  run(argv, blob).catch((e) => {
    console.error(`alerts-export: ${e.message}${e instanceof UsageError ? `\n${USAGE}` : ""}`);
    process.exit(e instanceof UsageError ? 2 : 1);
  });
}
