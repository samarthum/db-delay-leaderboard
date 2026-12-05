#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const { canonical, stationKey } = createRequire(import.meta.url)("../lib/tripStops.cjs");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "last7-abroad.json");
const BASE = process.env.TRANSITOUS_UPSTREAM || "https://api.transitous.org/api";
const UA = "zugmonitor/1.0 (+https://zugmonitor.de)";
const KEEP_DAYS = 14,
  CLAMP_MIN = -10,
  CLAMP_MAX = 600;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const p2 = (n) => String(n).padStart(2, "0");
const BERLIN_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const BERLIN_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function wallToIso(dateStr, minOfDay) {
  const [y, mo, da] = dateStr.split("-").map(Number),
    d = new Date(Date.UTC(y, mo - 1, da) + minOfDay * 60000);
  const probe = new Date(
    `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:00Z`,
  );
  const parts = Object.fromEntries(BERLIN_PARTS.formatToParts(probe).map((x) => [x.type, x.value]));
  const offsetMs =
    Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute) - probe.getTime();
  return new Date(probe.getTime() - offsetMs).toISOString();
}

let lastReq = 0;
async function getJson(urlPath) {
  const wait = lastReq + 1200 - Date.now();
  if (wait > 0) await sleep(wait);
  lastReq = Date.now();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(`${BASE}${urlPath}`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
      });
      if (r.status === 429 || r.status >= 500) {
        await sleep(3000 * (attempt + 1));
        continue;
      }
      return r.ok ? await r.json() : null;
    } catch {
      await sleep(2000 * (attempt + 1));
    }
  }
  return null;
}

const iArg = process.argv.indexOf("--date"),
  argDate = iArg >= 0 && process.argv[iArg + 1] ? process.argv[iArg + 1] : BERLIN_DATE.format(new Date());
const nowMs = Date.now();
const stopsData = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "stops.json"), "utf8"));
const foreignData = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "foreign-stops.json"), "utf8"));
let existing = {
  generatedAt: null,
  source: "Transitous (open realtime feeds of European railways)",
  days: [],
  trains: {},
};
try {
  existing = JSON.parse(fs.readFileSync(OUT, "utf8"));
} catch {}

const targets = [];
for (const [name, f] of Object.entries(foreignData.trains || {})) {
  if (!f?.aid || !Array.isArray(f.s) || !f.s.length) continue;
  const after = f.s.filter((x) => x[1] !== null && x[1] > 0),
    before = f.s.filter((x) => x[2] !== null && x[2] < 0);
  const dest = after.length ? canonical(after.at(-1)[0], stopsData.foreign) : null,
    orig = before.length ? canonical(before[0][0], stopsData.foreign) : null;
  if (dest || orig) targets.push({ name, num: name.split(" ")[1], aid: f.aid, t: f.t, dest, orig });
}

const buckets = new Map();
for (const tr of targets) {
  const b = Math.floor((tr.t || 0) / 240),
    key = `${tr.aid}|${b}`;
  (buckets.get(key) ?? buckets.set(key, { aid: tr.aid, startMin: b * 240, trains: [] }).get(key)).trains.push(
    tr,
  );
}
console.error(`abroad_last7: date=${argDate}, targets=${targets.length}, boardCalls=${buckets.size}`);

let boardCalls = 0,
  tripCalls = 0,
  recordedArr = 0,
  recordedDep = 0;
function recordEnd(entry, places, targetName, keyName, mapKey, schedField, actField, live, legCanc) {
  if (!targetName) return 0;
  const p = places.find((x) => stationKey(canonical(x.name, stopsData.foreign)) === stationKey(targetName));
  if (!p?.[schedField]) return 0;
  const schedMs = Date.parse(p[schedField]),
    pCanc = Boolean(p.cancelled || legCanc);
  if (!pCanc && schedMs > nowMs) return 0;
  entry[keyName] = targetName;
  entry[mapKey] ??= {};
  if (pCanc) {
    entry[mapKey][argDate] = "x";
    return 1;
  }
  if (live && p[actField]) {
    const delay = Math.round((Date.parse(p[actField]) - schedMs) / 60000);
    if (delay >= CLAMP_MIN && delay <= CLAMP_MAX) {
      entry[mapKey][argDate] = delay;
      return 1;
    }
  }
  return 0;
}

for (const { aid, startMin, trains } of buckets.values()) {
  const board = await getJson(
    `/v6/stoptimes?stopId=${encodeURIComponent(aid)}&time=${encodeURIComponent(wallToIso(argDate, Math.max(0, startMin - 20)))}&window=16800&n=120&mode=HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL`,
  );
  boardCalls++;
  const stopTimes = board?.stopTimes || [];
  for (const tr of trains) {
    const re = new RegExp(`(^|\\D)${tr.num}$`),
      anchorIsoMs = Date.parse(wallToIso(argDate, tr.t));
    const hits = stopTimes
      .filter(
        (s) =>
          s.place?.scheduledDeparture &&
          (re.test(String(s.tripShortName || "")) || re.test(String(s.displayName || ""))) &&
          Math.abs(Date.parse(s.place.scheduledDeparture) - anchorIsoMs) <= 45 * 60000,
      )
      .sort(
        (x, y) =>
          Number(Boolean(y.realTime)) - Number(Boolean(x.realTime)) ||
          Math.abs(Date.parse(x.place.scheduledDeparture) - anchorIsoMs) -
            Math.abs(Date.parse(y.place.scheduledDeparture) - anchorIsoMs),
      );
    const chosen = hits[0],
      topCanc = Boolean(chosen?.cancelled || chosen?.tripCancelled);
    if (!chosen || (!chosen.realTime && !topCanc)) continue;
    const leg = (await getJson(`/v6/trip?tripId=${encodeURIComponent(chosen.tripId)}`))?.legs?.[0];
    tripCalls++;
    if (!leg) continue;
    const places = [leg.from, ...(leg.intermediateStops || []), leg.to].filter(Boolean),
      live = Boolean(leg.realTime),
      legCanc = Boolean(leg.cancelled || topCanc);
    if (!live && !legCanc) continue;
    const entry = (existing.trains[tr.name] ??= {});
    recordedArr += recordEnd(
      entry,
      places,
      tr.dest,
      "d",
      "arr",
      "scheduledArrival",
      "arrival",
      live,
      legCanc,
    );
    recordedDep += recordEnd(
      entry,
      places,
      tr.orig,
      "o",
      "dep",
      "scheduledDeparture",
      "departure",
      live,
      legCanc,
    );
  }
}

const cutoff = new Date(Date.parse(`${argDate}T12:00:00Z`) - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
const allDays = new Set(),
  cleanTrains = {};
for (const name of Object.keys(existing.trains).sort()) {
  const e = existing.trains[name],
    out = {};
  for (const [k, mk] of [
    ["o", "dep"],
    ["d", "arr"],
  ]) {
    if (!e[k] || !e[mk]) continue;
    const m = {};
    for (const d of Object.keys(e[mk]).sort())
      if (d >= cutoff) {
        m[d] = e[mk][d];
        allDays.add(d);
      }
    if (Object.keys(m).length) {
      out[k] = e[k];
      out[mk] = m;
    }
  }
  if (out.o || out.d) cleanTrains[name] = out;
}

fs.writeFileSync(
  OUT,
  `${JSON.stringify({ generatedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"), source: "Transitous (open realtime feeds of European railways)", days: [...allDays].sort(), trains: cleanTrains }, null, 2)}\n`,
);
console.log(
  `abroad_last7: date=${argDate} board=${boardCalls} trip=${tripCalls} recordedArr=${recordedArr} recordedDep=${recordedDep} trains=${Object.keys(cleanTrains).length}`,
);
