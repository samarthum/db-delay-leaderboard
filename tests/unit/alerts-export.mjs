// Unit test for scripts/alerts-export.mjs against an in-memory fake of the Vercel Blob API.
//   node tests/unit/alerts-export.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIRMED_PREFIX, USAGE, UsageError, parseArgs, run, signupTime } from "../../scripts/alerts-export.mjs";

const { blobPath } = createRequire(import.meta.url)("../../api/alerts.js");

// Blobs are stored under the same pathname shape as api/alerts.js writes (time in the path).
// A record with confirmedAt is stored under alerts/confirmed/ (the convention the double-opt-in task must follow).
function fakeStore(records, { legacy = [] } = {}) {
  const store = new Map();
  for (const r of records) {
    const p = blobPath(new Date(r.createdAt));
    store.set(r.confirmedAt ? p.replace(/^alerts\//, CONFIRMED_PREFIX) : p, { body: JSON.stringify(r), uploadedAt: new Date(r.createdAt) });
  }
  // An entry without the time in its path: the purge falls back to list()'s uploadedAt.
  for (const r of legacy) store.set(`alerts/${r.createdAt.slice(0, 7)}/legacy-${store.size}.json`, { body: JSON.stringify(r), uploadedAt: new Date(r.createdAt) });
  const calls = { list: 0, get: 0, del: 0 };
  return {
    store,
    calls,
    async list({ cursor, prefix }) {
      calls.list++;
      assert.equal(prefix, "alerts/");
      const keys = [...store.keys()].sort(),
        start = Number(cursor ?? 0),
        page = keys.slice(start, start + 2);
      return {
        blobs: page.map((pathname) => ({ pathname, uploadedAt: store.get(pathname).uploadedAt, size: 100 })),
        hasMore: start + 2 < keys.length,
        cursor: String(start + 2),
      };
    },
    async get(p, opts) {
      calls.get++;
      assert.equal(opts.access, "private");
      return store.has(p) ? { stream: new Blob([store.get(p).body]).stream() } : null;
    },
    async del(ps) {
      calls.del++;
      for (const p of ps) store.delete(p);
    },
  };
}
const rec = (email, train, createdAt, extra = {}) => ({
  email, train, on: null, off: null, lang: "en", createdAt, consentVersion: "2026-12-05", ...extra,
});
const records = [
  rec("a@example.com", "ice-1541", "2026-12-03T10:00:00.000Z"),
  rec("a@example.com", "ice-1541", "2026-12-01T10:00:00.000Z", { lang: "de" }),
  rec("b@example.com", "ic-2013", "2025-10-01T10:00:00.000Z", { on: "Köln Hbf", off: 'Say "hi"' }),
  rec("a@example.com", "ec-8", "2026-12-04T10:00:00.000Z"),
  rec("=cmd|'/c calc'!a0@example.de", "ice-8", "2026-12-02T10:00:00.000Z"),
  rec("+x@example.de", "ice-9", "2026-12-02T11:00:00.000Z", { on: "-Bad", off: "@Bad" }),
];
let out = "";
const w = (s) => (out += s);
let n = 0;
const ok = (name) => console.log(`  ok  ${++n} ${name}`);

assert.equal(signupTime({ pathname: "alerts/2026-12/20261205T100203Z-0d3c.json" }), Date.parse("2026-12-05T10:02:03Z"));
assert.equal(signupTime({ pathname: "alerts/2026-12/x.json", uploadedAt: new Date("2026-01-02T00:00:00Z") }), Date.parse("2026-01-02T00:00:00Z"));
assert.ok(Number.isNaN(signupTime({ pathname: "alerts/2026-12/x.json" })));
ok("signup time from the pathname, else uploadedAt");

let s = fakeStore(records);
assert.equal(await run([], s, w), 5);
const lines = out.trim().split("\n");
assert.equal(lines[0], "email,train,on,off,lang,createdAt,consentVersion,confirmedAt");
assert.equal(lines.length, 6);
assert.ok(lines.some((l) => l.includes('"a@example.com","ice-1541","","","de","2026-12-01')), "earliest signup wins");
assert.ok(out.includes('"Say ""hi"""'), "quotes escaped");
ok("CSV: one row per email + train, earliest wins, quotes escaped");

assert.ok(out.includes(`"'=cmd|'/c calc'!a0@example.de"`), "formula defused with a leading '");
assert.ok(out.includes(`"'+x@example.de"`) && out.includes(`"'-Bad"`) && out.includes(`"'@Bad"`));
assert.ok(!/(^|,)"[=+\-@]/m.test(out), "no cell starts with a formula character");
ok("CSV: cells starting with = + - @ are prefixed with '");

out = "";
assert.equal(await run(["--json"], s, w), 6);
assert.equal(out.trim().split("\n").length, 6);
assert.equal(JSON.parse(out.trim().split("\n").find((l) => l.includes("=cmd"))).email, "=cmd|'/c calc'!a0@example.de", "JSON keeps raw values");
ok("--json: every raw record");

out = "";
assert.equal(await run(["--delete-email", " A@Example.com "], s, w), 3);
assert.match(out, /would delete/);
assert.equal(s.store.size, 6, "dry run keeps everything");
await run(["--delete-email", "a@example.com", "--yes"], s, w);
assert.equal(s.store.size, 3);
await assert.rejects(run(["--delete-email", "  "], s, w));
ok("--delete-email: dry run, then erase (trimmed, lowercased)");

// IDN: the API stores the domain in punycode; --delete-email finds it however the person writes it.
s = fakeStore([rec("jörg@xn--mller-kva.de", "ice-1", "2026-12-02T10:00:00.000Z"), rec("b@example.com", "ice-1", "2026-12-02T10:00:00.000Z")]);
out = "";
assert.equal(await run(["--delete-email", "Jörg@Müller.DE", "--yes"], s, w), 1);
assert.equal(s.store.size, 1);
ok("--delete-email: IDN address normalised like the API stores it");

// Retention purge. now = 5 Dec 2026: 30 days back is 5 Nov 2026, 12 months back is 5 Dec 2025.
const now = Date.parse("2026-12-05T00:00:00Z");
const conf = { confirmedAt: "2026-01-01T00:00:00.000Z" };
const retention = [
  rec("new@example.com", "ice-1", "2026-11-20T00:00:00.000Z"), // unconfirmed, 15 days: kept
  rec("u40@example.com", "ice-1", "2026-10-26T00:00:00.000Z"), // unconfirmed, 40 days: deleted in both modes
  rec("c40@example.com", "ice-1", "2026-10-26T00:00:00.000Z", conf), // confirmed, 40 days: kept in both modes
  rec("c13m@example.com", "ice-1", "2025-11-01T00:00:00.000Z", conf), // confirmed, 13 months: waitlist deletes, live keeps
  rec("u13m@example.com", "ice-1", "2025-11-01T00:00:00.000Z"), // unconfirmed, 13 months: deleted in both modes
];
const remaining = (st) => [...st.values()].map((v) => JSON.parse(v.body).email).sort();
s = fakeStore(retention, { legacy: [rec("old@example.com", "ice-1", "2024-01-01T00:00:00.000Z")] });
out = "";
assert.equal(await run(["--purge", "waitlist"], s, w, now), 4);
assert.match(out, /would delete \(dry run, add --yes\) 4 of 6/);
assert.equal(s.store.size, 6, "dry run keeps everything");
assert.equal(await run(["--purge", "waitlist", "--yes"], s, w, now), 4);
assert.deepEqual(remaining(s.store), ["c40@example.com", "new@example.com"]);
assert.equal(s.calls.get, 0, "the purge reads no blob (no Simple Operations)");
assert.equal(s.calls.list, 6, "3 list pages per run for 6 entries (page size 2 here, 1,000 in the real store)");
ok("--purge waitlist: unconfirmed after 30 days, everything after 12 months, list()-only (path time or uploadedAt)");

s = fakeStore(retention);
assert.equal(await run(["--purge", "live", "--yes"], s, w, now), 2);
assert.deepEqual(remaining(s.store), ["c13m@example.com", "c40@example.com", "new@example.com"]);
assert.equal(s.calls.get, 0);
ok("--purge live: only unconfirmed entries older than 30 days; confirmed entries are never deleted");

// Strict arguments: every bad call throws UsageError before the store is listed, read or changed, and prints nothing.
const bad = [
  ["--delete-email"],
  ["--delete-email", "--yes"],
  ["--delete-email", "--yes", "x@y.de"],
  ["--delete-email", "  "],
  ["--delete-email", "not-an-address"],
  ["--purge"],
  ["--purge", "--yes"],
  ["--purge", "12"],
  ["--purge", "waitlist", "--purge", "live"],
  ["--delete-older-than-months", "12"],
  ["--delete-older-than-months"],
  ["--jsn"],
  ["extra"],
  ["--yes"],
  ["--json", "--yes"],
  ["--json", "--json"],
  ["--purge", "live", "--delete-email", "a@b.de"],
  ["--json", "--purge", "live"],
];
for (const argv of bad) {
  s = fakeStore(records);
  out = "";
  await assert.rejects(run(argv, s, w), UsageError, JSON.stringify(argv));
  assert.equal(out, "", `no output for ${JSON.stringify(argv)}`);
  assert.deepEqual(s.calls, { list: 0, get: 0, del: 0 }, `store untouched for ${JSON.stringify(argv)}`);
  assert.equal(s.store.size, records.length);
}
assert.deepEqual(parseArgs([]), { mode: "export", yes: false });
assert.deepEqual(parseArgs(["--json"]), { mode: "json", yes: false });
assert.deepEqual(parseArgs(["--yes", "--purge", "live"]), { mode: "purge", purge: "live", yes: true });
assert.deepEqual(parseArgs(["--delete-email", "-x@y.de"]), { mode: "erase", email: "-x@y.de", yes: false }, "a single-dash address is a value");
ok(`bad arguments are refused before the store is touched (${bad.length} cases)`);

// The command line: a usage error exits 2 with the usage text on stderr and nothing on stdout, even with credentials.
const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../scripts/alerts-export.mjs");
for (const argv of [["--delete-email"], ["--purge"], ["--delete-email", "--yes", "x@y.de"], ["--bogus"]]) {
  const r = spawnSync(process.execPath, [SCRIPT, ...argv], {
    env: { PATH: process.env.PATH, BLOB_READ_WRITE_TOKEN: "placeholder" },
    encoding: "utf8",
  });
  assert.equal(r.status, 2, JSON.stringify(argv));
  assert.equal(r.stdout, "", "no data on stdout");
  assert.ok(r.stderr.includes(USAGE.split("\n")[0]), "usage on stderr");
}
assert.throws(() => execFileSync(process.execPath, [SCRIPT, "--json"], { env: { PATH: process.env.PATH }, stdio: "pipe" }), /status 2|Command failed/);
ok("command line: usage errors exit 2, print the usage, print no data");

console.log(`alerts-export: ok (${n} checks)`);
