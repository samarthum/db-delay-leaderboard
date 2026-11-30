#!/usr/bin/env node
/**
 * Daily recorder of cross-border train delays at their real foreign terminus / origin, from Transitous.
 *
 * piebro/deutsche-bahn-data (scripts/last7.py) only records German stations, so for ICE 220 (Frankfurt -> Amsterdam)
 * DB's last stop is Oberhausen Hbf. Transitous keeps same-day realtime delays across European rail feeds (NS/OpenOV,
 * SNCB, SBB, ÖBB, SNCF, etc.) until late evening. Running this script once nightly (~23:35 Berlin, via
 * .github/workflows/abroad-last7.yml) captures each day's actual arrival delay at the real final stop abroad (and
 * actual departure delay at the real foreign origin) into data/last7-abroad.json (rolling 14-day window).
 *
 * scripts/copy-search.mjs merges data/last7-abroad.json into public/last7/*.json at build time.
 *
 * Usage:
 *   node scripts/abroad_last7.mjs                     # today in Europe/Berlin
 *   node scripts/abroad_last7.mjs --date 2026-11-30   # specific Berlin date
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const { canonical, stationKey } = createRequire(import.meta.url)("../lib/tripStops.cjs");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "last7-abroad.json");
const BASE = process.env.TRANSITOUS_UPSTREAM || "https://api.transitous.org/api";
const UA = "zugmonitor/1.0 (+https://zugmonitor.de)";
const DELAY_MS = 1200; // polite spacing for Transitous
const KEEP_DAYS = 14;
const CLAMP_MIN = -10;
const CLAMP_MAX = 600;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const p2 = (n) => String(n).padStart(2, "0");

const BERLIN_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" });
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
  const [y, mo, da] = dateStr.split("-").map(Number);
  const baseUtc = Date.UTC(y, mo - 1, da) + minOfDay * 60000;
  const d = new Date(baseUtc);
  const wall = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:00`;
  const probe = new Date(`${wall}Z`);
  const parts = {};
  for (const x of BERLIN_PARTS.formatToParts(probe)) parts[x.type] = x.value;
  const berlinAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
  const offsetMs = berlinAsUtc - probe.getTime();
  return new Date(probe.getTime() - offsetMs).toISOString();
}

let lastReq = 0;
async function getJson(urlPath) {
  const wait = lastReq + DELAY_MS - Date.now();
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
      if (!r.ok) return null;
      return await r.json();
    } catch {
      await sleep(2000 * (attempt + 1));
    }
  }
  return null;
}

const argDate = (() => {
  const i = process.argv.indexOf("--date");
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : BERLIN_DATE.format(new Date());
})();
const nowMs = Date.now();

const stopsData = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "stops.json"), "utf8"));
const foreignData = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "foreign-stops.json"), "utf8"));
let existing = { generatedAt: null, source: "Transitous (open realtime feeds of European railways)", days: [], trains: {} };
try {
  existing = JSON.parse(fs.readFileSync(OUT, "utf8"));
} catch {
  /* fresh file */
}

// Build list of target trains with a foreign destination and/or foreign origin.
const targets = [];
for (const [name, f] of Object.entries(foreignData.trains || {})) {
  if (!f || !f.aid || !Array.isArray(f.s) || !f.s.length) continue;
  const after = f.s.filter((x) => x[1] !== null && x[1] > 0);
  const before = f.s.filter((x) => x[2] !== null && x[2] < 0);
  const dest = after.length ? canonical(after[after.length - 1][0], stopsData.foreign) : null;
  const orig = before.length ? canonical(before[0][0], stopsData.foreign) : null;
  if (!dest && !orig) continue;
  targets.push({ name, num: name.split(" ")[1], aid: f.aid, t: f.t, dest, orig });
}

// Group stoptimes queries by (aid, 4-hour bucket) so one board call covers multiple trains at the same border hub.
const buckets = new Map();
for (const tr of targets) {
  const b = Math.floor((tr.t || 0) / 240);
  const key = `${tr.aid}|${b}`;
  if (!buckets.has(key)) buckets.set(key, { aid: tr.aid, startMin: b * 240, trains: [] });
  buckets.get(key).trains.push(tr);
}

console.error(`abroad_last7: date=${argDate}, targets=${targets.length}, boardCalls=${buckets.size}`);

let boardCalls = 0;
let tripCalls = 0;
let recordedArr = 0;
let recordedDep = 0;

for (const { aid, startMin, trains } of buckets.values()) {
  const iso = wallToIso(argDate, Math.max(0, startMin - 20));
  const board = await getJson(
    `/v6/stoptimes?stopId=${encodeURIComponent(aid)}&time=${encodeURIComponent(iso)}&window=16800&n=120&mode=HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL`,
  );
  boardCalls++;
  const stopTimes = (board && board.stopTimes) || [];
  for (const tr of trains) {
    const re = new RegExp(`(^|\\D)${tr.num}$`);
    const anchorIsoMs = Date.parse(wallToIso(argDate, tr.t));
    const hits = stopTimes.filter((s) => {
      if (!s.place || !s.place.scheduledDeparture) return false;
      if (!re.test(String(s.tripShortName || "")) && !re.test(String(s.displayName || ""))) return false;
      return Math.abs(Date.parse(s.place.scheduledDeparture) - anchorIsoMs) <= 45 * 60000;
    });
    if (!hits.length) continue;
    hits.sort(
      (x, y) =>
        Number(Boolean(y.realTime)) - Number(Boolean(x.realTime)) ||
        Math.abs(Date.parse(x.place.scheduledDeparture) - anchorIsoMs) - Math.abs(Date.parse(y.place.scheduledDeparture) - anchorIsoMs),
    );
    const chosen = hits[0];
    // Skip non-realtime scheduled-only entries unless cancelled: never pretend an unmeasured run was 0 min late.
    const topCanc = Boolean(chosen.cancelled || chosen.tripCancelled);
    if (!chosen.realTime && !topCanc) continue;

    const trip = await getJson(`/v6/trip?tripId=${encodeURIComponent(chosen.tripId)}`);
    tripCalls++;
    const leg = trip && (trip.legs || [])[0];
    if (!leg) continue;
    const places = [leg.from, ...(leg.intermediateStops || []), leg.to].filter(Boolean);
    const live = Boolean(leg.realTime);
    const legCanc = Boolean(leg.cancelled || topCanc);
    if (!live && !legCanc) continue;

    const entry = (existing.trains[tr.name] ??= {});
    if (tr.dest) {
      const p = places.find((x) => stationKey(canonical(x.name, stopsData.foreign)) === stationKey(tr.dest));
      if (p && p.scheduledArrival) {
        const schedMs = Date.parse(p.scheduledArrival);
        const pCanc = Boolean(p.cancelled || legCanc);
        // Only record an arrival once the train was scheduled to have arrived (or is already cancelled).
        if (pCanc || schedMs <= nowMs) {
          entry.d = tr.dest;
          entry.arr ??= {};
          if (pCanc) {
            entry.arr[argDate] = "x";
            recordedArr++;
          } else if (live && p.arrival) {
            const delay = Math.round((Date.parse(p.arrival) - schedMs) / 60000);
            if (delay >= CLAMP_MIN && delay <= CLAMP_MAX) {
              entry.arr[argDate] = delay;
              recordedArr++;
            }
          }
        }
      }
    }
    if (tr.orig) {
      const p = places.find((x) => stationKey(canonical(x.name, stopsData.foreign)) === stationKey(tr.orig));
      if (p && p.scheduledDeparture) {
        const schedMs = Date.parse(p.scheduledDeparture);
        const pCanc = Boolean(p.cancelled || legCanc);
        if (pCanc || schedMs <= nowMs) {
          entry.o = tr.orig;
          entry.dep ??= {};
          if (pCanc) {
            entry.dep[argDate] = "x";
            recordedDep++;
          } else if (live && p.departure) {
            const delay = Math.round((Date.parse(p.departure) - schedMs) / 60000);
            if (delay >= CLAMP_MIN && delay <= CLAMP_MAX) {
              entry.dep[argDate] = delay;
              recordedDep++;
            }
          }
        }
      }
    }
  }
}

// Prune days older than KEEP_DAYS and drop empty train entries.
const cutoff = new Date(Date.parse(`${argDate}T12:00:00Z`) - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
const allDays = new Set();
const cleanTrains = {};
for (const name of Object.keys(existing.trains).sort()) {
  const e = existing.trains[name];
  const out = {};
  if (e.o && e.dep) {
    const dep = {};
    for (const d of Object.keys(e.dep).sort()) {
      if (d >= cutoff) {
        dep[d] = e.dep[d];
        allDays.add(d);
      }
    }
    if (Object.keys(dep).length) {
      out.o = e.o;
      out.dep = dep;
    }
  }
  if (e.d && e.arr) {
    const arr = {};
    for (const d of Object.keys(e.arr).sort()) {
      if (d >= cutoff) {
        arr[d] = e.arr[d];
        allDays.add(d);
      }
    }
    if (Object.keys(arr).length) {
      out.d = e.d;
      out.arr = arr;
    }
  }
  if (out.o || out.d) cleanTrains[name] = out;
}

const out = {
  generatedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
  source: "Transitous (open realtime feeds of European railways)",
  days: [...allDays].sort(),
  trains: cleanTrains,
};
fs.writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`);
console.log(
  `abroad_last7: date=${argDate} board=${boardCalls} trip=${tripCalls} recordedArr=${recordedArr} recordedDep=${recordedDep} trains=${Object.keys(cleanTrains).length}`,
);
