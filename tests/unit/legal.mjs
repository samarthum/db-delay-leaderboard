// Unit test for the Impressum and the legal-page gates (docs/notes/legal.md): optional Impressum values, the draft
// view on preview builds, the build guard, the postbuild prune, routes and dictionary groups. No network, no browser.
//   node tests/unit/legal.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const config = require("../../lib/alerts-config.cjs");
const { prunePrivacy, PRIVACY_DIRS } = await import("../../scripts/postbuild.mjs");
const CONTROLLER = {
  NEXT_PUBLIC_CONTROLLER_NAME: "Erika Beispielfrau",
  NEXT_PUBLIC_CONTROLLER_ADDRESS: "Keizersgracht 1, 1015 CJ Amsterdam, Niederlande",
  NEXT_PUBLIC_CONTROLLER_EMAIL: "kontakt@zugmonitor.de",
};

let n = 0;
async function test(name, fn) {
  await fn();
  n++;
  console.log(`  ok  ${name}`);
}

await test("optional Impressum values: real shapes pass, placeholders and wrong shapes are named", async () => {
  const ok = { phone: "+31 6 12345678", kvk: "12345678", vat: "NL123456789B01" };
  assert.deepEqual(config.badImprint(ok), []);
  assert.deepEqual(config.badImprint({ phone: "", kvk: "", vat: "" }), [], "unset is fine (line left out)");
  assert.deepEqual(config.badImprint({ phone: "+49 (30) 123-4567", kvk: "", vat: "DE123456789" }), []);
  assert.deepEqual(config.badImprint({ phone: "", kvk: "", vat: "nl123456789b01" }), [], "case-insensitive");
  assert.deepEqual(config.badImprint({ phone: "[PHONE]", kvk: "TODO", vat: "<vat>" }), [
    "NEXT_PUBLIC_IMPRINT_PHONE",
    "NEXT_PUBLIC_IMPRINT_KVK",
    "NEXT_PUBLIC_IMPRINT_VAT",
  ]);
  assert.deepEqual(config.badImprint({ phone: "0612345678", kvk: "1234", vat: "" }), [
    "NEXT_PUBLIC_IMPRINT_PHONE",
    "NEXT_PUBLIC_IMPRINT_KVK",
  ], "phone must be international (+...), KvK 8 digits");
  assert.deepEqual(config.imprintFrom({ NEXT_PUBLIC_IMPRINT_KVK: " 12345678 " }), { phone: "", kvk: "12345678", vat: "" });
  assert.deepEqual(config.badImprint({ phone: "", kvk: "1234 5678", vat: "NL 1234.56789 B01" }), [], "spaces and dots are fine");
  for (const vat of ["NLXXXXXXXXXB01", "ABCD", "XX00", "NL000000000B00", "NL12345678B01", "DEABCDEFGHI"])
    assert.deepEqual(config.badImprint({ phone: "", kvk: "", vat }), ["NEXT_PUBLIC_IMPRINT_VAT"], `VAT ${vat} rejected`);
  assert.deepEqual(config.badImprint({ phone: "", kvk: "00000000", vat: "" }), ["NEXT_PUBLIC_IMPRINT_KVK"], "all zeros rejected");
  assert.deepEqual(config.badImprint({ phone: "+31 20 123 4567 ext 2", kvk: "", vat: "" }), ["NEXT_PUBLIC_IMPRINT_PHONE"]);
  assert.deepEqual(config.normaliseImprint({ phone: "+31 6 12345678", kvk: "1234 5678", vat: "nl 123456789 b01" }), {
    phone: "+31 6 12345678",
    kvk: "12345678",
    vat: "NL123456789B01",
  });
});

await test("draft view only on preview (or LEGAL_DRAFT=1), never on production, never once details are set", async () => {
  assert.equal(config.legalDraft({}), false);
  assert.equal(config.legalDraft({ VERCEL_ENV: "preview" }), true);
  assert.equal(config.legalDraft({ LEGAL_DRAFT: "1" }), true);
  assert.equal(config.legalDraft({ VERCEL_ENV: "production" }), false);
  assert.equal(config.legalDraft({ VERCEL_ENV: "production", LEGAL_DRAFT: "1" }), false, "production wins");
  assert.equal(config.legalDraft({ VERCEL: "1", LEGAL_DRAFT: "1" }), false, "on Vercel only VERCEL_ENV=preview counts");
  assert.equal(config.legalDraft({ VERCEL_ENV: "development", LEGAL_DRAFT: "1" }), false);
  assert.equal(config.legalDraft({ VERCEL_ENV: "preview", ...CONTROLLER }), false, "real details: published, not a draft");
  assert.equal(config.apiOpen({ VERCEL_ENV: "preview", ALERTS_ENABLED: "1", NEXT_PUBLIC_ALERTS_ENABLED: "1" }, true), false, "draft never opens the API");
});

const loadConfig = (env) =>
  execFileSync(process.execPath, ["--input-type=module", "-e", "await import('./next.config.mjs')"], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
await test("next.config.mjs stops the build on a placeholder Impressum value, not on unset or real ones", async () => {
  assert.doesNotThrow(() => loadConfig({}));
  assert.doesNotThrow(() => loadConfig({ ...CONTROLLER, NEXT_PUBLIC_IMPRINT_PHONE: "+31 20 123 4567", NEXT_PUBLIC_IMPRINT_KVK: "12345678" }));
  assert.throws(() => loadConfig({ NEXT_PUBLIC_IMPRINT_KVK: "[KVK]" }), /NEXT_PUBLIC_IMPRINT_KVK/);
  assert.throws(() => loadConfig({ NEXT_PUBLIC_IMPRINT_VAT: "TBD" }), /NEXT_PUBLIC_IMPRINT_VAT/);
});

await test("postbuild: the privacy notice can publish independently of the Impressum", async () => {
  assert.deepEqual(PRIVACY_DIRS, ["privacy", "de/datenschutz", "imprint", "de/impressum"]);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "legal-out-"));
  const make = () => {
    for (const d of [...PRIVACY_DIRS, "train/ice-1"]) {
      fs.mkdirSync(path.join(tmp, d), { recursive: true });
      fs.writeFileSync(path.join(tmp, d, "index.html"), "x");
    }
  };
  try {
    make();
    assert.deepEqual(prunePrivacy(tmp, {}), { published: false, removed: PRIVACY_DIRS });
    for (const d of PRIVACY_DIRS) assert.ok(!fs.existsSync(path.join(tmp, d)), `${d} removed`);
    assert.ok(fs.existsSync(path.join(tmp, "train/ice-1/index.html")));
    make();
    assert.deepEqual(prunePrivacy(tmp, { VERCEL_ENV: "preview" }), { published: false, draft: true, removed: [] });
    make();
    assert.deepEqual(prunePrivacy(tmp, { VERCEL_ENV: "production", LEGAL_DRAFT: "1" }), { published: false, removed: PRIVACY_DIRS });
    make();
    const noAddress = { ...CONTROLLER, NEXT_PUBLIC_CONTROLLER_ADDRESS: "" };
    assert.deepEqual(prunePrivacy(tmp, noAddress), { published: true, removed: ["imprint", "de/impressum"] });
    assert.ok(fs.existsSync(path.join(tmp, "de/datenschutz/index.html")));
    assert.ok(!fs.existsSync(path.join(tmp, "de/impressum/index.html")));
    make();
    assert.deepEqual(prunePrivacy(tmp, { ...noAddress, VERCEL_ENV: "preview" }), { published: true, draft: true, removed: [] });
    make();
    assert.deepEqual(prunePrivacy(tmp, CONTROLLER), { published: true, removed: [] });
    assert.ok(fs.existsSync(path.join(tmp, "de/impressum/index.html")));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

await test("routes, language switch and dictionary group", async () => {
  const i18n = fs.readFileSync(path.join(ROOT, "lib/i18n.ts"), "utf8");
  assert.match(i18n, /imprint: "imprint"/);
  assert.match(i18n, /imprint: "impressum"/);
  assert.ok(fs.existsSync(path.join(ROOT, "app/(en)/imprint/page.tsx")));
  assert.ok(fs.existsSync(path.join(ROOT, "app/(de)/de/impressum/page.tsx")));
  const en = fs.readFileSync(path.join(ROOT, "lib/dict/privacy-en.ts"), "utf8");
  const shared = fs.readFileSync(path.join(ROOT, "lib/dict/en.ts"), "utf8");
  for (const k of ["nav.imprint", "imprint.h1", "legal.draft", "privacy.affiliate.p"]) {
    assert.ok(en.includes(`"${k}"`), `${k} in the legal group`);
    assert.ok(!shared.includes(`"${k}"`), `${k} not in the shared client dictionary`);
  }
  const page = fs.readFileSync(path.join(ROOT, "components/pages/ImprintPage.tsx"), "utf8");
  assert.ok(!/^\s*["']use client["']/.test(page), "server component");
  assert.match(page, /notFound\(\)/);
  const lib = fs.readFileSync(path.join(ROOT, "lib/privacy.ts"), "utf8");
  assert.match(lib, /AFFILIATE_NETWORKS: string\[\] = \[\];/, "no affiliate section until a programme is live");
  execFileSync(process.execPath, ["scripts/check-dict.mjs"], { cwd: ROOT, stdio: "pipe" });
});

await test("no personal details committed: .env.example leaves every legal value empty", async () => {
  const ex = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
  for (const name of [...Object.values(config.CONTROLLER_ENV), ...Object.values(config.IMPRINT_ENV)])
    assert.match(ex, new RegExp(`^${name}=$`, "m"), `${name}= is empty in .env.example`);
});

console.log(`legal: ok (${n} checks)`);
