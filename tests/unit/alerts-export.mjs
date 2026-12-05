// Unit test for scripts/alerts-export.mjs against an in-memory fake of the Vercel Blob API.
//   node tests/unit/alerts-export.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { run, signupTime } from "../../scripts/alerts-export.mjs";

const { blobPath } = createRequire(import.meta.url)("../../api/alerts.js");

// Blobs are stored under the same pathname shape as api/alerts.js writes (time in the path).
function fakeStore(records, { legacy = [] } = {}) {
  const store = new Map();
  for (const r of records) store.set(blobPath(new Date(r.createdAt)), { body: JSON.stringify(r), uploadedAt: new Date(r.createdAt) });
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
assert.equal(lines[0], "email,train,on,off,lang,createdAt,consentVersion");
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

const now = Date.parse("2026-12-05T00:00:00Z");
s = fakeStore(records, { legacy: [rec("old@example.com", "ice-1", "2024-01-01T00:00:00.000Z")] });
out = "";
assert.equal(await run(["--delete-older-than-months", "12"], s, w, now), 2);
assert.match(out, /would delete \(dry run, add --yes\) 2 of 7/);
assert.equal(s.store.size, 7);
assert.equal(await run(["--delete-older-than-months", "12", "--yes"], s, w, now), 2);
assert.equal(s.store.size, 5);
assert.equal(s.calls.get, 0, "the purge reads no blob (no Simple Operations)");
assert.equal(s.calls.list, 8, "4 list pages per run (page size 2 here, 1,000 in the real store)");
assert.ok(![...s.store.values()].some((v) => v.body.includes("b@example.com") || v.body.includes("old@example.com")));
ok("--delete-older-than-months: list()-only purge, path time or uploadedAt");

await assert.rejects(run(["--delete-older-than-months", "x"], s, w));
await assert.rejects(run(["--delete-older-than-months", "0"], s, w));
await assert.rejects(run(["--delete-older-than-months", "12", "--delete-email", "a@b.de"], s, w));
ok("bad arguments are refused");

console.log(`alerts-export: ok (${n} checks)`);
