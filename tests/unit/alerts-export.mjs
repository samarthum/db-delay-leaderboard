// Unit test for scripts/alerts-export.mjs against an in-memory fake of the Vercel Blob API.
import assert from "node:assert/strict";
import { run } from "../../scripts/alerts-export.mjs";

function fakeStore(records) {
  const store = new Map(records.map((r, i) => [`alerts/2026-12/${String(i).padStart(3, "0")}.json`, JSON.stringify(r)]));
  return {
    store,
    async list({ cursor }) {
      const keys = [...store.keys()].sort(),
        start = Number(cursor ?? 0),
        page = keys.slice(start, start + 2);
      return { blobs: page.map((pathname) => ({ pathname })), hasMore: start + 2 < keys.length, cursor: String(start + 2) };
    },
    async get(p, opts) {
      assert.equal(opts.access, "private");
      return store.has(p) ? { stream: new Blob([store.get(p)]).stream() } : null;
    },
    async del(ps) {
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
];
let out = "";
const w = (s) => (out += s);

let s = fakeStore(records);
assert.equal(await run([], s, w), 3);
const lines = out.trim().split("\n");
assert.equal(lines[0], "email,train,on,off,lang,createdAt,consentVersion");
assert.equal(lines.length, 4);
assert.ok(lines.some((l) => l.includes('"a@example.com","ice-1541","","","de","2026-12-01')), "earliest signup wins");
assert.ok(out.includes('"Say ""hi"""'), "quotes escaped");

out = "";
assert.equal(await run(["--json"], s, w), 4);
assert.equal(out.trim().split("\n").length, 4);

out = "";
assert.equal(await run(["--delete-email", " A@Example.com "], s, w), 3);
assert.match(out, /would delete/);
assert.equal(s.store.size, 4, "dry run keeps everything");
await run(["--delete-email", "a@example.com", "--yes"], s, w);
assert.equal(s.store.size, 1);

s = fakeStore(records);
out = "";
const now = Date.parse("2026-12-05T00:00:00Z");
assert.equal(await run(["--delete-older-than-months", "12", "--yes"], s, w, now), 1);
assert.equal(s.store.size, 3);
await assert.rejects(run(["--delete-older-than-months", "x"], s, w));
console.log("alerts-export: ok");
