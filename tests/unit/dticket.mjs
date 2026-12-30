// Unit tests for lib/dticket.ts (Deutschlandticket sections on ICE/IC, price switch, expiry by date).
//
//   node tests/unit/dticket.mjs
//
// Compiles lib/dticket.ts and what it imports with the project's own tsc into a temp folder (CommonJS) and runs it
// against the real data/ files, so it also catches a station renamed in data/stops.json: every station a section
// lists must exist there, and every section without named trains must match at least one train with a page.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "gp-unit-"));
execFileSync(process.execPath, [path.join(ROOT, "node_modules/typescript/bin/tsc"), "--outDir", OUT, "--module", "commonjs", "--target", "es2022", "--moduleResolution", "node", "--esModuleInterop", "--resolveJsonModule", "--skipLibCheck", path.join(ROOT, "lib/dticket.ts")], { stdio: "inherit" });
process.chdir(ROOT);
const require = createRequire(import.meta.url);
const dt = require(path.join(OUT, "dticket.js"));

let pass = 0;
let fail = 0;
const ok = (c, m) => {
  if (c) pass++;
  else {
    fail++;
    console.log("FAIL", m);
  }
};
const ids = (train, day) => dt.dtForTrain(train, undefined, day).map((r) => r.sec.id).join(",");

// Every station a section names exists in the data (a typo would silently drop trains).
const stops = JSON.parse(fs.readFileSync(path.join(ROOT, "data/stops.json"), "utf8"));
const known = new Set(stops.stations);
for (const s of dt.DT_SECTIONS) {
  for (const st of [...s.stations, ...(s.must ?? [])]) ok(known.has(st), `${s.id}: station "${st}" is in data/stops.json`);
  // Trains named by DB can be newer than the monthly data (ICE 1030/1031 run to Rostock only since 13 Dec 2026).
  if (!s.trains) ok(dt.trainsOnSection(s).length > 0, `${s.id}: at least one train with a page runs on it`);
  ok(/^\d{4}-\d{2}-\d{2}$/.test(s.until), `${s.id}: until is a date`);
}

const D = "2026-12-30";
// Rostock – Stralsund: IC and ICE, whole stretch.
ok(ids("IC 2260", D) === "rostock-stralsund", `IC 2260 on Rostock–Stralsund (${ids("IC 2260", D)})`);
{
  const r = dt.dtForTrain("IC 2260", undefined, D)[0];
  ok(r && r.from === "Rostock Hbf" && r.to === "Stralsund Hbf", `IC 2260 stretch Rostock–Stralsund (${r && r.from}–${r && r.to})`);
}
// Rostock – Hamburg: only ICE 1030/1031 since 13 Dec 2026 (ICE 1520/1521 before), for this timetable.
{
  const rh = dt.DT_SECTIONS.find((s) => s.id === "rostock-hamburg");
  ok(rh.trains.join() === "ICE 1030,ICE 1031", `Rostock–Hamburg names ICE 1030/1031 (${rh.trains})`);
  ok(dt.untilKey(rh) === "dt.untilTimetable", "Rostock–Hamburg says 'in the current timetable'");
  ok(dt.activeSections("2027-12-11").includes(rh) && !dt.activeSections("2027-12-12").includes(rh), "Rostock–Hamburg drops with the timetable");
  ok(!dt.trainsOnSection(rh).some((t) => !rh.trains.includes(t.name)), "Rostock–Hamburg lists only its named trains");
  for (const n of ["ICE 1520", "ICE 1521"]) ok(!ids(n, D).includes("rostock-hamburg"), `${n} no longer on Rostock–Hamburg`);
}
// Erfurt – Gera: still in the tariff terms, but the IC no longer runs (13 Dec 2026), so it is only an earlier section.
ok(!dt.DT_SECTIONS.some((s) => s.id === "erfurt-gera") && dt.DT_ENDED.some((e) => e.from === "Erfurt" && e.to === "Gera"), "Erfurt–Gera is an earlier section");
ok(ids("IC 2150", D) === "", "IC 2150 (Gera–Kassel) gets no row");
// No ICE on IC-only sections.
for (const id of ["bremen-norddeich", "stuttgart-konstanz", "dresden-chemnitz"])
  ok(dt.trainsOnSection(dt.DT_SECTIONS.find((s) => s.id === id)).every((t) => t.name.startsWith("IC ")), `${id}: IC only`);
// A train far from every section gets nothing.
ok(ids("ICE 1541", D) === "", "ICE 1541 (Hamburg–Berlin) gets no row");
ok(ids("EC 114", D) === "", "EC 114 gets no row");

// Run patterns: a reused train number never mixes stops of two runs, and a pattern other than the page's route says so.
const trains = JSON.parse(fs.readFileSync(path.join(ROOT, "data/stops.json"), "utf8")).trains;
const byName = new Map(trains.map((t) => [`${t[0]} ${t[1]}`, t]));
const route = (name, o, d) => dt.dtForTrain(name, { origin: o, dest: d }, D);
ok(ids("IC 2843", D) === "", "IC 2843: 3 runs via Freiberg–Chemnitz in a year is a one-off, no row");
// Train-page placement. stops.json merges every run under a number, so these pin the cases the reviews caught.
const is = (r, from, to, other) => r && r.from === from && r.to === to && r.otherRuns === other;
const show = (r) => JSON.stringify(r && { from: r.from, to: r.to, otherRuns: r.otherRuns });
for (const [n, o, d, from, to] of [
  ["IC 2270", "Chemnitz Hbf", "Rostock Hbf", "Chemnitz Hbf", "Dresden Hbf"],
  ["IC 2271", "Rostock Hbf", "Chemnitz Hbf", "Dresden Hbf", "Chemnitz Hbf"],
  ["ICE 1036", "Köln Hbf", "Ostseebad Binz", "Rostock Hbf", "Stralsund Hbf"],
  ["IC 1734", "Bremen Hbf", "Emden Außenhafen", "Bremen Hbf", "Emden Außenhafen"],
  ["IC 2431", "Emden Außenhafen", "Cottbus Hbf", "Emden Außenhafen", "Bremen Hbf"],
  ["IC 2385", "Stuttgart Hbf", "Konstanz", "Stuttgart Hbf", "Konstanz"],
]) {
  const r = route(n, o, d)[0];
  ok(is(r, from, to, false), `${n} (${o}–${d} page): ${from}–${to}, plain (${show(r)})`);
}
// Another run under the number covers the section: no line on that train's page.
for (const [n, o, d] of [
  ["IC 2604", "Dresden Hbf", "Magdeburg Hbf"],
  ["IC 2579", "Rostock Hbf", "Dresden Hbf"],
  ["IC 2260", "Hamburg Hbf", "Rostock Hbf"],
  ["IC 2572", "Dresden Hbf", "Berlin-Lichtenberg"],
  ["IC 2845", "Hannover Hbf", "Köln Hbf"],
  ["IC 2863", "Norddeich Mole", "Köln Hbf"],
]) {
  const r = route(n, o, d);
  ok(r.length > 0 && r.every((x) => x.otherRuns), `${n} (${o}–${d} page): otherRuns, no line (${JSON.stringify(r.map((x) => x.otherRuns))})`);
}
{
  const q = route("IC 2260", "Hamburg Hbf", "Ostseebad Binz")[0];
  ok(q && q.otherRuns === false, "IC 2260 (Hamburg–Binz page): plain row");
  const r = route("IC 181", "Stuttgart Hbf", "Zürich HB");
  ok(r.length === 1 && r[0].otherRuns === false, `IC 181 to Zürich (ends abroad): plain Gäubahn row (${show(r[0])})`);
}
ok(byName.has("IC 2843") && byName.has("IC 2604"), "fixture trains still in data");
// The page text has no singular forms: the count of sections must never be 1 on any day.
for (let d = new Date("2026-12-01"); d <= new Date("2028-01-02"); d.setDate(d.getDate() + 1)) {
  const day = d.toISOString().slice(0, 10);
  ok(dt.activeSections(day).length !== 1, `not exactly one section on ${day}`);
}

// Expiry: the 2027 tariff terms carry the sections over New Year; everything drops on 1 Jan 2028.
for (const day of ["2026-12-31", "2027-01-01"]) ok(dt.activeSections(day).length === 5, `5 sections on ${day} (${dt.activeSections(day).length})`);
ok(ids("IC 2260", "2027-01-01") === "rostock-stralsund", "IC 2260 row stays on 1 Jan 2027");
ok(dt.activeSections("2028-01-01").length === 0, "no sections on 1 Jan 2028");
ok(dt.expiredSections("2028-01-01").length === dt.DT_SECTIONS.length, "all expired on 1 Jan 2028");
ok(ids("IC 2260", "2028-01-01") === "", "IC 2260 row gone on 1 Jan 2028");

// Price: 63 € through 2026, 66.80 € from 2027.
ok(dt.dtPriceNow("2026-12-31") === 63 && dt.dtNextPrice("2026-12-31") === 66.8, "price 63, next 66.80 on 31 Dec");
ok(dt.dtPriceNow("2027-01-01") === 66.8 && dt.dtNextPrice("2027-01-01") === null, "price 66.80, no next on 1 Jan");
ok(dt.fmtEuro(66.8, "en") === "€66.80", `EN euro (${dt.fmtEuro(66.8, "en")})`);
ok(dt.fmtEuro(63, "en") === "€63", `EN whole euro (${dt.fmtEuro(63, "en")})`);
ok(dt.fmtEuro(66.8, "de") === "66,80 €", `DE euro (${dt.fmtEuro(66.8, "de")})`);

// DT_TODAY overrides the build date (used to test the page states).
process.env.DT_TODAY = "2027-02-01";
ok(dt.dtToday() === "2027-02-01", "DT_TODAY override");
delete process.env.DT_TODAY;
ok(/^\d{4}-\d{2}-\d{2}$/.test(dt.dtToday()), "dtToday is a date");

fs.rmSync(OUT, { recursive: true, force: true });
console.log(`dticket unit: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
