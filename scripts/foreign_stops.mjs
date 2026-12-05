import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const shared = createRequire(import.meta.url)("../lib/tripStops.cjs");
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const API = process.env.TRANSITOUS_API || "https://api.transitous.org/api";
const UA = "zugmonitor/1.0 (+https://zugmonitor.de)";
const RAIL = ["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL"];
const OUT = process.env.OUT || path.join(ROOT, "data/foreign-stops.json");
const LIMIT = Number(process.env.LIMIT || 0);
const DEADLINE = Date.now() + Number(process.env.DEADLINE_MIN || 45) * 60000;

const stops = JSON.parse(fs.readFileSync(path.join(ROOT, "data/stops.json"), "utf8"));
const outline = JSON.parse(fs.readFileSync(path.join(ROOT, "lib/germany.json"), "utf8")).rings;
const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : { stations: {}, trains: {} };
const fold = shared.fold;

function inGermany(lat, lon) {
  let inside = false;
  for (const ring of outline)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i],
        [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  return inside;
}

const UIC = {
  80: "DE",
  81: "AT",
  82: "LU",
  83: "IT",
  84: "NL",
  85: "CH",
  86: "DK",
  87: "FR",
  88: "BE",
  54: "CZ",
  51: "PL",
  55: "HU",
  74: "SE",
  76: "NO",
  78: "HR",
  79: "SI",
  56: "SK",
  71: "ES",
  70: "GB",
};
const BOXES = [
  ["NL", 50.75, 53.7, 3.3, 7.25],
  ["BE", 49.5, 51.5, 2.5, 6.4],
  ["LU", 49.44, 50.19, 5.73, 6.53],
  ["CH", 45.8, 47.81, 5.95, 10.5],
  ["AT", 46.37, 49.02, 9.53, 17.17],
  ["CZ", 48.55, 51.06, 12.09, 18.86],
  ["PL", 49.0, 54.84, 14.12, 24.15],
  ["DK", 54.55, 57.75, 8.0, 15.2],
  ["FR", 42.3, 51.1, -4.8, 8.25],
  ["IT", 36.6, 47.1, 6.6, 18.5],
  ["HU", 45.74, 48.59, 16.11, 22.9],
  ["SE", 55.3, 69.1, 11.0, 24.2],
  ["SI", 45.42, 46.88, 13.37, 16.6],
  ["HR", 42.4, 46.55, 13.5, 19.45],
  ["SK", 47.73, 49.61, 16.83, 22.57],
];
function countryOf(stopId, lat, lon) {
  const m = /DELFI_0*(\d{2})\d{5}$/.exec(stopId);
  if (m && UIC[m[1]] && UIC[m[1]] !== "DE") return UIC[m[1]];
  const byBox = BOXES.find(([, a, b, c, d]) => lat >= a && lat <= b && lon >= c && lon <= d);
  if (byBox) return byBox[0];
  const p = /^([a-z]{2})-/.exec(stopId);
  return p && p[1] !== "de" && p[1] !== "eu" ? p[1].toUpperCase() : null;
}

let last = 0,
  calls = 0;
async function get(p) {
  const wait = last + 1500 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  calls++;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(API + p, { headers: { "User-Agent": UA, Accept: "application/json" } }).catch(
      (e) => ({ ok: false, status: String(e) }),
    );
    if (r.ok) return r.json();
    if (r.status !== 429 && !(Number(r.status) >= 500)) throw new Error(`${r.status} ${p}`);
    await new Promise((res) => setTimeout(res, 10000 * (attempt + 1)));
  }
  throw new Error(`gave up ${p}`);
}

const BERLIN = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const clockMin = (iso) => {
  const p = Object.fromEntries(BERLIN.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return +p.hour * 60 + +p.minute;
};
const gapMin = (a, b) => Math.min(Math.abs(a - b) % 1440, 1440 - (Math.abs(a - b) % 1440));
const wordsOf = (s) =>
  String(s)
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/hauptbahnhof/g, "hbf")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const stopIds = {},
  boards = {};
async function stopFor(name) {
  if (name in stopIds) return stopIds[name];
  const want = wordsOf(name);
  let best = null;
  for (const h of await get(`/v1/geocode?type=STOP&text=${encodeURIComponent(name.replace(/[()]/g, " "))}`)) {
    if (h.type !== "STOP" || !(h.modes || []).some((m) => RAIL.includes(m)) || !inGermany(h.lat, h.lon))
      continue;
    const have = wordsOf(h.name);
    if (have[0] !== want[0]) continue;
    const score = want.filter((w) => have.includes(w)).length - 0.01 * have.length;
    if (!best || score > best.score) best = { id: h.id, score };
  }
  return (stopIds[name] = best ? best.id : null);
}

async function board(id) {
  if (!boards[id]) {
    const list = [];
    for (const k of [0, 1])
      list.push(
        ...((
          await get(
            `/v6/stoptimes?stopId=${encodeURIComponent(id)}&time=${new Date(Date.now() + k * 86400e3).toISOString()}&n=600&window=86400&mode=${RAIL.join(",")}`,
          )
        ).stopTimes || []),
      );
    boards[id] = list;
  }
  return boards[id];
}

const placesOf = (trip) => {
  const leg = trip.legs?.[0];
  return leg ? [leg.from, ...(leg.intermediateStops || []), leg.to].filter(Boolean) : [];
};

const germanNames = new Set(stops.stations.map(shared.stationKey)),
  LABELS = stops.foreign || [];
const canonical = (name) => shared.canonical(name, LABELS);
const stations = { ...(old.stations || {}) },
  trains = { ...(old.trains || {}) },
  today = new Date().toISOString().slice(0, 10);
let found = 0,
  noStop = 0,
  noRun = 0,
  onlyGerman = 0,
  failed = 0,
  stopped = 0;

const candidates = () =>
  stops.trains.flatMap(([tt, num, st, fi]) => {
    const fromAbroad = st[0][2] !== null && st[0][3] >= 20,
      toAbroad = fi != null;
    if (!fromAbroad && !toAbroad) return [];
    const anchors = (fromAbroad ? st.slice(0, 4) : st.slice(-4).reverse())
      .filter((s) => (s[1] ?? s[2]) !== null)
      .map((s) => ({ name: stops.stations[s[0]], t: s[1] ?? s[2], off: s[8] }));
    return [
      { name: `${tt} ${num}`, tt, num, anchors, german: new Set(st.map((s) => fold(stops.stations[s[0]]))) },
    ];
  });

const list = process.env.NORMALIZE_ONLY
  ? []
  : candidates().sort((x, y) =>
      String(trains[x.name]?.seen ?? "").localeCompare(String(trains[y.name]?.seen ?? "")),
    );
for (const c of LIMIT ? list.slice(0, LIMIT) : list) {
  if (Date.now() > DEADLINE) {
    stopped++;
    continue;
  }
  try {
    const re = new RegExp(`(^|\\D)${c.num}$`);
    let best = null,
      anchor = null,
      anyStop = false;
    for (const a of c.anchors) {
      const id = await stopFor(a.name);
      if (!id) continue;
      anyStop = true;
      const cands = (await board(id)).filter(
        (s) =>
          (re.test(String(s.tripShortName || "")) || re.test(String(s.displayName || ""))) &&
          s.place?.scheduledDeparture &&
          gapMin(clockMin(s.place.scheduledDeparture), a.t) <= 40,
      );
      if (!cands.length) continue;
      const seenTrip = new Set();
      for (const s of cands) {
        if (seenTrip.has(s.tripId) || seenTrip.size >= 2) continue;
        seenTrip.add(s.tripId);
        const places = placesOf(await get(`/v6/trip?tripId=${encodeURIComponent(s.tripId)}`));
        if (!best || places.length > best.places.length) best = { places, board: s, id };
        if (places.some((p) => !inGermany(p.lat, p.lon))) break;
      }
      anchor = a;
      break;
    }
    if (!best) {
      if (anyStop) noRun++;
      else noStop++;
      continue;
    }
    const base = Date.parse(best.board.place.scheduledDeparture) / 60000,
      abroad = [];
    for (const p of best.places) {
      if (c.german.has(fold(p.name)) || germanNames.has(shared.stationKey(p.name)) || inGermany(p.lat, p.lon))
        continue;
      const cc = countryOf(p.stopId || "", p.lat, p.lon);
      if (!cc) continue;
      const off = (iso) => (iso ? Math.round(Date.parse(iso) / 60000 - base) : null);
      const arr = p === best.places[0] ? null : off(p.scheduledArrival),
        dep = p === best.places.at(-1) ? null : off(p.scheduledDeparture);
      if (arr === null && dep === null) continue;
      const name = canonical(p.name);
      abroad.push([name, arr, dep]);
      stations[name] = [cc, p.stopId];
    }
    if (!abroad.length) {
      onlyGerman++;
      continue;
    }
    trains[c.name] = { at: anchor.name, t: anchor.t, aid: best.id, seen: today, s: abroad };
    found++;
  } catch (e) {
    failed++;
    console.log("error", c.name, e.message);
  }
}

{
  const byKey = new Map();
  for (const n of new Set([
    ...Object.keys(stations),
    ...Object.values(trains).flatMap((t) => t.s.map((x) => x[0])),
  ])) {
    const k = shared.stationKey(n),
      label = LABELS.find((l) => shared.stationKey(l) === k),
      pick = canonical(label || n),
      cur = byKey.get(k);
    if (
      !cur ||
      (!label && !cur.label && shared.spellingCost(pick) < shared.spellingCost(cur.name)) ||
      (label && !cur.label)
    )
      byKey.set(k, { name: pick, label: Boolean(label) });
  }
  const show = (n) => byKey.get(shared.stationKey(n)).name,
    merged = {};
  for (const [n, v] of Object.entries(stations)) if (!merged[show(n)] || n === show(n)) merged[show(n)] = v;
  for (const k of Object.keys(stations)) delete stations[k];
  Object.assign(stations, merged);
  for (const t of Object.values(trains))
    t.s = t.s.filter(([n]) => !germanNames.has(shared.stationKey(n))).map(([n, a, d]) => [show(n), a, d]);
  for (const n of Object.keys(stations)) if (germanNames.has(shared.stationKey(n))) delete stations[n];
}

fs.writeFileSync(
  OUT,
  JSON.stringify({
    generatedAt: new Date().toISOString(),
    source: "Transitous (transitous.org), timetables of each country's railway",
    stations: Object.fromEntries(Object.entries(stations).sort()),
    trains: Object.fromEntries(Object.entries(trains).sort()),
  }) + "\n",
);
const byCc = {};
for (const t of Object.values(trains))
  for (const [n] of t.s) byCc[stations[n]?.[0]] = (byCc[stations[n]?.[0]] || 0) + 1;
console.log(
  `foreign stops: ${list.length} trains, ${stopped} left for the next run (time limit), found ${found}, anchor stop unknown ${noStop}, not running in the next 2 days ${noRun}, no stop abroad ${onlyGerman}, errors ${failed}; file has ${Object.keys(trains).length} trains, ${Object.keys(stations).length} stations abroad; ${calls} calls`,
);
console.log("train-stops by country:", JSON.stringify(byCc));
console.log("anchor ids:", JSON.stringify(stopIds));
