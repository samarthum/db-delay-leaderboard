// Unit tests for the commuter-allowance pages: lib/commuteTax.ts (rules, 2026 tariff), data/commute-routes.json and,
// when out/ exists (after `npm run build`), the built hub and route pages.
//
//   node tests/unit/commute.mjs
//
// Compiles lib/commuteTax.ts with the project's own tsc into a temp folder (CommonJS). No browser needed.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "gp-unit-"));
execFileSync(process.execPath, [path.join(ROOT, "node_modules/typescript/bin/tsc"), "--outDir", OUT, "--module", "commonjs", "--target", "es2022", "--moduleResolution", "node", "--skipLibCheck", path.join(ROOT, "lib/commuteTax.ts")], { stdio: "inherit" });
const require = createRequire(import.meta.url);
const ct = require(path.join(OUT, "commuteTax.js"));

let pass = 0;
let fail = 0;
const ok = (c, m) => {
  if (c) pass++;
  else {
    fail++;
    console.log("FAIL", m);
  }
};

// Rates: only full km, 38 ct from km 1 in 2026; 2025 split at km 21.
ok(ct.perDay(32.9) === 12.16, "2026: 32.9 km -> 32 km x 0.38 = 12.16");
ok(ct.perDay(0.9) === 0, "under 1 km: nothing");
ok(ct.perDay(20, 2025) === 6, "2025: 20 km x 0.30 = 6.00");
ok(ct.perDay(32, 2025) === 10.56, "2025: 20 x 0.30 + 12 x 0.38 = 10.56");
// Year, cap, tickets, lump sum.
let r = ct.commute(32.1, 220);
ok(r.allowance === 2675.2 && !r.capped && r.claim === 2675.2 && r.overFlat === 1445.2, "Potsdam-Berlin: 2,675.20, 1,445.20 over the lump sum");
r = ct.commute(65, 220);
ok(r.raw === 5434 && r.allowance === 4500 && r.capped, "65 km: capped at 4,500");
r = ct.commute(65, 220, 6000);
ok(r.usesTickets && r.claim === 6000, "tickets above the cap count in full");
r = ct.commute(7.4, 220, 756);
ok(r.allowance === 585.2 && r.usesTickets && r.claim === 756 && r.overFlat === -474, "7 km: Deutschlandticket (756) beats the allowance (585.20)");
// Hand-typed amounts in either language style.
for (const [v, want] of [["2.000", 2000], ["1,200", 1200], ["1.200,50", 1200.5], ["1,234.5", 1234.5], ["32,5", 32.5], ["32.5", 32.5], ["756", 756], ["756,00", 756], ["€ 63", 63], ["abc", 0], ["", 0], ["1.234.567", 1234567], ["0,756", 0.756], ["0.500", 0.5]])
  ok(ct.parseAmount(v) === want, `parseAmount("${v}") = ${want}`);
for (const [v, want] of [["1.234", 1.234], ["32,5", 32.5], ["32", 32]])
  ok(ct.parseAmount(v, true) === want, `parseAmount("${v}", decimal only) = ${want}`);
r = ct.commute(10, 0, 756);
ok(r.allowance === 0 && r.usesTickets, "0 days: tickets only");
// § 32a 2026 tariff at the zone edges and in each zone (values from the formula in the law).
const tax = ct.incomeTax2026;
ok(tax(12348) === 0, "Grundfreibetrag: no tax");
ok(tax(17799) === 1034, "zone 2 end: 1,034");
ok(tax(40000) === 7209, "40,000: 7,209");
ok(tax(69878) === 18213, "zone 3 end: 18,213");
ok(tax(100000) === 30864, "100,000: 0.42 x - 11,135.63");
ok(tax(300000) === 115529, "300,000: 0.45 x - 19,470.38");
ok(ct.taxBack(40000, 1445.2) === tax(40000) - tax(40000 - 1445.2), "tax saved is the tariff difference");
ok(ct.taxBack(40000, -100) === 0, "below the lump sum: nothing saved");
// Money formatting: German NBSP before €.
ok(ct.euro(2675.2, "de") === "2.675 €" && ct.euro(2675.2, "en") === "€2,675", "euro formatting");

// Data: unique slugs, plausible distances.
const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data/commute-routes.json"), "utf8"));
const slugs = data.routes.map((x) => x.slug);
ok(new Set(slugs).size === slugs.length, "route slugs are unique");
const stations = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, "data/stations.json"), "utf8")).stations.map((s) => s.name));
for (const x of data.routes) {
  ok(/^[a-z0-9-]+$/.test(x.slug), `${x.slug}: slug is plain`);
  ok(x.km >= 5 && x.km <= 130, `${x.slug}: distance ${x.km} km is plausible`);
  ok(stations.has(x.from) && stations.has(x.to), `${x.slug}: both stations are in data/stations.json`);
}

// Built pages (skipped without out/).
const out = path.join(ROOT, "out");
if (fs.existsSync(out)) {
  const read = (p) => fs.readFileSync(path.join(out, p, "index.html"), "utf8");
  for (const [hub, lang] of [["commuter-allowance", "en"], ["de/pendlerpauschale", "de"]]) {
    const html = read(hub);
    ok(html.includes('data-testid="ct-calc"') && html.includes('data-testid="ct-routes"'), `${lang} hub: calculator and route list`);
    for (const s of slugs) ok(html.includes(`/${hub}/${s}/`), `${lang} hub links ${s}`);
    for (const s of slugs) {
      const p = read(`${hub}/${s}`);
      ok(!/km( |&nbsp;| )km/.test(p), `${lang} ${s}: no doubled km`);
      ok(p.includes('data-testid="ct-facts"') && p.includes('data-testid="ct-calc"'), `${lang} ${s}: facts and calculator`);
      ok(!/\{\w+\}/.test(p.replace(/<script[\s\S]*?<\/script>/g, "")), `${lang} ${s}: no unfilled placeholder`);
      // Every internal link on the page goes to a built page.
      for (const [, href] of p.matchAll(/href="(\/[^"#?]*)/g)) {
        if (href.startsWith("/_next/") || /\.(png|svg|ico|webmanifest|txt|xml|json|css|js)$/.test(href)) continue;
        ok(fs.existsSync(path.join(out, href, "index.html")) || fs.existsSync(path.join(out, href)), `${lang} ${s}: link ${href} exists`);
      }
    }
  }
  // Capped routes never state a yearly figure that contradicts the per-day one.
  const capped = read("commuter-allowance/bremen-hamburg"), cappedDe = read("de/pendlerpauschale/bremen-hamburg");
  ok(/<title>[^<]*a day/.test(capped) && /<title>[^<]*pro Tag/.test(cappedDe), "capped route: title gives the day figure");
  ok(capped.includes("by own or company car") && cappedDe.includes("mit eigenem Auto oder Dienstwagen"), "capped route: car figure labelled");
  // Station delays and arrival counts match each linked station page (merged the same way).
  for (const s of slugs) {
    const p = read(`commuter-allowance/${s}`);
    if (!p.includes('data-testid="ct-train"')) continue;
    for (const [, href] of p.matchAll(/href="\/station\/([^"/]+)\/"/g)) {
      const d = read(`station/${href}`).match(/([\d.]+) min (?:average delay|late on average)[^"]*?across all ([\d,]+) arrivals/);
      ok(d && p.includes(`${d[1]}`) && p.includes(d[2]), `${s}: ${href} delay ${d?.[1]} and ${d?.[2]} arrivals match the station page`);
    }
  }
  for (const [hub] of [["commuter-allowance"], ["de/pendlerpauschale"]])
    for (const s of slugs) {
      const d = read(`${hub}/${s}`).match(/<meta name="description" content="([^"]*)"/);
      ok(d && d[1].replace(/&[a-z#0-9]+;/g, "x").length <= 160, `${hub} ${s}: description at most 160 characters`);
    }
  const map = fs.readFileSync(path.join(out, "sitemap.xml"), "utf8");
  ok(map.includes("/commuter-allowance/potsdam-berlin/") && map.includes("/de/pendlerpauschale/potsdam-berlin/"), "sitemap lists the route pages");
}

console.log(`commute: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
