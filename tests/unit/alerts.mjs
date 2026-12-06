// Unit test for the delay-alert waitlist: api/alerts.js with a mocked Vercel Blob put(), the shared gates in
// lib/alerts-config.cjs, the build guard in next.config.mjs, the postbuild prune and the form's source.
// No network, no store, no browser.
//   node tests/unit/alerts.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { Readable } from "node:stream";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const handler = require("../../api/alerts.js");
const config = require("../../lib/alerts-config.cjs");
const { prunePrivacy } = await import("../../scripts/postbuild.mjs");
const CONTROLLER = {
  NEXT_PUBLIC_CONTROLLER_NAME: "Erika Beispielfrau",
  NEXT_PUBLIC_CONTROLLER_ADDRESS: "Hauptstraße 1, 10115 Berlin",
  NEXT_PUBLIC_CONTROLLER_EMAIL: "kontakt@zugmonitor.de",
};

const puts = [];
handler.deps.put = async (pathname, body, opts) => {
  puts.push({ pathname, body, opts });
  return { pathname, url: `https://store.private.blob.vercel-storage.com/${pathname}` };
};

const ORIGIN = "https://zugmonitor.de";
function call({ method = "POST", body, raw, headers = {}, parsed, req: custom } = {}) {
  const text = raw ?? (body === undefined ? "" : JSON.stringify(body));
  const req = custom ?? Readable.from(text ? [Buffer.from(text)] : []);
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
  // ---- Shared gates (lib/alerts-config.cjs) ----
  await test("controller: unset, empty, whitespace and placeholder values are not filled", async () => {
    const all = Object.values(config.CONTROLLER_ENV);
    assert.deepEqual(config.missingController(config.controllerFrom({})), all);
    for (const bad of [
      { name: "", address: "", email: "" },
      { name: "  ", address: " \t ", email: " " },
      { name: "[NAME]", address: "[ADDRESS]", email: "[CONTACT EMAIL]" },
      { name: "TODO", address: "<address> 1", email: "you@example.com" },
      { name: "Name", address: "Address", email: "Email" },
      { name: "xxx", address: "Some street", email: "not-an-email" },
      { name: "n/a", address: "tbd 12345", email: "a@b.test" },
    ])
      assert.deepEqual(config.missingController(bad), all, JSON.stringify(bad));
    assert.deepEqual(config.missingController(config.controllerFrom(CONTROLLER)), []);
  });
  await test("controller: common dummy values are refused, real IDN emails, PO boxes and c/o lines pass", async () => {
    const ok = config.controllerFrom(CONTROLLER);
    const [N, A, E] = Object.values(config.CONTROLLER_ENV);
    for (const [field, value, env] of [
      ["name", "Max Mustermann", N],
      ["name", "Erika Mustermann", N],
      ["name", "Erika Musterfrau", N],
      ["name", "Test", N],
      ["name", "test test", N],
      ["name", "John Doe", N],
      ["name", "Jane  Doe", N],
      ["address", "Musterstraße 1, 12345 Musterstadt", A],
      ["address", "Musterstrasse 1, 10115 Berlin", A],
      ["address", "Hauptstraße 1, 12345 Musterstadt", A],
      ["address", "Test 123 test", A],
      ["address", "Teststraße 5, 10115 Berlin", A],
      ["email", "max@mustermann.de", E],
      ["email", "max.mustermann@gmail.com", E],
      ["email", "test@test.de", E],
      ["email", "test@gmail.com", E],
      ["email", "info@test.com", E],
      ["email", "john.doe@gmail.com", E],
      ["email", "kontakt@example.de", E],
      ["email", "kontakt@beispiel.de", E],
      ["email", "kontakt@musterfirma.de", E],
      ["email", "mailto:kontakt@zugmonitor.de", E],
      ["email", "MAILTO:kontakt@zugmonitor.de", E],
      ["email", "noreply@zugmonitor.de", E],
    ])
      assert.deepEqual(config.missingController({ ...ok, [field]: value }), [env], `${field} ${value}`);
    for (const [field, value] of [
      ["name", "Erika Beispielfrau"],
      ["name", "Jörg Müller"],
      ["email", "jörg@müller.de"],
      ["email", "Kontakt@Zugmonitor.DE"],
      ["email", "erika.beispielfrau@posteo.de"],
      ["address", "Postfach 12 34, 10115 Berlin"],
      ["address", "c/o Erika Beispielfrau, Hauptstraße 1, 10115 Berlin"],
      ["address", "Testorfer Straße 5, 23743 Grömitz"],
      ["address", "Keizersgracht 123, 1015 CJ Amsterdam, Niederlande"],
    ])
      assert.deepEqual(config.missingController({ ...ok, [field]: value }), [], `${field} ${value}`);
  });
  await test("email rule: IDN domains stored in ASCII, Unicode local parts kept, junk refused", async () => {
    assert.equal(config.normaliseEmail(" Jörg@Müller.DE "), "jörg@xn--mller-kva.de");
    assert.equal(config.normaliseEmail("info@xn--mller-kva.de"), "info@xn--mller-kva.de", "already ASCII: same form");
    assert.equal(config.normaliseEmail("josé.garcía@correo.es"), "josé.garcía@correo.es");
    assert.equal(config.normaliseEmail("x@bücher.рф"), "x@xn--bcher-kva.xn--p1ai");
    assert.equal(config.normaliseEmail("e\u0301@x.de"), "\u00e9@x.de", "NFC");
    for (const bad of ["mailto:a@b.de", "a@b@c.de", "a@1.2.3.4", "a@b_c.de", "ä".repeat(33) + "@x.de", "a@münchen", "a@-x.de", null, 7])
      assert.equal(config.normaliseEmail(bad), null, String(bad));
  });
  await test("build guard: form flag needs controller details and double opt-in; flag off never blocks", async () => {
    assert.deepEqual(config.buildProblems({}), []);
    assert.deepEqual(config.buildProblems({ NEXT_PUBLIC_ALERTS_ENABLED: "0" }), []);
    const noDetails = config.buildProblems({ NEXT_PUBLIC_ALERTS_ENABLED: "1" }, true);
    assert.equal(noDetails.length, 1);
    assert.match(noDetails[0], /NEXT_PUBLIC_CONTROLLER_NAME/);
    const noOptIn = config.buildProblems({ NEXT_PUBLIC_ALERTS_ENABLED: "1", ...CONTROLLER });
    assert.equal(config.DOUBLE_OPT_IN, false, "double opt-in is not built yet");
    assert.equal(noOptIn.length, 1);
    assert.match(noOptIn[0], /double opt-in/);
    assert.deepEqual(config.buildProblems({ NEXT_PUBLIC_ALERTS_ENABLED: "1", ...CONTROLLER }, true), []);
  });
  const loadConfig = (env) =>
    execFileSync(process.execPath, ["--input-type=module", "-e", "await import('./next.config.mjs')"], {
      cwd: ROOT,
      env: { PATH: process.env.PATH, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
  await test("next.config.mjs throws when the form flag is on without controller details", async () => {
    assert.doesNotThrow(() => loadConfig({}));
    assert.doesNotThrow(() => loadConfig(CONTROLLER), "controller details alone (privacy page only) build");
    assert.throws(() => loadConfig({ NEXT_PUBLIC_ALERTS_ENABLED: "1" }), /NEXT_PUBLIC_CONTROLLER_NAME/);
    assert.throws(() => loadConfig({ NEXT_PUBLIC_ALERTS_ENABLED: "1", ...CONTROLLER }), /double opt-in/);
  });
  await test("next.config.mjs stubs the form out while the flag is off", async () => {
    const off = (await import(`../../next.config.mjs?off=${Date.now()}`)).default;
    assert.equal(off.turbopack.resolveAlias["@/components/AlertSignup"], "./components/AlertSignupOff.tsx");
    assert.ok(fs.existsSync(path.join(ROOT, "components/AlertSignupOff.tsx")));
    const unit = fs.readFileSync(path.join(ROOT, "components/pages/UnitPage.tsx"), "utf8");
    assert.match(unit, /from "@\/components\/AlertSignup"/, "UnitPage imports the aliased specifier");
  });
  await test("postbuild removes the privacy routes unless the controller details are set", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "alerts-out-"));
    const make = () => {
      for (const d of ["privacy", "de/datenschutz", "train/ice-1"]) {
        fs.mkdirSync(path.join(tmp, d), { recursive: true });
        fs.writeFileSync(path.join(tmp, d, "index.html"), "x");
      }
    };
    make();
    assert.deepEqual(prunePrivacy(tmp, {}), { published: false, removed: ["privacy", "de/datenschutz"] });
    assert.ok(!fs.existsSync(path.join(tmp, "privacy")) && !fs.existsSync(path.join(tmp, "de/datenschutz")));
    assert.ok(fs.existsSync(path.join(tmp, "train/ice-1/index.html")), "other pages untouched");
    make();
    assert.equal(prunePrivacy(tmp, { NEXT_PUBLIC_CONTROLLER_NAME: "[NAME]" }).published, false);
    make();
    assert.deepEqual(prunePrivacy(tmp, CONTROLLER), { published: true, removed: [] });
    assert.ok(fs.existsSync(path.join(tmp, "privacy/index.html")));
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  await test("postbuild reads the same env files as next build (.env.production reproduction)", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "alerts-env-"));
    const make = () => {
      for (const d of ["out/privacy", "out/de/datenschutz"]) {
        fs.mkdirSync(path.join(tmp, d), { recursive: true });
        fs.writeFileSync(path.join(tmp, d, "index.html"), "x");
      }
    };
    // In a child process with no controller values in its env, like `npm run build` with the values in a file only.
    const runIn = () =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [
            "--input-type=module",
            "-e",
            `const m = await import(${JSON.stringify(path.join(ROOT, "scripts/postbuild.mjs"))}); process.stdout.write(JSON.stringify(m.postbuild(${JSON.stringify(tmp)})));`,
          ],
          { env: { PATH: process.env.PATH }, encoding: "utf8" },
        ),
      );
    const envFile = Object.entries(CONTROLLER)
      .map(([k, v]) => `${k}="${v}"`)
      .join("\n");
    try {
      make();
      assert.deepEqual(runIn(), { published: false, removed: ["privacy", "de/datenschutz"] }, "no env file: pruned");
      for (const file of [".env.production", ".env", ".env.local", ".env.production.local"]) {
        make();
        fs.writeFileSync(path.join(tmp, file), envFile);
        assert.deepEqual(runIn(), { published: true, removed: [] }, `${file}: kept, as next build publishes it`);
        assert.ok(fs.existsSync(path.join(tmp, "out/privacy/index.html")));
        fs.rmSync(path.join(tmp, file));
      }
      make();
      fs.writeFileSync(path.join(tmp, ".env.development"), envFile);
      assert.equal(runIn().published, false, ".env.development is not read by next build either");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
  await test("form source: POST to the API, disabled until hydrated, one live region, inert trap", async () => {
    const src = fs.readFileSync(path.join(ROOT, "components/AlertSignup.tsx"), "utf8");
    assert.match(src, /method="post"/);
    assert.match(src, /action="\/api\/alerts\/"/);
    assert.match(src, /disabled=\{!ready \|\| state === "sending"\}/);
    assert.match(src, /role="status"/);
    assert.ok(!/role="alert"/.test(src), "no second live region");
    assert.match(src, /inert/);
    assert.match(src, /name="gp_hp"/);
    assert.ok(!/name="website"/.test(src), "no autofill-prone trap name");
    assert.match(src, /autoComplete="off"/);
  });
  await test("form source: a returning visitor sees alert.known, never the 'just emailed' line", async () => {
    const src = fs.readFileSync(path.join(ROOT, "components/AlertSignup.tsx"), "utf8");
    assert.match(src, /state === "known" \? <p className=\{s\.done\}>\{t\("alert\.known"\)\}<\/p>/);
    assert.equal((src.match(/t\("alert\.done"\)/g) ?? []).length, 1, "alert.done only for a signup just made");
    const { loadDict } = await import("../../scripts/dict-load.mjs");
    assert.equal(loadDict("en", "alerts").map.get("alert.known"), "You've signed up for this train.");
    assert.equal(loadDict("de", "alerts").map.get("alert.known"), "Du hast dich für diesen Zug eingetragen.");
    for (const lang of ["en", "de"]) assert.ok(!/\bsoon\b|\bbald\b|coming/i.test(loadDict(lang, "alerts").map.get("alert.lead")), "no roadmap claim");
  });
  await test("form source: the client email check uses the API's local-part rule", async () => {
    const src = fs.readFileSync(path.join(ROOT, "components/AlertSignup.tsx"), "utf8");
    const atom = src.match(/const ATOM = "((?:[^"\\]|\\.)*)"/)?.[1];
    assert.ok(atom, "ATOM in AlertSignup.tsx");
    assert.equal(JSON.parse(`"${atom}"`), config.LOCAL_ATOM);
    const body = src.match(/const EMAIL_OK = new RegExp\(`(.*)`, "iu"\);/)?.[1];
    const clientOk = new RegExp(body.replace(/\$\{ATOM\}/g, config.LOCAL_ATOM).replace(/\\\\/g, "\\"), "iu");
    for (const e of ["jörg@müller.de", "info@xn--mller-kva.de", "a.b+c@x.de", "=x@x.de", "josé@correo.es"]) {
      assert.ok(clientOk.test(e), `client accepts ${e}`);
      assert.ok(config.normaliseEmail(e), `API accepts ${e}`);
    }
    for (const e of ["a..b@x.de", ".a@x.de", "a.@x.de", "<s>@x.de", "a b@x.de", "mailto:a@x.de", "a@b", "a@b.c"]) {
      assert.ok(!clientOk.test(e), `client refuses ${e}`);
      assert.equal(config.normaliseEmail(e), null, `API refuses ${e}`);
    }
  });
  await test("dictionaries: privacy and waitlist strings are out of the shared client dictionary", async () => {
    const { loadDict } = await import("../../scripts/dict-load.mjs");
    for (const lang of ["en", "de"]) {
      const keys = [...loadDict(lang).map.keys()];
      assert.ok(!keys.some((k) => /^(?:alert\.|privacy\.|seo\.privacy\.|nav\.privacy$)/.test(k)), lang);
    }
    const page = fs.readFileSync(path.join(ROOT, "components/pages/PrivacyPage.tsx"), "utf8");
    assert.ok(!/^\s*["']use client["']/.test(page), "PrivacyPage is a server component");
    assert.match(page, /from "@\/lib\/dict\/privacy"/);
    const priv = fs.readFileSync(path.join(ROOT, "lib/privacy.ts"), "utf8");
    assert.match(priv, /WAITLIST_MONTHS = config\.WAITLIST_MONTHS/, "one source for the retention numbers");
    assert.match(priv, /UNCONFIRMED_DAYS = config\.UNCONFIRMED_DAYS/);
  });

  // ---- API gate: 503, nothing written, unless every switch is on ----
  for (const k of ["ALERTS_ENABLED", "NEXT_PUBLIC_ALERTS_ENABLED", ...Object.keys(CONTROLLER)]) delete process.env[k];
  handler.deps.doubleOptIn = true;
  const gateCases = [
    ["nothing set", {}],
    ["ALERTS_ENABLED=0", { ALERTS_ENABLED: "0" }],
    ["only ALERTS_ENABLED=1 (form flag off)", { ALERTS_ENABLED: "1" }],
    ["both flags, no controller details", { ALERTS_ENABLED: "1", NEXT_PUBLIC_ALERTS_ENABLED: "1" }],
    ["both flags, placeholder controller", { ALERTS_ENABLED: "1", NEXT_PUBLIC_ALERTS_ENABLED: "1", NEXT_PUBLIC_CONTROLLER_NAME: "[NAME]", NEXT_PUBLIC_CONTROLLER_ADDRESS: "[ADDRESS]", NEXT_PUBLIC_CONTROLLER_EMAIL: "[CONTACT EMAIL]" }],
    ["form flag + controller, ALERTS_ENABLED unset", { NEXT_PUBLIC_ALERTS_ENABLED: "1", ...CONTROLLER }],
    ["ALERTS_ENABLED=true (not exactly 1)", { ALERTS_ENABLED: "true", NEXT_PUBLIC_ALERTS_ENABLED: "1", ...CONTROLLER }],
  ];
  for (const [name, env] of gateCases)
    await test(`gate: ${name} -> 503, no write`, async () => {
      Object.assign(process.env, env);
      try {
        const r = await call({ body: good });
        assert.equal(r.status, 503);
        assert.equal(r.body.error, "disabled");
        assert.equal(r.headers["cache-control"], "no-store");
        assert.equal(puts.length, 0);
      } finally {
        for (const k of Object.keys(env)) delete process.env[k];
      }
    });
  await test("gate: every switch on except double opt-in (the shipped default) -> 503, no write", async () => {
    Object.assign(process.env, { ALERTS_ENABLED: "1", NEXT_PUBLIC_ALERTS_ENABLED: "1", ...CONTROLLER });
    handler.deps.doubleOptIn = undefined;
    try {
      assert.equal((await call({ body: good })).status, 503);
      assert.equal(puts.length, 0);
    } finally {
      handler.deps.doubleOptIn = true;
    }
  });

  // Everything below: all switches on (double opt-in forced on through the test seam).
  Object.assign(process.env, { ALERTS_ENABLED: "1", NEXT_PUBLIC_ALERTS_ENABLED: "1", ...CONTROLLER });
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
      new RegExp(
        `^alerts/${month}/${month.replace("-", "")}\\d{2}T\\d{6}Z-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.json$`,
      ),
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
    // The time in the pathname is the record's createdAt to the second (the purge reads only pathnames).
    const m = pathname.match(/\/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-/);
    assert.equal(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`, rec.createdAt.slice(0, 19));
    assert.ok(!pathname.includes("rider"), "no email in the pathname");
    // Nothing from the request's network or browser headers ends up in the record.
    for (const bad of ["203.0.113.7", "Mozilla", "test-agent", "zugmonitor.de"]) assert.ok(!body.includes(bad), bad);
  });

  await test("IDN email -> 200, stored with the domain in ASCII (punycode), local part as typed", async () => {
    for (const [email, stored] of [
      ["Jörg@Müller.de", "jörg@xn--mller-kva.de"],
      ["info@xn--mller-kva.de", "info@xn--mller-kva.de"],
      ["josé.garcía@correo.es", "josé.garcía@correo.es"],
    ]) {
      puts.length = 0;
      const r = await call({ body: { ...good, email } });
      assert.equal(r.status, 200, email);
      assert.equal(JSON.parse(puts[0].body).email, stored);
    }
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
    "mailto:a@example.com",
    "a@1.2.3.4",
    "a@müller",
    `${"ä".repeat(33)}@example.com`,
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

  await test("stream error while reading the body -> 400 body, message not echoed or logged", async () => {
    const req = new Readable({
      read() {
        this.destroy(new Error("secret-ish detail /var/task/x"));
      },
    });
    const err = console.error;
    const logged = [];
    console.error = (...a) => logged.push(a.join(" "));
    try {
      const r = await call({ req, raw: "", headers: { "content-length": undefined } });
      assert.equal(r.status, 400);
      assert.deepEqual(r.body, { ok: false, error: "body" });
      assert.ok(!logged.join("\n").includes("secret"), "no message in logs");
      assert.match(logged.join("\n"), /alerts: body read failed Error/);
    } finally {
      console.error = err;
    }
    assert.equal(puts.length, 0);
  });
  await test("platform body getter throws (Vercel 'Invalid JSON') -> 400 body, not its message", async () => {
    const req = Readable.from([]);
    Object.defineProperty(req, "body", {
      get() {
        throw new SyntaxError("Invalid JSON");
      },
    });
    const err = console.error;
    console.error = () => {};
    try {
      const r = await call({ req, raw: "" });
      assert.equal(r.status, 400);
      assert.deepEqual(r.body, { ok: false, error: "body" });
    } finally {
      console.error = err;
    }
  });

  await test("per-instance guard -> 429 after 20 writes a minute", async () => {
    for (let i = 0; i < 20; i++) assert.equal((await call({ body: good })).status, 200);
    const r = await call({ body: good });
    assert.equal(r.status, 429);
    assert.equal(puts.length, 20);
  });

  await test("store error -> generic 500; the log names the error class, never its message", async () => {
    const real = handler.deps.put;
    class BlobStoreSuspendedError extends Error {}
    handler.deps.put = async () => {
      throw new BlobStoreSuspendedError("secret details rider@example.de /var/task");
    };
    const err = console.error;
    const logged = [];
    console.error = (...a) => logged.push(a.join(" "));
    try {
      const r = await call({ body: good });
      assert.equal(r.status, 500);
      assert.deepEqual(r.body, { ok: false, error: "server" });
      assert.ok(!logged.join("\n").includes("rider@example.de"), "no email in logs");
      assert.ok(!logged.join("\n").includes("secret"), "no message in logs");
      assert.match(logged.join("\n"), /alerts: store write failed BlobStoreSuspendedError/);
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
