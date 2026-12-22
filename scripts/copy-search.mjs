import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";

const { stationKey, tripStops } = createRequire(import.meta.url)("../lib/tripStops.cjs");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJsonOpt = (rel, fallback, msg) => {
  try {
    return JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
  } catch {
    if (msg) console.log(msg);
    return fallback;
  }
};

function mergeAbroad(stops) {
  const fs1 = readJsonOpt(
    "data/foreign-stops.json",
    { stations: {}, trains: {} },
    "stops abroad: data/foreign-stops.json not found, trains stop at the border",
  );
  const hist = readJsonOpt(
    "data/abroad-history.json",
    { trains: {}, sources: {} },
    "history abroad: data/abroad-history.json not found, stops abroad show no history",
  );
  const index = new Map(stops.stations.map((n, i) => [stationKey(n), i])),
    abroad = {};
  let trains = 0,
    added = 0,
    withHist = 0;
  for (const tr of stops.trains) {
    const name = `${tr[0]} ${tr[1]}`;
    if (!fs1.trains[name]) continue;
    const abroadStops = tripStops(stops, fs1, name, tr).filter((x) => x.de === null);
    if (!abroadStops.length) continue;
    const h = new Map(Object.entries(hist.trains[name] || {}).map(([k, v]) => [stationKey(k), v]));
    for (const x of abroadStops) {
      const key = stationKey(x.name);
      let i = index.get(key);
      if (i === undefined) {
        i = stops.stations.push(x.name) - 1;
        index.set(key, i);
      }
      if (x.cc) abroad[i] = x.cc;
      const v = h.get(key),
        rec = [
          i,
          x.dep,
          x.arr,
          v ? v[1] : 0,
          v ? v[2] : 0,
          v ? v[3] : null,
          v ? v[4] : null,
          v ? v[8] : 0,
          x.off,
        ];
      if (v && v[5] > 0) rec.push([v[5], v[6], v[7]]);
      if (v) withHist++;
      tr[2].push(rec);
    }
    tr[2].sort((x, y) => x[8] - y[8]);
    trains++;
    added += abroadStops.length;
  }
  stops.abroad = abroad;
  stops.sources = Object.keys(hist.sources || {}).sort();
  stops.abroadWindow = hist.window
    ? { firstMonth: hist.window.firstMonth, lastMonth: hist.window.lastMonth }
    : null;
  console.log(
    `stops abroad: ${added} stops on ${trains} trains (${withHist} with history from ${stops.sources.join(", ") || "no source"})`,
  );
}

const FROM = path.join(ROOT, "data", "search"),
  TO = path.join(ROOT, "public", "search");
await fs.rm(TO, { recursive: true, force: true });
await fs.mkdir(TO, { recursive: true });
let files = 0,
  bytes = 0;
const shards = [];
for (const name of await fs.readdir(FROM)) {
  if (!/^(s|n)-.+\.json$/.test(name)) continue;
  await fs.copyFile(path.join(FROM, name), path.join(TO, name));
  bytes += (await fs.stat(path.join(FROM, name))).size;
  files++;
  if (name.startsWith("s-")) shards.push(name);
}
console.log(`search: ${files} files, ${(bytes / 1e6).toFixed(1)} MB copied to public/search`);

const { servicePlans } = createRequire(import.meta.url)("../lib/servicePlans.cjs");
const plans = servicePlans(JSON.parse(readFileSync(path.join(ROOT, "data/service-plans.json"), "utf8")),
  JSON.parse(readFileSync(path.join(ROOT, "data/live-stations.json"), "utf8")));
const ORIGINS = readJsonOpt(
  "data/foreign-origins.json",
  {},
  "foreign origins: data/foreign-origins.json not found, trains from abroad start at the border",
);

try {
  const stops = plans.stops(JSON.parse(await fs.readFile(path.join(ROOT, "data", "stops.json"), "utf8")));
  for (const tr of stops.trains) {
    const o = ORIGINS[`${tr[0]} ${tr[1]}`];
    if (!o) continue;
    let i = stops.foreign.indexOf(o[0]);
    if (i < 0) i = stops.foreign.push(o[0]) - 1;
    while (tr.length < 4) tr.push(null);
    tr[4] = i;
  }
  mergeAbroad(stops);
  await fs.writeFile(path.join(TO, "stops.json"), JSON.stringify(stops));
  console.log(`stops: ${((await fs.stat(path.join(TO, "stops.json"))).size / 1e6).toFixed(2)} MB copied`);
} catch {
  console.log("stops: data/stops.json not found, route search will be off (run scripts/stops.py)");
}

try {
  const routes = JSON.parse(await fs.readFile(path.join(ROOT, "data", "routes.json"), "utf8")),
    table = {};
  for (const r of routes.routes)
    table[r.slug] = {
      l: r.late,
      a: r.avg,
      n: r.trips,
      t: r.list
        .filter((x) => (((x[3] - x[2]) % 1440) + 1440) % 1440 <= 720)
        .map((x) => [x[0], x[1], x[4], x[5], x[6] ?? null, x[2], x[3]]),
    };
  await fs.writeFile(path.join(TO, "routes.json"), JSON.stringify(table));
  console.log(`routes: ${Object.keys(table).length} routes written to public/search/routes.json`);
} catch {
  console.log("routes: data/routes.json not found, search will use its own numbers (run scripts/routes.py)");
}

for (const [file, label, div, dec, unit, miss] of [
  [
    "connections.json",
    "connections",
    1e3,
    0,
    "kB",
    "the connection card will show an error (run scripts/connections.py)",
  ],
  [
    "connections-daypart.json",
    "connection dayparts",
    1e3,
    0,
    "kB",
    "the time-of-day choice will be unavailable",
  ],
  [
    "connection-pairs.json",
    "connection pairs",
    1e6,
    2,
    "MB",
    "the Change trains flow will show an error (run scripts/connections.py)",
  ],
]) {
  try {
    await fs.copyFile(path.join(ROOT, "data", file), path.join(TO, file));
    console.log(`${label}: ${((await fs.stat(path.join(TO, file))).size / div).toFixed(dec)} ${unit} copied`);
  } catch {
    console.log(`${label}: data/${file} not found, ${miss}`);
  }
}

// An incoming train is known on links from train pages. Fetch only its number group.
// Keep the full index for free-text lookup and older builds.
const groups = new Map();
for (const [train, info] of Object.entries(readJsonOpt("data/connection-pairs.json", {}, "No train pairs"))) {
  const suffix = train.match(/(\d{1,2})$/)?.[1]?.padStart(2, "0");
  if (!suffix) continue;
  if (!groups.has(suffix)) groups.set(suffix, {});
  groups.get(suffix)[train] = info;
}
for (const [suffix, data] of groups)
  await fs.writeFile(path.join(TO, `pairs-${suffix}.json`), JSON.stringify(data));

const trains = [];
for (const name of shards.sort()) {
  for (const r of JSON.parse(await fs.readFile(path.join(FROM, name), "utf8"))) {
    const [type, num, kind, , measured, avg, late, , , origin, dest] = r;
    if (kind === 2) continue;
    const hash = r[13] ?? null,
      key = `${kind === 1 ? "line-" : ""}${type}-${num}${hash ? `.${hash}` : ""}`.toLowerCase();
    trains.push([
      type,
      num,
      kind,
      Math.round(late * 10) / 10,
      measured,
      kind === 0 && ORIGINS[`${type} ${num}`] ? ORIGINS[`${type} ${num}`][0] : origin,
      dest,
      key,
      Math.round(avg * 10) / 10,
    ]);
  }
}
const directory = new Map(trains.filter(t => t[2] === 0).map(t => [t[0] + " " + t[1], t]));
for (const [name, row] of Object.entries(plans.trains)) {
  const t = directory.get(name);
  if (t) { t[5] = row[1]; t[6] = row[4]; }
  else trains.push([...name.split(" "), 0, null, 0, row[1], row[4], name.toLowerCase().replace(" ", "-")]);
}
trains.sort((a, b) => b[4] - a[4]);
const byStation = new Map();
trains.forEach((t, i) => {
  if (t[2] !== 0) return;
  for (const s of [t[5], t[6]])
    if (s) {
      const list = byStation.get(s) ?? byStation.set(s, []).get(s);
      if (!list.includes(i)) list.push(i);
    }
});
const stations = [...byStation.entries()].sort((a, b) => a[0].localeCompare(b[0], "de"));
const out = JSON.stringify({ trains, stations });
await fs.writeFile(path.join(TO, "ta.json"), out);
console.log(
  `typeahead: ${trains.length} trains and lines, ${stations.length} stations, ${(out.length / 1e3).toFixed(0)} kB`,
);

{
  const OUT = path.join(ROOT, "public", "last7");
  await fs.rm(OUT, { recursive: true, force: true });
  await fs.mkdir(OUT, { recursive: true });
  try {
    const week = JSON.parse(await fs.readFile(path.join(ROOT, "data", "last7.json"), "utf8"));
    const abroadWeek = readJsonOpt("data/last7-abroad.json", { trains: {} });
    const name = (i) => (i == null || i < 0 ? null : week.stations[i]),
      lShards = {}, callShards = {};
    let mergedAbroad = 0;
    for (const [unit, [o, d, cells]] of Object.entries(week.trains)) {
      const key = (/^\d*/.exec(unit.split(" ")[1] ?? "")?.[0] ?? "").slice(0, 2) || "_";
      let origName = name(o),
        destName = name(d);
      const c = cells.map((x) =>
        Array.isArray(x) && x.length > 2 ? [x[0], x[1], name(x[2]), name(x[3])] : x,
      );
      const ab = abroadWeek.trains?.[unit];
      const hasAbDest = Boolean(ab?.d && ab.arr && week.days.some((day) => Object.hasOwn(ab.arr, day)));
      const hasAbOrig = Boolean(ab?.o && ab.dep && week.days.some((day) => Object.hasOwn(ab.dep, day)));
      if (hasAbDest || hasAbOrig) {
        mergedAbroad++;
        if (hasAbDest) destName = ab.d;
        if (hasAbOrig) origName = ab.o;
        for (let i = 0; i < week.days.length; i++) {
          const day = week.days[i],
            cur = c[i];
          const abA = hasAbDest && Object.hasOwn(ab.arr, day) ? ab.arr[day] : undefined;
          const abO = hasAbOrig && Object.hasOwn(ab.dep, day) ? ab.dep[day] : undefined;
          if ((cur === "x" || cur === "?") && abA === undefined && abO === undefined) continue;
          const dep0 = Array.isArray(cur) ? cur[0] : cur === "x" ? "x" : null,
            arr0 = Array.isArray(cur) ? cur[1] : cur === "x" ? "x" : null;
          const altO = !hasAbOrig && Array.isArray(cur) && cur.length > 2 ? cur[2] : null;
          const altD = !hasAbDest && Array.isArray(cur) && cur.length > 3 ? cur[3] : null;
          const newO = hasAbOrig ? (abO ?? null) : dep0,
            newD = hasAbDest ? (abA ?? null) : arr0;
          c[i] =
            newO === null && newD === null && cur === null
              ? null
              : altO || altD
                ? [newO, newD, altO, altD]
                : [newO, newD];
        }
      }
      (lShards[key] ??= {})[unit] = { o: origName, d: destName, c };
      if (week.calls?.[unit]) {
        (callShards[key] ??= {})[unit] = week.calls[unit].map((day) =>
          Array.isArray(day) ? day.map(([s, dep, arr]) => [name(s), dep, arr]) : day,
        );
      }
    }
    // Keep intermediate calls off the main train-page request path.
    for (const [key, trains] of Object.entries(callShards)) {
      await fs.writeFile(path.join(OUT, `calls-${key}.json`), JSON.stringify({ asOf: week.asOf, trains }));
    }
    let lBytes = 0;
    for (const [key, trs] of Object.entries(lShards)) {
      const body = JSON.stringify(trs);
      lBytes += Buffer.byteLength(body);
      await fs.writeFile(path.join(OUT, `${key}.json`), body);
    }
    await fs.writeFile(
      path.join(OUT, "index.json"),
      JSON.stringify({
        asOf: week.asOf,
        days: week.days,
        revision: createHash("sha256").update(JSON.stringify(lShards)).digest("hex").slice(0, 16),
        gaps: week.gaps,
        shards: Object.keys(lShards).sort(),
        calls: Object.keys(callShards).sort(),
      }),
    );
    console.log(
      `last7: ${Object.keys(week.trains).length} trains to ${week.asOf} (${mergedAbroad} with abroad stops) in ${Object.keys(lShards).length} shards (${(lBytes / 1e3).toFixed(0)} kB) in public/last7`,
    );
  } catch (e) {
    await fs.writeFile(
      path.join(OUT, "index.json"),
      JSON.stringify({ asOf: null, days: [], gaps: {}, shards: [] }),
    );
    console.log(
      `last7: data/last7.json not found or unreadable (${e.code ?? e.message}); the "last 7 days" block stays hidden`,
    );
  }
}
