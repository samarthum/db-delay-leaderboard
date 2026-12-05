// Unit tests for lib/flixtrain.ts: which search queries open the FlixTrain hub, and how FLX train pages name the brand.
//
//   node tests/unit/flixtrain.mjs
//
// Compiles the file with the project's own tsc into a temp folder (CommonJS), like the other unit tests.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "gp-unit-"));
execFileSync(process.execPath, [path.join(ROOT, "node_modules/typescript/bin/tsc"), "--outDir", OUT, "--module", "commonjs", "--target", "es2022", "--moduleResolution", "node", "--skipLibCheck", path.join(ROOT, "lib/flixtrain.ts")], { stdio: "inherit" });
const require = createRequire(import.meta.url);
const fx = require(path.join(OUT, "flixtrain.js"));

let pass = 0;
let fail = 0;
const ok = (c, m) => {
  if (c) pass++;
  else {
    fail++;
    console.log("FAIL", m);
  }
};

// Submitted queries (no prefix): the brand, with or without words that do not change the page.
for (const q of ["flixtrain", "FlixTrain", "Flix", "flx", " FLIXTRAIN ", "flixtrain verspätung", "Flixtrain Verspaetung", "flix delays", "flixtrain entschädigung", "flixtrain pünktlichkeit", "FlixTrain heute"])
  ok(fx.asksForFlixTrain(q), `"${q}" opens the hub`);
// Not the hub: a train number, other brands, stations, a route, nothing.
for (const q of ["FLX 1237", "flx1237", "flixtrain 1237", "ICE 1541", "Flieden", "flixbus", "Berlin nach Köln", "flixtrain berlin", "", "fli", "verspätung"])
  ok(!fx.asksForFlixTrain(q), `"${q}" does not open the hub`);
// While typing (prefix): offer the hub from three letters on.
for (const q of ["fli", "flix", "flixt", "Flixtr", "flx"]) ok(fx.asksForFlixTrain(q, true), `typing "${q}" offers the hub`);
for (const q of ["fl", "f", "flixtrainx", "FLX 12", "flu"]) ok(!fx.asksForFlixTrain(q, true), `typing "${q}" does not offer the hub`);

// Common phrasings, submitted: punctuality, delays, rights, cancellations, live, a year next to another word.
for (const q of [
  "flixtrain pünktlich",
  "Flixtrain puenktlich",
  "flixtrain pünktlichkeit 2026",
  "Flixtrain Pünktlichkeit 2025",
  "flixtrain verspätet",
  "flixtrain zu spät",
  "FlixTrain zu spaet",
  "flixtrain fahrgastrechte",
  "flixtrain entschädigung beantragen",
  "flixtrain ausfall",
  "flixtrain ausgefallen",
  "flixtrain cancelled",
  "flixtrain live",
  "flix jetzt",
  "flixtrain aktuell",
  "flixtrain streik",
  "how late is flixtrain",
  "wie pünktlich ist flixtrain",
  "FlixTrain Verspätung heute",
  "flixtrain delays 2026",
  "flixtrain passenger rights",
])
  ok(fx.asksForFlixTrain(q), `"${q}" opens the hub`);
// Still not the hub: a year alone could be a train number, a train with extra words, a station, words without the brand.
for (const q of ["flixtrain 2026", "FLX 1237 verspätung", "flx 1237 live", "flixtrain 2026 berlin", "pünktlichkeit 2026", "zu spät", "flixtrain berlin verspätung", "flixtrain 12345 2026 delay"])
  ok(!fx.asksForFlixTrain(q), `"${q}" does not open the hub`);
// While typing a word after the whole brand, the hub stays offered from its first letter on.
for (const q of ["flixtrain v", "flixtrain ver", "flixtrain verspä", "flixtrain verspätun", "FlixTrain Verspätung", "flixtrain p", "flixtrain pünkt", "flixtrain zu sp", "flixtrain fahrg", "flixtrain entschädigung bea", "flix del", "flixtrain l", "wie pünktlich ist fli", "flixtrain verspätung h"])
  ok(fx.asksForFlixTrain(q, true), `typing "${q}" offers the hub`);
for (const q of ["fli v", "flixt ver", "flixtrain berl", "flixtrain 12", "flx 1237 v", "flixtrain q", "verspä"])
  ok(!fx.asksForFlixTrain(q, true), `typing "${q}" does not offer the hub`);
// Submitting a half-typed word is not the hub: the search goes on to its other results.
for (const q of ["flixtrain verspä", "flixtrain v"]) ok(!fx.asksForFlixTrain(q), `submitting "${q}" does not open the hub`);

// Phrasings from the German review (Dec 2026): prepositions and articles, plurals, the singular, compounds.
for (const q of [
  "entschädigung bei flixtrain",
  "Verspätung von FlixTrain",
  "die flixtrain verspätung",
  "der flixtrain",
  "flixtrain streiks",
  "flixtrain entschädigungen",
  "Flixtrain Entschaedigungen",
  "flixtrain erstattungen",
  "flixtrain fahrgastrecht",
  "flixtrain zugausfall",
  "Flixtrain Zugausfälle",
  "flixtrain zugausfaelle",
  "zugausfälle bei flixtrain",
])
  ok(fx.asksForFlixTrain(q), `"${q}" opens the hub`);
// The new words never open the hub without the brand, next to a train number or station, or for another brand.
for (const q of [
  "bei", "von der", "die bahn", "der zug", "von berlin", "zugausfall", "streiks", "entschädigungen",
  "flixtrain von berlin", "flixtrain bei hamburg", "flixtrain 1237 zugausfall", "FLX 1237 von Hamburg", "flx 1237 bei",
  "verspätung von flx 1237", "flixbus", "flixbus von berlin", "flixbus zugausfall", "entschädigung bei flixbus",
  "die flixbus verspätung",
])
  ok(!fx.asksForFlixTrain(q) && !fx.asksForFlixTrain(q, true), `"${q}" does not open the hub (submitted or typing)`);
for (const q of ["flixtrain zugaus", "entschädigung bei fli", "verspätung von flixt", "flixtrain erstattu"])
  ok(fx.asksForFlixTrain(q, true), `typing "${q}" offers the hub`);
// No station name opens the hub on its own or after the brand ("flixtrain Köln Hbf" is a station search), whether
// submitted or while typing, and every train number with the new words stays a train.
const stations = JSON.parse(fs.readFileSync(path.join(ROOT, "data/stations.json"), "utf8")).stations.map((s) => s.name);
const badStation = stations.filter(
  (n) =>
    fx.asksForFlixTrain(n) ||
    fx.asksForFlixTrain(n, true) ||
    fx.asksForFlixTrain(`flixtrain ${n}`) ||
    fx.asksForFlixTrain(`verspätung von ${n}`) ||
    fx.asksForFlixTrain(`flixtrain bei ${n}`),
);
ok(stations.length > 1000 && badStation.length === 0, `no station opens the hub (${stations.length} checked; ${badStation.slice(0, 5).join(", ")})`);
const flxNames = JSON.parse(fs.readFileSync(path.join(ROOT, "data/search/n-FLX.json"), "utf8")).nums.split(",");
const badTrain = flxNames.filter((n) =>
  ["", " zugausfall", " von hamburg", " bei", " die verspätung"].some(
    (w) => fx.asksForFlixTrain(`FLX ${n}${w}`) || fx.asksForFlixTrain(`flixtrain ${n}${w}`) || fx.asksForFlixTrain(`FLX ${n}${w}`, true),
  ),
);
ok(flxNames.length > 0 && badTrain.length === 0, `no FLX train number opens the hub (${flxNames.length} checked; ${badTrain.slice(0, 5).join(", ")})`);

ok(fx.brandedTrainName("FLX 1237") === "FlixTrain FLX 1237", "FLX train is branded");
ok(fx.brandedTrainName("ICE 1541") === "ICE 1541", "ICE keeps its name");
ok(fx.brandedTrainName("WB 2") === "WB 2", "WESTbahn keeps its name");
ok(fx.isFlixTrain("flx 10") && !fx.isFlixTrain("FLXX 1") && !fx.isFlixTrain("ICE 1"), "isFlixTrain");

fs.rmSync(OUT, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
