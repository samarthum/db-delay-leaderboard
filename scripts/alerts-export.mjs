// Export or prune the delay-alert waitlist (private Vercel Blob store; docs/notes/alerts.md).
// Needs the store's credentials in the environment (never commit them):
//   node --env-file=.env.local scripts/alerts-export.mjs > waitlist.csv     # CSV, one row per email + train
//   ... scripts/alerts-export.mjs --json                                     # all raw records as JSON lines
//   ... scripts/alerts-export.mjs --delete-email rider@example.de [--yes]    # erase one person (GDPR request)
//   ... scripts/alerts-export.mjs --delete-older-than-months 12 [--yes]      # retention promise
// Deletions are a dry run (counts only) unless --yes is given.
//
// Cost on Vercel Blob Hobby (2,000 Advanced and 10,000 Simple Operations a month; over either, the store is blocked
// for 30 days, reads included): every list() page (up to 1,000 blobs) is one Advanced Operation, every blob read is
// one Simple Operation, deletes are free. The retention purge reads no blob: the signup time is in the pathname
// (api/alerts.js blobPath). Export and --delete-email read every blob (the email is deliberately not in the path).
import { pathToFileURL } from "node:url";

const COLS = ["email", "train", "on", "off", "lang", "createdAt", "consentVersion"];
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

export async function run(argv, blob, write = (s) => process.stdout.write(s), now = Date.now()) {
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const yes = argv.includes("--yes");
  const delEmail = arg("--delete-email"),
    olderMonths = arg("--delete-older-than-months");
  if (delEmail !== undefined && olderMonths !== undefined) throw new Error("use --delete-email or --delete-older-than-months, not both");
  const listed = await listAll(blob);

  if (olderMonths !== undefined) {
    const months = Number(olderMonths);
    if (!(months > 0)) throw new Error("--delete-older-than-months needs a positive number");
    const cutoff = new Date(now);
    cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
    const doomed = listed.filter((b) => signupTime(b) < cutoff.getTime());
    const undated = listed.filter((b) => Number.isNaN(signupTime(b))).length;
    if (undated) console.error(`${undated} entries have no readable date and were kept`);
    if (yes && doomed.length) await blob.del(doomed.map((b) => b.pathname));
    write(`${yes ? "deleted" : "would delete (dry run, add --yes)"} ${doomed.length} of ${listed.length} entries\n`);
    return doomed.length;
  }

  const all = await readAll(blob, listed);
  if (delEmail !== undefined) {
    const email = delEmail.trim().toLowerCase();
    if (!email) throw new Error("--delete-email needs an address");
    const doomed = all.filter(({ record: r }) => r.email === email);
    if (yes && doomed.length) await blob.del(doomed.map((d) => d.pathname));
    write(`${yes ? "deleted" : "would delete (dry run, add --yes)"} ${doomed.length} of ${all.length} entries\n`);
    return doomed.length;
  }
  if (argv.includes("--json")) {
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
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    console.error("Set the waitlist store's credentials first (vercel env pull .env.local). See docs/notes/alerts.md.");
    process.exit(2);
  }
  const blob = await import("@vercel/blob");
  run(process.argv.slice(2), blob).catch((e) => {
    console.error(`alerts-export: ${e.message}`);
    process.exit(1);
  });
}
