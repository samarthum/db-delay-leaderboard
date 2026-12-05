// Export or prune the delay-alert waitlist (private Vercel Blob store; docs/notes/alerts.md).
// Needs the store's read-write token in the environment (never commit it):
//   BLOB_READ_WRITE_TOKEN=... node scripts/alerts-export.mjs > waitlist.csv     # CSV, one row per email + train
//   ... node scripts/alerts-export.mjs --json                                     # all raw records as JSON lines
//   ... node scripts/alerts-export.mjs --delete-email rider@example.de [--yes]    # erase one person (GDPR request)
//   ... node scripts/alerts-export.mjs --delete-older-than-months 12 [--yes]      # retention promise
// Deletions are a dry run (counts only) unless --yes is given.
import { pathToFileURL } from "node:url";

const COLS = ["email", "train", "on", "off", "lang", "createdAt", "consentVersion"];
const csvCell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote every cell. Values were validated on the way in (api/alerts.js), so none can hold a formula call.
  return `"${s.replace(/"/g, '""')}"`;
};

async function readAll(blob) {
  const out = [];
  let cursor;
  do {
    const page = await blob.list({ prefix: "alerts/", cursor, limit: 1000 });
    for (const b of page.blobs) {
      if (!b.pathname.endsWith(".json")) continue;
      const got = await blob.get(b.pathname, { access: "private", useCache: false });
      if (!got) continue;
      const text = await new Response(got.stream).text();
      try {
        out.push({ pathname: b.pathname, record: JSON.parse(text) });
      } catch {
        console.error(`skipping unreadable ${b.pathname}`);
      }
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

export async function run(argv, blob, write = (s) => process.stdout.write(s), now = Date.now()) {
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const yes = argv.includes("--yes");
  const all = await readAll(blob);
  const delEmail = arg("--delete-email"),
    olderMonths = arg("--delete-older-than-months");
  if (delEmail || olderMonths) {
    const email = delEmail?.trim().toLowerCase(),
      months = Number(olderMonths);
    if (olderMonths !== undefined && !(months > 0)) throw new Error("--delete-older-than-months needs a positive number");
    const cutoff = new Date(now);
    if (months) cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
    const doomed = all.filter(
      ({ record: r }) =>
        (email && r.email === email) || (months && Date.parse(r.createdAt) < cutoff.getTime()),
    );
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
    console.error("Set BLOB_READ_WRITE_TOKEN (the waitlist store's read-write token) first. See docs/notes/alerts.md.");
    process.exit(2);
  }
  const blob = await import("@vercel/blob");
  run(process.argv.slice(2), blob).catch((e) => {
    console.error(`alerts-export: ${e.message}`);
    process.exit(1);
  });
}
