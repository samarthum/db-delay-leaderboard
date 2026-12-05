// Unit test for api/alerts.js (the delay-alert waitlist) with a mocked Vercel Blob put(). No network, no store.
//   node tests/unit/alerts.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import { Readable } from "node:stream";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const handler = require("../../api/alerts.js");

const puts = [];
handler.deps.put = async (pathname, body, opts) => {
  puts.push({ pathname, body, opts });
  return { pathname, url: `https://store.private.blob.vercel-storage.com/${pathname}` };
};

const ORIGIN = "https://zugmonitor.de";
function call({ method = "POST", body, raw, headers = {}, parsed } = {}) {
  const text = raw ?? (body === undefined ? "" : JSON.stringify(body));
  const req = Readable.from(text ? [Buffer.from(text)] : []);
  req.method = method;
  req.headers = {
    host: "zugmonitor.de",
    origin: ORIGIN,
    "content-type": "application/json",
    "content-length": String(Buffer.byteLength(text)),
    "user-agent": "Mozilla/5.0 test-agent",
    "x-forwarded-for": "203.0.113.7",
    "x-real-ip": "203.0.113.7",
    ...headers,
  };
  for (const [k, v] of Object.entries(req.headers)) if (v === undefined) delete req.headers[k];
  if (parsed !== undefined) req.body = parsed;
  return new Promise((resolve, reject) => {
    const out = {};
    const res = {
      statusCode: 200,
      setHeader(k, v) {
        out[k.toLowerCase()] = v;
      },
      end(b) {
        resolve({ status: res.statusCode, headers: out, body: JSON.parse(b) });
      },
    };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}
const good = { email: "  Rider@Example.DE ", train: "ice-1541", lang: "de", website: "" };
const fresh = () => {
  puts.length = 0;
  handler._reset();
};

let n = 0;
async function test(name, fn) {
  fresh();
  await fn();
  n++;
  console.log(`  ok  ${name}`);
}

const saved = { ...process.env };
try {
  // Flag off: 503, nothing written, whatever the request.
  delete process.env.ALERTS_ENABLED;
  await test("flag unset -> 503, no write", async () => {
    const r = await call({ body: good });
    assert.equal(r.status, 503);
    assert.equal(r.body.error, "disabled");
    assert.equal(r.headers["cache-control"], "no-store");
    assert.equal(puts.length, 0);
  });
  process.env.ALERTS_ENABLED = "0";
  await test("flag 0 -> 503, no write", async () => {
    assert.equal((await call({ body: good })).status, 503);
    assert.equal(puts.length, 0);
  });

  process.env.ALERTS_ENABLED = "1";
  delete process.env.VERCEL_ENV;
  delete process.env.VERCEL_URL;
  delete process.env.VERCEL_BRANCH_URL;
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;

  await test("good signup -> 200, one private put with the exact path shape and keys", async () => {
    const r = await call({ body: { ...good, on: "Köln Hbf", off: "Berlin Hbf" } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true });
    assert.equal(r.headers["cache-control"], "no-store");
    assert.equal(puts.length, 1);
    const { pathname, body, opts } = puts[0];
    const now = new Date(),
      month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    assert.match(
      pathname,
      new RegExp(`^alerts/${month}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.json$`),
    );
    assert.deepEqual(opts, { access: "private", contentType: "application/json", addRandomSuffix: false });
    const rec = JSON.parse(body);
    assert.deepEqual(Object.keys(rec).sort(), ["consentVersion", "createdAt", "email", "lang", "off", "on", "train"]);
    assert.equal(rec.email, "rider@example.de");
    assert.equal(rec.train, "ice-1541");
    assert.equal(rec.on, "Köln Hbf");
    assert.equal(rec.off, "Berlin Hbf");
    assert.equal(rec.lang, "de");
    assert.ok(!Number.isNaN(Date.parse(rec.createdAt)));
    assert.equal(rec.consentVersion, handler.CONSENT_VERSION);
    // Nothing from the request's network or browser headers ends up in the record.
    for (const bad of ["203.0.113.7", "Mozilla", "test-agent", "zugmonitor.de"]) assert.ok(!body.includes(bad), bad);
  });

  await test("no stops -> on/off stored as null", async () => {
    const r = await call({ body: good });
    assert.equal(r.status, 200);
    const rec = JSON.parse(puts[0].body);
    assert.equal(rec.on, null);
    assert.equal(rec.off, null);
  });

  await test("body already parsed by Vercel helpers (req.body object) works", async () => {
    const r = await call({ parsed: { ...good, lang: "en" }, raw: "" });
    assert.equal(r.status, 200);
    assert.equal(puts.length, 1);
    assert.equal(JSON.parse(puts[0].body).lang, "en");
  });

  await test("honeypot filled -> 200, no write", async () => {
    const r = await call({ body: { ...good, website: "https://spam.example" } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true });
    assert.equal(puts.length, 0);
  });

  for (const email of [
    "",
    "plainaddress",
    "a@b",
    "a@b.c",
    "two@@example.com",
    "dot.@example.com",
    ".dot@example.com",
    "a..b@example.com",
    "space in@example.com",
    "x@-example.com",
    "x@example..com",
    "<script>@example.com",
    `${"a".repeat(65)}@example.com`,
    `a@${"b".repeat(250)}.com`,
  ])
    await test(`bad email ${JSON.stringify(email.slice(0, 30))} -> 400, no write`, async () => {
      const r = await call({ body: { ...good, email } });
      assert.equal(r.status, 400);
      assert.equal(r.body.error, "email");
      assert.equal(puts.length, 0);
    });
  await test("email not a string -> 400", async () => {
    assert.equal((await call({ body: { ...good, email: ["a@example.com"] } })).status, 400);
  });

  for (const train of ["", "ICE-1541", "ice 1541", "ice-", "bus-12", "ice-123456", "../ice-1", "ice-1541/x"])
    await test(`bad train ${JSON.stringify(train)} -> 400`, async () => {
      const r = await call({ body: { ...good, train } });
      assert.equal(r.status, 400);
      assert.equal(r.body.error, "train");
      assert.equal(puts.length, 0);
    });
  for (const [on, off] of [
    ["Köln Hbf", undefined],
    ["Köln Hbf", "Köln Hbf"],
    ["Köln<b>", "Berlin Hbf"],
    ["x".repeat(81), "Berlin Hbf"],
    [12, "Berlin Hbf"],
  ])
    await test(`bad stops ${JSON.stringify([on, off]).slice(0, 40)} -> 400`, async () => {
      const r = await call({ body: { ...good, on, off } });
      assert.equal(r.status, 400);
      assert.equal(puts.length, 0);
    });
  for (const lang of [undefined, "fr", "EN"])
    await test(`bad lang ${lang} -> 400`, async () => {
      const r = await call({ body: { ...good, lang } });
      assert.equal(r.status, 400);
      assert.equal(r.body.error, "lang");
    });

  await test("oversize body (declared) -> 413, no write", async () => {
    const r = await call({ body: { ...good, pad: "x".repeat(3000) } });
    assert.equal(r.status, 413);
    assert.equal(puts.length, 0);
  });
  await test("oversize body (no content-length) -> 413, no write", async () => {
    const r = await call({ body: { ...good, pad: "x".repeat(3000) }, headers: { "content-length": undefined } });
    assert.equal(r.status, 413);
    assert.equal(puts.length, 0);
  });
  await test("invalid JSON -> 400", async () => {
    assert.equal((await call({ raw: "{nope" })).status, 400);
    assert.equal((await call({ raw: "[1,2]" })).status, 400);
    assert.equal(puts.length, 0);
  });
  await test("not JSON content type -> 415", async () => {
    const r = await call({ body: good, headers: { "content-type": "text/plain" } });
    assert.equal(r.status, 415);
    assert.equal(puts.length, 0);
  });

  for (const method of ["GET", "PUT", "DELETE", "OPTIONS"])
    await test(`${method} -> 405`, async () => {
      const r = await call({ method, body: good });
      assert.equal(r.status, 405);
      assert.equal(r.headers.allow, "POST");
      assert.equal(puts.length, 0);
    });

  await test("other site's Origin -> 403", async () => {
    const r = await call({ body: good, headers: { origin: "https://evil.example" } });
    assert.equal(r.status, 403);
    assert.equal(puts.length, 0);
  });
  await test("look-alike host -> 403", async () => {
    const r = await call({ body: good, headers: { origin: "https://zugmonitor.de.evil.example" } });
    assert.equal(r.status, 403);
  });
  await test("no Origin and no Referer -> 403", async () => {
    const r = await call({ body: good, headers: { origin: undefined } });
    assert.equal(r.status, 403);
  });
  await test("Referer from the site without Origin -> 200", async () => {
    const r = await call({
      body: good,
      headers: { origin: undefined, referer: "https://zugmonitor.de/train/ice-1541/" },
    });
    assert.equal(r.status, 200);
  });
  await test("preview deployment host (VERCEL_BRANCH_URL / same host) -> 200", async () => {
    process.env.VERCEL_BRANCH_URL = "german-punctuality-git-x-team.vercel.app";
    const r = await call({
      body: good,
      headers: { host: "other.example", origin: "https://german-punctuality-git-x-team.vercel.app" },
    });
    assert.equal(r.status, 200);
    delete process.env.VERCEL_BRANCH_URL;
    const same = await call({
      body: good,
      headers: { host: "german-punctuality-abc123-team.vercel.app", origin: "https://german-punctuality-abc123-team.vercel.app" },
    });
    assert.equal(same.status, 200);
  });
  await test("local dev origin allowed outside production, refused in production", async () => {
    const local = { host: "127.0.0.1:4599", origin: "http://localhost:3000" };
    assert.equal((await call({ body: good, headers: local })).status, 200);
    process.env.VERCEL_ENV = "production";
    assert.equal((await call({ body: good, headers: local })).status, 403);
    delete process.env.VERCEL_ENV;
  });

  await test("per-instance guard -> 429 after 20 writes a minute", async () => {
    for (let i = 0; i < 20; i++) assert.equal((await call({ body: good })).status, 200);
    const r = await call({ body: good });
    assert.equal(r.status, 429);
    assert.equal(puts.length, 20);
  });

  await test("store error -> generic 500, no details", async () => {
    const real = handler.deps.put;
    handler.deps.put = async () => {
      throw new Error("BlobError: secret details rider@example.de");
    };
    const err = console.error;
    const logged = [];
    console.error = (...a) => logged.push(a.join(" "));
    try {
      const r = await call({ body: good });
      assert.equal(r.status, 500);
      assert.deepEqual(r.body, { ok: false, error: "server" });
      assert.ok(!logged.join("\n").includes("rider@example.de"), "no email in logs");
    } finally {
      console.error = err;
      handler.deps.put = real;
    }
  });

  await test("consent version equals PRIVACY_VERSION in lib/privacy.ts", async () => {
    const src = fs.readFileSync(new URL("../../lib/privacy.ts", import.meta.url), "utf8");
    assert.equal(src.match(/PRIVACY_VERSION = "([^"]+)"/)?.[1], handler.CONSENT_VERSION);
  });

  await test("@vercel/blob loads from this CommonJS function and exports put", async () => {
    assert.equal(typeof require("@vercel/blob").put, "function");
  });

  console.log(`alerts: ok (${n} checks)`);
} finally {
  process.env = saved;
}
