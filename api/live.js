// Vercel Function: live DB Timetables + Transitous status for routes, stations, trains, trips, and connections.
const STATIONS = require("../data/live-stations.json");
const snapshot = require("../data/service-plans.json");
// Never use a future schedule when replaying archived service dates.
const compiled = Date.now() >= Date.parse(snapshot.asOf) ? snapshot : { trains: {}, stations: {} };
const plans = require("../lib/servicePlans.cjs").servicePlans(compiled, STATIONS);
const TRAINS = { ...require("../data/live-trains.json"), ...plans.trains };
const ABROAD = require("../data/abroad-trips.json");
const ORIGINS = require("../data/foreign-origins.json");
const STOPS = plans.stops(require("../data/stops.json"));
const INBOUND = require("../data/inbound.json");
const { fold, stationKey, canonical, tripStops } = require("../lib/tripStops.cjs");
const FOREIGN = (() => {
  try {
    return process.env.FOREIGN_STOPS_FILE
      ? JSON.parse(require("fs").readFileSync(process.env.FOREIGN_STOPS_FILE, "utf8"))
      : require("../data/foreign-stops.json");
  } catch {
    return { stations: {}, trains: {} };
  }
})();

const NO_LONG = new Set(["Düsseldorf Flughafen", "Köln Messe/Deutz", "Stendal Hbf", "Wolfsburg Hbf"]);
const LONG = new Set(["ICE", "IC", "EC", "ECE", "RJ", "RJX", "TGV", "FLX"]);
const TRAIN_RE = /^(ICE|IC|EC|ECE|RJ|RJX|TGV|FLX|NJ|EN) \d{1,5}$/;
const BASE =
  process.env.LIVE_UPSTREAM || "https://apis.deutschebahn.com/db-api-marketplace/apis/timetables/v1";
const TRANSITOUS = process.env.TRANSITOUS_UPSTREAM || "https://api.transitous.org/api";
const WINDOW_MIN = 120,
  BACK_MIN = 2,
  MAX_ROWS = 6,
  MAX_STATION_ROWS = 10,
  BEFORE_MIN = 180,
  AFTER_MIN = 90,
  CHG_AHEAD = 240,
  CHG_BACK = 60;
const lookupStation = (name) =>
  typeof name === "string" && Object.hasOwn(STATIONS, name) ? STATIONS[name] : null;
const norm = (s) =>
  String(s)
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]/g, "");
const STATION_BY_FOLD = new Map([
  ...Object.values(STATIONS).map((s) => [fold(s.name), s]),
  ...Object.entries(STATIONS).map(([k, v]) => [fold(k), v]),
]);
// Additional verified timetable stops are only for a train's own segment.
const TRIP_STATIONS = new Map(Object.entries(compiled.stations).map(([eva, name]) =>
  [fold(name), { eva, name }]));
const tripStation = name => STATION_BY_FOLD.get(fold(name)) || TRIP_STATIONS.get(fold(name));
const STATION_LABEL = new Map(Object.entries(STATIONS).map(([label, station]) => [station, label]));

// Keep the planned stops of the original connection even when it is cancelled.
// For replacements, only the current path counts (including an empty changed path).
function onwardStops(path, from) {
  const stops = new Set();
  for (const part of (path || "").split("|")) {
    const station = STATION_BY_FOLD.get(fold(part));
    const label = STATION_LABEL.get(station);
    if (label && station.eva !== from.eva && !NO_LONG.has(label)) stops.add(label);
  }
  return [...stops];
}

function send(res, status, body, cache) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", cache || "no-store");
  res.end(JSON.stringify(body));
}

const FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  year: "2-digit",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const p2 = (n) => String(n).padStart(2, "0");
function stampOf(ms) {
  const p = {};
  for (const x of FMT.formatToParts(new Date(ms))) p[x.type] = x.value;
  return `${p.year}${p.month}${p.day}${p.hour}${p.minute}`;
}
const minutesOf = (s) =>
  Date.UTC(
    2000 + Number(s.slice(0, 2)),
    Number(s.slice(2, 4)) - 1,
    Number(s.slice(4, 6)),
    Number(s.slice(6, 8)),
    Number(s.slice(8, 10)),
  ) / 60000;
const diff = (a, b) => (a && b ? Math.round(minutesOf(b) - minutesOf(a)) : null);
const stampIso = (iso) => stampOf(Date.parse(iso));
const weekdayOf = (day) => (new Date(day * 60000).getUTCDay() + 6) % 7;
function stampAt(min) {
  const d = new Date(min * 60000);
  return `${String(d.getUTCFullYear()).slice(2)}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}`;
}
function isoOfWall(min) {
  const d = new Date(min * 60000);
  const wall = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:00`;
  const probe = new Date(`${wall}Z`),
    offset = minutesOf(stampOf(probe.getTime())) - probe.getTime() / 60000;
  return new Date(Date.parse(`${wall}Z`) - offset * 60000).toISOString();
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unent = (v) =>
  v.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) =>
    e[0] === "#"
      ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
      : ENT[e.toLowerCase()],
  );
const attrs = (text) => {
  const out = {};
  for (const m of text.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
    out[m[1]] = unent(m[2] ?? m[3] ?? "");
  return out;
};
function services(xml) {
  const out = [];
  for (const m of xml.matchAll(/<s\s([^>]*?)(?:\/>|>([\s\S]*?)<\/s>)/g)) {
    const body = m[2] || "",
      tag = (name) => {
        const t = body.match(new RegExp(`<${name}\\b([^>]*?)\\/?>`));
        return t ? attrs(t[1]) : null;
      };
    out.push({ id: attrs(m[1]).id, tl: tag("tl"), ar: tag("ar"), dp: tag("dp") });
  }
  return out;
}
const tripKey = (id) => id.replace(/-\d+$/, "");
const variantsOf = (e) => [e.slice(0, 8), ...(e[8] || [])];
const dwell = (x) =>
  x.dep !== null && x.arr !== null && (x.dep - x.arr + 1440) % 1440 < 60 ? (x.dep - x.arr + 1440) % 1440 : 0;
const depOff = (x) => x.off + dwell(x);

const cache = new Map();
let calls = [],
  tCalls = [],
  busyUntil = 0;
function cached(key, ttlMs, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = load().catch((e) => {
    cache.delete(key);
    throw e;
  });
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 400) for (const [k, v] of cache) if (Date.now() - v.at > 20 * 60000) cache.delete(k);
  return value;
}

async function upstream(path) {
  const now = Date.now();
  if (now < busyUntil) throw new Error("busy");
  calls = calls.filter((t) => now - t < 60000);
  if (calls.length >= 40) throw new Error("busy");
  calls.push(now);
  const r = await fetch(BASE + path, {
    headers: {
      "DB-Client-Id": process.env.DB_CLIENT_ID,
      "DB-Api-Key": process.env.DB_API_KEY,
      Accept: "application/xml",
      "User-Agent": "zugmonitor.de",
    },
    signal: AbortSignal.timeout(4000),
  });
  if (r.status === 429) {
    busyUntil = Date.now() + 30000;
    throw new Error("busy");
  }
  if (!r.ok) throw new Error(`upstream ${r.status}`);
  return r.text();
}
const stationPlan = (eva, h) =>
  cached(`p:${eva}:${h.slice(0, 8)}`, 20 * 60000, async () =>
    services(await upstream(`/plan/${eva}/${h.slice(0, 6)}/${h.slice(6, 8)}`)),
  );
const stationChanges = (eva) => cached(`c:${eva}`, 45000, async () => services(await upstream(`/fchg/${eva}`)));

// Berlin Hbf has two independent boards. Never infer a zero delay from
// a failed change request. Cache by actual EVA, including concurrent callers.
async function combined(eva, load) {
  const sources = await Promise.all(plans.ids(eva).map(load));
  if (sources.length === 1) return sources[0];
  const stops = new Map();
  for (const s of sources.flat()) {
    if (!s.id) continue;
    const prev = stops.get(s.id);
    if (!prev) stops.set(s.id, s);
    else {
      const merged = { ...prev, tl: prev.tl || s.tl };
      for (const event of ["ar", "dp"]) {
        if (!s[event]) continue;
        merged[event] = { ...prev[event], ...s[event] };
        if (prev[event]?.cs === "c") merged[event].cs = "c";
        if (prev[event]?.hi === "1") merged[event].hi = "1";
      }
      stops.set(s.id, merged);
    }
  }
  return [...stops.values()];
}
const plan = (eva, h) => combined(eva, id => stationPlan(id, h));
const changes = eva => combined(eva, stationChanges);

async function transitousGet(path) {
  const now = Date.now();
  tCalls = tCalls.filter((x) => now - x < 60000);
  if (tCalls.length >= 20) throw new Error("busy");
  tCalls.push(now);
  const r = await fetch(`${TRANSITOUS}${path}`, {
    headers: { "User-Agent": "zugmonitor/1.0 (+https://zugmonitor.de)", Accept: "application/json" },
    signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) throw new Error(`transitous ${r.status}`);
  return r.json();
}

function evInfo(s, c, k) {
  const ev = c && c[k],
    pt = s[k].pt,
    ct = ev?.ct || null;
  const canc = Boolean(ev?.cs === "c" || s[k].cs === "c");
  return {
    pt,
    ct,
    canc,
    late: canc ? null : Math.max(0, diff(pt, ct) ?? 0),
    plat: ev?.cp || s[k].pp || null,
    platChanged: Boolean(ev?.cp && s[k].pp && ev.cp !== s[k].pp),
  };
}

async function departures(eva, filter, extraFchgEva, watched) {
  const nowMs = Date.now(),
    nowStamp = stampOf(nowMs),
    nowMin = minutesOf(nowStamp);
  const hours = [-1, 0, 1, 2].map((h) => stampOf(nowMs + h * 3600000));
  if (watched && !hours.some(h => h.slice(0,8) === watched.slice(0,8))) hours.push(watched);
  const [plans, fchg, fchgTo] = await Promise.all([
    Promise.all(hours.map((h) => plan(eva, h))),
    changes(eva),
    extraFchgEva ? changes(extraFchgEva) : Promise.resolve([]),
  ]);
  const chg = new Map(fchg.map((s) => [s.id, s])),
    chgTo = new Map(fchgTo.map((s) => [tripKey(s.id), s])),
    seen = new Set(),
    rows = [];
  for (const s of plans.flat()) {
    if (!s.tl || !LONG.has(s.tl.c) || !s.dp?.pt || s.dp.hi === "1" || seen.has(s.id)) continue;
    seen.add(s.id);
    if (filter && !filter(s)) continue;
    const key = tripKey(s.id),
      cf = chg.get(s.id),
      info = evInfo(s, cf, "dp");
    if (cf?.dp?.hi === "1") continue;
    const when = minutesOf(info.ct || info.pt);
    if (when < nowMin - BACK_MIN || (when > nowMin + WINDOW_MIN && info.pt !== watched)) continue;
    rows.push({ ...info, s, cf, toChg: chgTo.get(key), key });
  }
  rows.sort((a, b) => minutesOf(a.pt) - minutesOf(b.pt));
  return { nowStamp, rows };
}

// Only deep-link a segment if the train page also knows both stops in order.
// A diversion can serve a destination outside the usual timetable.
function alternativeTrip(train, from, to) {
  const stops = tripStops(STOPS, FOREIGN, train);
  if (!stops) return;
  const on = stops.find(s => s.dep !== null && STATION_BY_FOLD.get(fold(s.name)) === from);
  const off = on && stops.find(s => s.arr !== null && s.off > on.off && STATION_BY_FOLD.get(fold(s.name)) === to);
  if (off) return { on: on.name, off: off.name };
}

async function alternatives(from, to, commute = false, watched) {
  const { nowStamp, rows } = await departures(from.eva, null, to.eva, watched);
  const trains = [];
  // Only the queue worker passes a dated scheduled departure. A missing row
  // is not a cancellation. Keep explicit disruptions out of the public board.
  const matched = [];
  if (watched) for (const {s, cf, toChg, pt, ct, canc} of rows) {
    if (pt !== watched || !onwardStops(s.dp.ppth, from).includes(STATION_LABEL.get(to))) continue;
    const changed = cf?.dp?.cpth;
    const skipped = changed != null && !onwardStops(changed, from).includes(STATION_LABEL.get(to));
    matched.push({train: `${s.tl.c} ${s.tl.n}`, pt, ct, ca:toChg?.ar?.ct || null,
      cancelled:canc || toChg?.ar?.cs === "c" || skipped,
      hidden:cf?.dp?.hi === "1" || toChg?.ar?.hi === "1"});
  }
  const candidates = rows.filter(({ s, cf, toChg, pt, ct, canc }) => {
    if (canc || cf?.dp?.hi === "1" || toChg?.ar?.cs === "c" || toChg?.ar?.hi === "1") return false;
    if ((ct || pt) <= nowStamp || !/^\d{1,5}$/.test(s.tl.n)) return false;
    return onwardStops(cf?.dp?.cpth ?? s.dp.ppth, from).includes(STATION_LABEL.get(to));
  });
  // Match arrival and departure by the dated DB run, never just a reused
  // number. All commuters on a station pair share the same cached board.
  const arrivals = new Map();
  if (commute && candidates.length) {
    const now = Date.now();
    const hours = Array.from({ length: 6 }, (_, i) => stampOf(now + i * 3600000));
    for (const stop of (await Promise.all(hours.map(h => plan(to.eva, h)))).flat()) {
      if (stop.ar?.pt) arrivals.set(tripKey(stop.id), stop.ar);
    }
  }
  for (const { s, toChg, pt, ct, plat, platChanged, key } of candidates) {
    const arrival = arrivals.get(key);
    if (arrival?.hi === "1" || arrival?.cs === "c") continue;
    const train = `${s.tl.c} ${s.tl.n}`;
    trains.push({ train, pt, ct, plat, platChanged, trip: alternativeTrip(train, from, to),
      ...(commute && { pa: arrival?.pt || null, ca: toChg?.ar?.ct || null }) });
  }
  // The client filters the entire two-hour window by arrival and walking time.
  trains.sort((a, b) => minutesOf(a.ct || a.pt) - minutesOf(b.ct || b.pt));
  return { asOf: nowStamp, alternatives: trains, ...(watched && {matched}) };
}

async function board(from, to) {
  const want = norm(to.name);
  const { nowStamp, rows } = await departures(
    from.eva,
    (s) => (s.dp.ppth || "").split("|").some((p) => norm(p) === want),
    to.eva,
  );
  const shown = rows
    .slice(0, MAX_ROWS)
    .map((r) => ({ ...r, ca: r.toChg?.ar?.ct || null, arrCanc: Boolean(r.toChg?.ar?.cs === "c") }));
  const hourStamps = new Set();
  for (const r of shown)
    if (r.ca) {
      const base = minutesOf(r.ca.slice(0, 8) + "00");
      for (const back of [0, 1, 2]) hourStamps.add(stampAt(base - back * 60));
    }
  const arrivals = new Map();
  if (hourStamps.size)
    for (const s of (await Promise.all([...hourStamps].map((h) => plan(to.eva, h)))).flat())
      if (s.ar?.pt) arrivals.set(tripKey(s.id), s.ar.pt);
  return {
    asOf: nowStamp,
    trains: shown.map((r) => {
      const pa = r.ca ? arrivals.get(r.key) || null : null;
      return {
        cat: r.s.tl.c,
        n: r.s.tl.n,
        pd: r.pt,
        late: r.late,
        canc: r.canc,
        plat: r.plat,
        platChanged: r.platChanged,
        pa,
        lateArr: r.arrCanc || r.canc || !pa ? null : Math.max(0, diff(pa, r.ca)),
        arrCanc: r.arrCanc && !r.canc,
      };
    }),
  };
}

async function stationBoard(st) {
  const { nowStamp, rows } = await departures(st.eva);
  return {
    asOf: nowStamp,
    trains: rows.slice(0, MAX_STATION_ROWS).map((r) => {
      const stops = (r.cf?.dp?.cpth || r.s.dp.ppth || "").split("|").filter(Boolean);
      return {
        cat: r.s.tl.c,
        n: r.s.tl.n,
        pd: r.pt,
        late: r.late,
        canc: r.canc,
        plat: r.plat,
        platChanged: r.platChanged,
        dest: stops.at(-1) || null,
      };
    }),
  };
}

function foreignDestOf(name) {
  const f = FOREIGN.trains[name],
    after = f?.aid && Array.isArray(f.s) ? f.s.filter((x) => x[1] !== null && x[1] > 0) : [];
  const last = after.at(-1);
  return last
    ? { name: canonical(last[0], STOPS.foreign), tailMin: last[1], anchor: f.at, anchorTime: f.t }
    : null;
}

function runsNow(e, nowMin, lead = 0, tail = 0) {
  const found = new Map(),
    today = Math.floor(nowMin / 1440) * 1440;
  for (const v of variantsOf(e).filter((v) => !lead || (v[0] === e[0] && v[2] === e[2]))) {
    const [h, m] = v[2].split(":").map(Number);
    for (const day of [today, today - 1440]) {
      const start = day + h * 60 + m;
      if (
        !((v[6] >> weekdayOf(day)) & 1) ||
        nowMin < start - lead - BEFORE_MIN ||
        nowMin > start + v[7] + tail + AFTER_MIN
      )
        continue;
      const k = `${v[0]}|${start}`,
        cur = found.get(k);
      if (!cur) found.set(k, { start, end: start + v[7], ends: v[7], origin: v });
      else cur.ends = Math.max(cur.ends, v[7]);
    }
  }
  return [...found.values()]
    .sort((x, y) => Math.abs(x.start - nowMin) - Math.abs(y.start - nowMin))
    .map((r) => ({ ...r, end: r.start + r.ends }));
}

function nextStart(e, nowMin, lead = 0) {
  const today = Math.floor(nowMin / 1440) * 1440,
    main = e.slice(0, 8),
    others = lead ? [] : e[8] || [];
  const startOf = (v, day) => {
    const [h, m] = v[2].split(":").map(Number);
    return day + h * 60 + m;
  };
  for (let k = 0; k < 8; k++) {
    const day = today + k * 1440,
      wd = weekdayOf(day);
    if ((main[6] >> wd) & 1) {
      const start = startOf(main, day);
      if (start - lead > nowMin)
        return {
          start,
          from: main[1],
          pd: stampAt(start - lead),
          liveFrom: stampAt(start - lead - BEFORE_MIN),
        };
      continue;
    }
    let best = null;
    for (const v of others)
      if ((v[6] >> wd) & 1) {
        const start = startOf(v, day);
        if (start > nowMin && (!best || start < best.start))
          best = { start, from: v[1], pd: stampAt(start), liveFrom: stampAt(start - BEFORE_MIN) };
      }
    if (best) return best;
  }
  return null;
}

// Transitous often carries one train twice: from the German feed (DELFI) and from the feed of the country it runs into
// (nl-OpenOV, be-sncb...). Only the home feed has real times for stops in its country; DELFI just carries the last
// German delay forward (ICE 122, 10 Dec 2026: DELFI said Amsterdam +7, NS +30). Trip ids read
// "20261210_15:34_nl-OpenOV_313312358".
const feedCountry = (tripId) => (/_([a-z]{2})-[^_]/.exec(String(tripId || ""))?.[1] || "").toUpperCase();
const countryOf = (name) => FOREIGN.stations[name]?.[0] || (STATION_BY_FOLD.has(fold(name)) ? "DE" : null);

function stopTimeHits(list, num) {
  const re = new RegExp(`(^|\\D)${num}$`);
  return (list || []).filter(
    (s) =>
      (re.test(String(s.tripShortName || "")) || re.test(String(s.displayName || ""))) &&
      s.place?.scheduledDeparture,
  );
}

// `home`: the country of the stop the departure is read at; its own feed's copy wins over another feed's.
function matchStopTime(list, num, wantMin, home) {
  const hits = stopTimeHits(list, num),
    native = (x) => Number(Boolean(home) && feedCountry(x.tripId) === home);
  hits.sort(
    (x, y) =>
      Number(y.realTime) - Number(x.realTime) ||
      native(y) - native(x) ||
      Math.abs(minutesOf(stampIso(x.place.scheduledDeparture)) - wantMin) -
        Math.abs(minutesOf(stampIso(y.place.scheduledDeparture)) - wantMin),
  );
  const s = hits[0];
  return s && Math.abs(minutesOf(stampIso(s.place.scheduledDeparture)) - wantMin) <= 45 ? s : null;
}

async function abroadNow(name, borderStart) {
  const a = ABROAD[name];
  if (!a) return null;
  const [stopId, gap] = a,
    want = borderStart - gap,
    iso = isoOfWall(want - 20);
  const list = await cached(
    `t:${stopId}:${iso.slice(0, 15)}`,
    45000,
    async () =>
      (
        await transitousGet(
          `/v6/stoptimes?stopId=${encodeURIComponent(stopId)}&time=${iso}&window=3600&n=60&mode=HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL`,
        )
      ).stopTimes || [],
  ).catch(() => null);
  const s = matchStopTime(list, name.split(" ")[1], want, countryOf(ORIGINS[name]?.[0] || ""));
  if (!s) return null;
  const pd = stampIso(s.place.scheduledDeparture),
    canc = Boolean(s.cancelled || s.tripCancelled),
    live = Boolean(s.realTime) && !canc;
  return {
    from: ORIGINS[name]?.[0] ?? null,
    pd,
    late: live && s.place.departure ? Math.max(0, diff(pd, stampIso(s.place.departure)) ?? 0) : null,
    live,
    canc,
  };
}

async function transitousTrip(train, anchorMin) {
  const f = FOREIGN.trains[train];
  if (!f?.aid) return null;
  const iso = isoOfWall(anchorMin - 20);
  return cached(`tt:${train}:${iso.slice(0, 13)}`, 45000, async () => {
    const board = await transitousGet(
      `/v6/stoptimes?stopId=${encodeURIComponent(f.aid)}&time=${iso}&window=3600&n=60&mode=HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL`,
    );
    const num = train.split(" ")[1],
      s = matchStopTime(board.stopTimes, num, anchorMin);
    if (!s) return null;
    // The same run from other feeds (planned within 3 min of it at the anchor stop), one per feed.
    const sMin = minutesOf(stampIso(s.place.scheduledDeparture)),
      others = new Map();
    for (const x of stopTimeHits(board.stopTimes, num)) {
      const c = feedCountry(x.tripId);
      if (
        c &&
        c !== feedCountry(s.tripId) &&
        !others.has(c) &&
        x.realTime &&
        Math.abs(minutesOf(stampIso(x.place.scheduledDeparture)) - sMin) <= 3
      )
        others.set(c, x);
    }
    const stopsOf = async (x) => {
      const leg = (await transitousGet(`/v6/trip?tripId=${encodeURIComponent(x.tripId)}`)).legs?.[0];
      if (!leg) return null;
      return [leg.from, ...(leg.intermediateStops || []), leg.to].filter(Boolean).map((p) => ({
        name: canonical(p.name, STOPS.foreign),
        sa: p.scheduledArrival || null,
        sd: p.scheduledDeparture || null,
        a: p.arrival || null,
        d: p.departure || null,
        canc: Boolean(p.cancelled || leg.cancelled || x.tripCancelled),
        live: Boolean(leg.realTime),
      }));
    };
    const [main, ...rest] = await Promise.all([s, ...others.values()].map((x) => stopsOf(x).catch(() => null)));
    if (!main) return null;
    const home = new Map([...others.keys()].map((c, i) => [c, rest[i]]));
    // Each stop from its own country's feed when that feed has it live.
    return main.map((p) => {
      const alt = home.get(countryOf(p.name))?.find((q) => stationKey(q.name) === stationKey(p.name));
      return alt?.live ? alt : p;
    });
  }).catch(() => null);
}

// Claim form: the actual arrival of a trip that ran today, at any stop. Transitous keeps realtime for past stops of
// the current service day only (checked Dec 2026), so older trips answer "range". Only the train, the two stations
// and the planned times are sent; nothing about the rider.
const CLAIM_BACK_MIN = 20 * 60;
const stopIdOf = (name) =>
  cached(`g:${stationKey(name)}`, 12 * 3600000, async () => {
    const list = await transitousGet(`/v1/geocode?text=${encodeURIComponent(name)}&type=STOP`);
    const k = stationKey(name);
    return (Array.isArray(list) ? list : []).slice(0, 5).find((x) => stationKey(x.name) === k)?.id ?? null;
  });
async function claimArrival(train, from, to, date, dep, arr) {
  const [y, mo, d] = date.split("-").map(Number),
    day = Date.UTC(y, mo - 1, d) / 60000,
    depAbs = day + dep,
    arrAbs = day + arr + (arr < dep ? 1440 : 0),
    nowMin = minutesOf(stampOf(Date.now()));
  if (depAbs < nowMin - CLAIM_BACK_MIN || depAbs > nowMin) return { error: "range" };
  if (arrAbs > nowMin) return { error: "early" };
  const id = await stopIdOf(from);
  if (!id) return { error: "station" };
  const iso = isoOfWall(depAbs - 20);
  const board = await cached(
    `ct:${id}:${iso.slice(0, 16)}`,
    120000,
    async () =>
      (
        await transitousGet(
          `/v6/stoptimes?stopId=${encodeURIComponent(id)}&time=${iso}&window=3600&n=80&mode=HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL`,
        )
      ).stopTimes || [],
  );
  // The copy from the feed of the country the rider got off in has the real arrival there.
  const s = matchStopTime(board, train.split(" ")[1], depAbs, countryOf(to));
  if (!s || Math.abs(minutesOf(stampIso(s.place.scheduledDeparture)) - depAbs) > 5) return { error: "trip" };
  const leg = await cached(
    `tl:${s.tripId}`,
    120000,
    async () => (await transitousGet(`/v6/trip?tripId=${encodeURIComponent(s.tripId)}`)).legs?.[0] || null,
  );
  if (!leg) return { error: "trip" };
  const places = [leg.from, ...(leg.intermediateStops || []), leg.to].filter(Boolean),
    kTo = stationKey(to),
    timeOk = (p) => p.scheduledArrival && minutesOf(stampIso(p.scheduledArrival)) === arrAbs;
  // Same station name, or (spelt differently, e.g. "Frankfurt am Main" / "Frankfurt (Main)") the planned arrival
  // to the minute at a stop whose name starts the same way.
  const p =
    places.find((x) => stationKey(x.name) === kTo && timeOk(x)) ||
    places.find((x) => timeOk(x) && stationKey(x.name).slice(0, 6) === kTo.slice(0, 6));
  if (!p) return { error: "stop" };
  const canc = Boolean(p.cancelled || leg.cancelled || s.tripCancelled),
    live = Boolean(leg.realTime) && !canc;
  return {
    pa: stampIso(p.scheduledArrival),
    aa: live && p.arrival ? stampIso(p.arrival) : null,
    live,
    canc,
  };
}

function destOf(e, o, ppth, terminalOnly = false) {
  const stops = (ppth || "").split("|").filter(Boolean).map(norm);
  let best = null;
  for (const v of variantsOf(e).filter((v) => v[0] === o[0] && v[2] === o[2])) {
    const station = compiled.stations[v[3]] || STATIONS[v[4]]?.name,
      i = station ? stops.lastIndexOf(norm(station)) : -1;
    if (i >= 0 && (!terminalOnly || i === stops.length - 1) && (!best || i > best.i)) best = { i, v };
  }
  return best?.v || null;
}

function tripEnd(places, name, kind) {
  const p = places?.find((x) => stationKey(x.name) === stationKey(name));
  const sched = p ? (kind === "dp" ? p.sd : p.sa) : null;
  if (!sched) return null;
  const pt = stampIso(sched),
    real = kind === "dp" ? p.d : p.a,
    live = p.live && !p.canc;
  return {
    pt,
    late: live && real ? Math.max(0, diff(pt, stampIso(real)) ?? 0) : null,
    live,
    canc: p.canc,
    plat: null,
    platChanged: false,
    src: "transitous",
  };
}

// The train that usually comes in to form `train` at its first stop `st` (data/inbound.json, scripts/inbound.py), with
// its live arrival there. `depMin`: `train`'s planned departure from `st`. Nothing when today's arrival is not where
// the history puts it (a new timetable may have changed the pairing), or when the lookup fails.
async function inboundNow(train, st, depMin) {
  const e = (INBOUND[train] || []).find((x) => stationKey(x[0]) === stationKey(st));
  if (!e) return null;
  const [at, xt, gap, turn] = e,
    want = depMin - gap;
  let end = null;
  const dbSt = STATION_BY_FOLD.get(fold(at));
  if (dbSt && !NO_LONG.has(at)) end = await dbEnd(dbSt, xt, "ar", want).catch(() => null);
  else {
    const off = FOREIGN.trains[xt]?.s?.find((x) => stationKey(canonical(x[0], STOPS.foreign)) === stationKey(at))?.[1];
    if (typeof off === "number") end = tripEnd(await transitousTrip(xt, want - off), at, "ar");
  }
  const from = ORIGINS[xt]?.[0] || tripStops(STOPS, FOREIGN, xt)?.[0]?.name || TRAINS[xt]?.[1];
  if (!end || !from || Math.abs(minutesOf(end.pt) - want) > 15) return null;
  return {
    train: xt,
    from,
    at,
    pa: end.pt,
    late: end.canc || !end.live ? null : end.late,
    live: Boolean(end.live),
    canc: Boolean(end.canc),
    turn,
  };
}

async function runFound(name, e, run, s, oChg, lead, fd) {
  const o = run.origin,
    nowMin = minutesOf(stampOf(Date.now())),
    abroadP = lead ? abroadNow(name, run.start) : Promise.resolve(null);
  const destTripP = (() => {
    if (!fd) return Promise.resolve(null);
    const stops = tripStops(STOPS, FOREIGN, name);
    const origS = stops?.find((x) => stationKey(x.name) === stationKey(o[1]) && x.dep !== null);
    const anchS = stops?.find((x) => stationKey(x.name) === stationKey(fd.anchor));
    let anchorMin = null;
    if (origS && anchS) anchorMin = run.start + depOff(anchS) - depOff(origS);
    else if (typeof fd.anchorTime === "number") {
      const startDay = Math.floor(run.start / 1440) * 1440;
      anchorMin = startDay + fd.anchorTime + (fd.anchorTime < run.start - startDay - 600 ? 1440 : 0);
    }
    return anchorMin !== null ? transitousTrip(name, anchorMin) : Promise.resolve(null);
  })();
  const key = tripKey(s.id),
    originChange = oChg.find(x => x.id === s.id),
    dep = evInfo(s, originChange, "dp");
  // Before the train leaves its first stop: the train it usually comes in as (abroad: the foreign first stop).
  const inboundP = (async () => {
    if (!INBOUND[name] || dep.canc) return null;
    // s.ar: the train already runs when it reaches o[1] today, so it does not start there.
    if (!lead) return !s.ar && nowMin < minutesOf(dep.ct || dep.pt) ? inboundNow(name, o[1], minutesOf(dep.pt)) : null;
    const ab = await abroadP;
    if (!ab?.from || ab.canc) return null;
    return nowMin < minutesOf(ab.pd) + (ab.late ?? 0) ? inboundNow(name, ab.from, minutesOf(ab.pd)) : null;
  })().catch(() => null);
  const dv = destOf(e, o, s.dp.ppth, Boolean(plans.trains[name])) || variantsOf(e).find((v) => v[0] === o[0] && v[2] === o[2]) || o;
  const arrMin = run.start + dv[7] + (minutesOf(dep.pt) - run.start);
  const hours = new Set([
    stampAt(arrMin),
    ...(arrMin % 60 >= 45 ? [stampAt(arrMin + 20)] : []),
    ...(arrMin % 60 <= 15 ? [stampAt(arrMin - 20)] : []),
  ]);
  const [[dPlans, dChg], destPlaces] = await Promise.all([
    Promise.all([Promise.all([...hours].map((hh) => plan(dv[3], hh))), changes(dv[3])]),
    destTripP,
  ]);
  const d = dPlans.flat().find((x) => tripKey(x.id) === key && x.ar?.pt && x.ar.hi !== "1" &&
      (!plans.trains[name] || !x.dp?.pt)),
    ct = dChg.find(x => d ? x.id === d.id : tripKey(x.id) === key);
  const destEnd = fd ? tripEnd(destPlaces, fd.name, "ar") : null;
  const pa = destEnd ? destEnd.pt : ct?.ar?.hi === "1" ? null : d?.ar.pt || null,
    ca = !destEnd && ct?.ar?.ct ? ct.ar.ct : null;
  const arrCanc = destEnd ? Boolean(destEnd.canc) : Boolean(ct?.ar?.cs === "c"),
    arrLive = destEnd ? Boolean(destEnd.live) : true;
  const lateArr = destEnd
    ? dep.canc || arrCanc || !destEnd.live
      ? null
      : destEnd.late
    : dep.canc || arrCanc || !pa || !ca
      ? null
      : Math.max(0, diff(pa, ca));
  const leaves = minutesOf(dep.ct || dep.pt),
    arrives = pa ? (destEnd ? minutesOf(pa) + (lateArr ?? 0) : minutesOf(ca || pa)) : null;
  const state = dep.canc
    ? "cancelled"
    : nowMin < leaves
      ? "soon"
      : arrives !== null && nowMin > arrives
        ? "arrived"
        : "running";
  return {
    from: o[1],
    border: o[1],
    to: destEnd ? fd.name : dv[4],
    run: {
      found: true,
      state,
      // Before departure DB supplies the scheduled next stop. Once underway
      // the full, dated timetable remains available on demand. No GPS inference.
      ...(state === "soon" && plans.trains[name] && !originChange?.dp?.cpth && s.dp.ppth?.includes("|") &&
        { upcoming: s.dp.ppth.split("|")[0] }),
      pd: dep.pt,
      late: dep.late,
      canc: dep.canc,
      plat: dep.plat,
      platChanged: dep.platChanged,
      arrPlat: destEnd ? destEnd.plat : ct?.ar?.cp || d?.ar.pp || null,
      arrPlatChanged: destEnd ? destEnd.platChanged : Boolean(ct?.ar?.cp && d?.ar.pp && ct.ar.cp !== d.ar.pp),
      pa,
      lateArr,
      arrLive,
      arrCanc: arrCanc && !dep.canc,
      abroadDest: Boolean(destEnd),
      asOf: stampOf(Date.now()),
      abroad: await abroadP,
      inbound: await inboundP,
    },
  };
}

async function trainNow(name) {
  const e = TRAINS[name],
    nowMin = minutesOf(stampOf(Date.now())),
    lead = ABROAD[name]?.[1] || 0,
    fd = foreignDestOf(name);
  const recent = plans.trains[name];
  const runs = runsNow(e, nowMin, lead, fd?.tailMin || 0);
  // A seven-day sample can miss weekdays. Allow a probe of the primary slot
  // (including missed weekdays), but only DB can confirm a dated departure.
  if (recent) {
    for (const candidate of runsNow([...e.slice(0, 6), 127, e[7]], nowMin)) {
      if (!runs.some(r => r.origin[0] === candidate.origin[0] && r.start === candidate.start))
        runs.push(candidate);
    }
  }
  if (!runs.length) {
    const nx = nextStart(e, nowMin, lead);
    return {
      run: null,
      next: nx && { pd: nx.pd, liveFrom: nx.liveFrom, estimated: true },
      from: lead && ORIGINS[name] ? ORIGINS[name][0] : nx ? nx.from : e[1],
    };
  }
  const [tt, num] = name.split(" ");
  let first = null;
  for (const run of runs.slice(0, 3)) {
    const o = run.origin,
      depStamp = stampAt(run.start);
    const [oPlan, oChg] = await Promise.all([plan(o[0], depStamp), changes(o[0])]);
    const matches = oPlan.filter(x =>
      x.tl?.c === tt && x.tl.n === num && x.dp?.pt && x.dp.hi !== "1" && x.id &&
      !oChg.some(c => c.id === x.id && c.dp?.hi === "1") &&
      x.dp.pt.slice(0, 6) === depStamp.slice(0, 6) && Math.abs(minutesOf(x.dp.pt) - run.start) <= 60 &&
      (!recent || (!x.ar?.pt && destOf(e, o, x.dp.ppth, true))));
    if (matches.length === 1) return runFound(name, e, run, matches[0], oChg, lead, fd);
    first ||= { run, depStamp };
  }
  const { run, depStamp } = first,
    ab = lead ? await abroadNow(name, run.start) : null,
    nowMin2 = minutesOf(stampOf(Date.now())),
    inbound =
      ab?.from && !ab.canc && INBOUND[name] && nowMin2 < minutesOf(ab.pd) + (ab.late ?? 0)
        ? await inboundNow(name, ab.from, minutesOf(ab.pd)).catch(() => null)
        : null;
  const fail = ab
    ? {
        run: {
          found: true,
          state: "soon",
          pd: depStamp,
          late: null,
          canc: false,
          plat: null,
          platChanged: false,
          pa: null,
          lateArr: null,
          arrCanc: false,
          asOf: stampOf(Date.now()),
          abroad: ab,
          inbound,
          borderUnknown: true,
        },
      }
    : { run: { found: false, pd: depStamp } };
  return { ...fail, from: run.origin[1], border: run.origin[1], to: run.origin[4] };
}

// Look up one complete run only when the rider opens its timetable. Match the exact
// DB departure, including service date, at an internally resolved station. Never
// accept a user-supplied feed ID or infer a position from the passage of time.
function supportsCalls(train, run) {
  return Boolean(run?.found && !run.canc && !run.borderUnknown && !run.abroad && !run.abroadDest && !FOREIGN.trains[train]);
}

async function callsForRun(train, current) {
  const { from, run } = current;
  if (!supportsCalls(train, run)) return null;
  const id = await stopIdOf(STATIONS[from]?.name || from);
  if (!id) return null;
  const iso = isoOfWall(minutesOf(run.pd) - 15);
  const hits = await cached(`calls:${id}:${run.pd}`, 45000, async () =>
    (await transitousGet(
      `/v6/stoptimes?stopId=${encodeURIComponent(id)}&time=${iso}&window=3600&n=100&mode=HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL`,
    )).stopTimes || [],
  );
  const matches = hits.filter((s) => s.tripShortName === train && feedCountry(s.tripId) === "DE"
    && s.place?.scheduledDeparture && stampIso(s.place.scheduledDeparture) === run.pd);
  if (matches.length !== 1 || matches[0].tripCancelled) return null;
  const { tripId } = matches[0];
  const leg = await cached(`calls:${tripId}`, 45000, async () =>
    (await transitousGet(`/v6/trip?tripId=${encodeURIComponent(tripId)}`)).legs?.[0] || null,
  );
  if (!leg || leg.cancelled || leg.tripShortName !== train) return null;
  // Do not mix the timetable of a diversion or a longer variant into the DB run.
  const start = leg.from, end = leg.to;
  if (!start?.scheduledDeparture || stampIso(start.scheduledDeparture) !== run.pd ||
      !(start.stopId === id || start.parentId === id || stationKey(start.name) === stationKey(from)) ||
      !end?.scheduledArrival || stationKey(end.name) !== stationKey(current.to) ||
      (run.pa && stampIso(end.scheduledArrival) !== run.pa) || start.cancelled) return null;
  const places = [start, ...(leg.intermediateStops || []), end];
  const calls = places.map((p) => {
    const event = (kind, scheduled) => {
      if (!p[scheduled]) return null;
      const plan = stampIso(p[scheduled]);
      // PROPAGATED times can repeat an earlier delay without a new observation.
      const estimate = !p.cancelled && leg.realTime && p[kind] && p[kind + "TimestampReason"] === "PREDICTED"
        ? stampIso(p[kind]) : null;
      return { plan, estimate };
    };
    return {
      name: p.name, cancelled: Boolean(p.cancelled), track: p.track || p.scheduledTrack || null,
      arrival: event("arrival", "scheduledArrival"), departure: event("departure", "scheduledDeparture"),
    };
  });
  // Keep the endpoints consistent with the DB times in the summary, even when
  // Transitous predicts an early arrival and DB reports no delay.
  const first = calls[0], last = calls[calls.length - 1];
  first.departure.estimate = run.late > 0 ? stampAt(minutesOf(run.pd) + run.late) : null;
  first.track = run.plat || first.track;
  if (run.pa) {
    last.arrival.estimate = run.lateArr > 0 ? stampAt(minutesOf(run.pa) + run.lateArr) : null;
    last.track = run.arrPlat || last.track;
  }
  last.cancelled ||= Boolean(run.arrCanc);
  return { calls, asOf: stampOf(Date.now()), pd: run.pd, from };
}

async function dbEvent(st, train, kind, plannedMin) {
  const [tt, num] = train.split(" ");
  const hours = new Set([
    stampAt(plannedMin),
    ...(plannedMin % 60 >= 40 ? [stampAt(plannedMin + 25)] : []),
    ...(plannedMin % 60 <= 20 ? [stampAt(plannedMin - 25)] : []),
  ]);
  const [plans, chg] = await Promise.all([
    Promise.all([...hours].map((h) => plan(st.eva, h))),
    changes(st.eva),
  ]);
  // The number may repeat across hour boundaries. Require one closest scheduled
  // event for this date and direction. An equal-distance tie has no safe match.
  const candidates = new Map();
  for (const x of plans.flat()) {
    if (x.tl?.c !== tt || x.tl.n !== num || !x[kind]?.pt || !x.id) continue;
    const distance = Math.abs(minutesOf(x[kind].pt) - plannedMin);
    if (distance <= 60) candidates.set(x.id, { x, distance });
  }
  const [best, second] = [...candidates.values()].sort((a, b) => a.distance - b.distance);
  if (!best || second?.distance === best.distance) return null;
  const event = best.x;
  const change = chg.find(x => x.id === event.id);
  if (event[kind].hi === "1" || change?.[kind]?.hi === "1") return null;
  const info = evInfo(event, change, kind);
  info[DB_RIDE] = tripKey(event.id);
  if (kind === "dp") info.stops = onwardStops(event.dp.ppth, st);
  return info;
}

// Private matching field, omitted from JSON.
const DB_RIDE = Symbol("ride");
async function dbEnd(st, train, kind, plannedMin) {
  const info = await dbEvent(st, train, kind, plannedMin);
  if (!info) return null;
  return {
    pt: info.pt,
    late: info.late,
    live: true,
    canc: info.canc,
    plat: info.plat,
    platChanged: info.platChanged,
    src: "db",
    [DB_RIDE]: info[DB_RIDE],
    ...(kind === "ar" && { forecast: Boolean(info.ct) }),
  };
}

async function tripNow(train, onName, offName) {
  const stops = tripStops(STOPS, FOREIGN, train);
  if (!stops) return { error: "unknown" };
  const a = stops.findIndex((s) => stationKey(s.name) === stationKey(onName) && s.dep !== null);
  const b = stops.findIndex((s, i) => i > a && stationKey(s.name) === stationKey(offName) && s.arr !== null);
  if (a < 0 || b < 0) return { error: "stops" };
  const A = stops[a],
    B = stops[b],
    nowMin = minutesOf(stampOf(Date.now())),
    today = Math.floor(nowMin / 1440) * 1440,
    span = B.off - depOff(A);
  let onAbs = null;
  for (const day of [today, today - 1440, today + 1440]) {
    const t = day + A.dep;
    if (
      nowMin >= t - BEFORE_MIN &&
      nowMin <= t + span + AFTER_MIN &&
      (onAbs === null || Math.abs(t - nowMin) < Math.abs(onAbs - nowMin))
    )
      onAbs = t;
  }
  const plan0 = { on: A.name, off: B.name, pd: A.dep, pa: B.arr };
  if (onAbs === null) {
    const e = TRAINS[train],
      days = e ? variantsOf(e).reduce((m, v) => m | v[6], 0) : 127;
    const firstDe = stops.find((s) => s.cc === null) || stops[0],
      dayShift = Math.floor(depOff(A) / 1440) - Math.floor(depOff(firstDe) / 1440);
    let next = null;
    for (let k = 0; k < 8; k++) {
      const day = today + k * 1440,
        t = day + A.dep;
      if ((days >> weekdayOf(day - dayShift * 1440)) & 1 && t > nowMin) {
        next = { pd: stampAt(t), liveFrom: stampAt(t - BEFORE_MIN), daysKnown: Boolean(e), estimated: true };
        break;
      }
    }
    return { run: null, plan: plan0, next };
  }
  const f = FOREIGN.trains[train],
    anchor = f ? stops.find((s) => s.name === f.at) : null;
  const needTrip = [A, B].some((s) => !(s.cc === null && tripStation(s.name)));
  const placesP =
    needTrip && anchor ? transitousTrip(train, onAbs + depOff(anchor) - depOff(A)) : Promise.resolve(null);
  const end = async (s, kind, abs) => {
    const st = s.cc === null ? tripStation(s.name) : null;
    if (st) {
      const e = await dbEnd(st, train, kind, abs).catch((err) => {
        if (err?.message === "busy") throw err;
        return null;
      });
      if (e) return e;
    }
    return tripEnd(await placesP, s.name, kind);
  };
  const [on, arrival] = await Promise.all([end(A, "dp", onAbs), end(B, "ar", onAbs + span)]);
  const off = on?.[DB_RIDE] && arrival?.[DB_RIDE] && on[DB_RIDE] !== arrival[DB_RIDE] ? null : arrival;
  // Boarding where the train starts, before it leaves: the train it usually comes in as.
  const inbound =
    a === 0 && A.arr === null && on && !on.canc && nowMin < onAbs + (on.late ?? 0)
      ? await inboundNow(train, A.name, on.pt ? minutesOf(on.pt) : onAbs).catch(() => null)
      : null;
  return {
    run: {
      asOf: stampOf(Date.now()),
      on,
      off,
      pd: stampAt(onAbs),
      pa: stampAt(onAbs + span),
      abroad: A.cc !== null || B.cc !== null,
      inbound,
    },
    plan: plan0,
  };
}

async function changeNow(st, an, ta, bn, tb) {
  const nowStamp = stampOf(Date.now()),
    nowMin = minutesOf(nowStamp),
    today = Math.floor(nowMin / 1440) * 1440;
  let arr = null;
  for (const day of [today - 1440, today, today + 1440]) {
    const m = day + ta;
    if (m >= nowMin - CHG_BACK && m <= nowMin + CHG_AHEAD) arr = m;
  }
  if (arr === null) return { run: null };
  const dep = arr - ta + tb + (tb < ta - 600 ? 1440 : 0);
  const [A, B] = await Promise.all([
    dbEvent(st, an, "ar", arr),
    bn ? dbEvent(st, bn, "dp", dep) : null,
  ]);
  return {
    run: {
      a: A,
      b: B,
      spare:
        A && B && !A.canc && !B.canc ? Math.round(minutesOf(B.ct || B.pt) - minutesOf(A.ct || A.pt)) : null,
      asOf: nowStamp,
    },
  };
}

async function reply(res, fn) {
  try {
    return await fn();
  } catch (e) {
    return send(
      res,
      200,
      { ok: false, error: e?.message === "busy" ? "busy" : "upstream" },
      "public, s-maxage=15",
    );
  }
}

module.exports = async function handler(req, res) {
  if (!(process.env.LIVE_ENABLED === "1" && process.env.DB_CLIENT_ID && process.env.DB_API_KEY))
    return send(res, 200, { ok: false, error: "disabled" }, "public, s-maxage=60");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(res, 405, { error: "method" });
  }
  let q;
  try {
    q = new URL(req.url, "http://x").searchParams;
  } catch {
    q = new URLSearchParams();
  }
  const okMin = (x) => Number.isInteger(x) && x >= 0 && x < 1440;
  if (q.has("claim")) {
    const train = q.get("claim") || "",
      from = q.get("from") || "",
      to = q.get("to") || "",
      date = q.get("date") || "",
      hm = (x) => (/^\d{2}:\d{2}$/.test(x || "") ? Number(x.slice(0, 2)) * 60 + Number(x.slice(3)) : NaN),
      dep = hm(q.get("dep")),
      arr = hm(q.get("arr"));
    if (
      !TRAIN_RE.test(train) ||
      !from ||
      !to ||
      from.length > 80 ||
      to.length > 80 ||
      !/^20\d{2}-\d{2}-\d{2}$/.test(date) ||
      !okMin(dep) ||
      !okMin(arr)
    )
      return send(res, 400, { error: "claim" });
    return reply(res, async () => {
      const out = await claimArrival(train, from, to, date, dep, arr);
      return out.error
        ? send(res, 200, { ok: false, error: out.error }, "public, s-maxage=60")
        : send(res, 200, { ok: true, ...out }, "public, s-maxage=300");
    });
  }
  if (q.has("at")) {
    const st = lookupStation(q.get("at")),
      an = q.get("a") || "",
      bn = q.get("b") || "",
      ta = Number(q.get("ta")),
      tb = Number(q.get("tb")),
      noB = bn === "" && !q.has("tb");
    if (!st || !TRAIN_RE.test(an) || !q.get("ta") || !okMin(ta) ||
        (!noB && (!TRAIN_RE.test(bn) || !q.get("tb") || !okMin(tb))))
      return send(res, 400, { error: "change" });
    return reply(res, async () =>
      send(
        res,
        200,
        { ok: true, ...(await changeNow(st, an, ta, noB ? null : bn, noB ? ta : tb)) },
        "public, s-maxage=45",
      ),
    );
  }
  const train = q.get("train");
  if (train !== null && (q.has("on") || q.has("off"))) {
    const on = q.get("on") || "",
      off = q.get("off") || "";
    if (!TRAIN_RE.test(train) || !on || !off || on.length > 80 || off.length > 80)
      return send(res, 400, { error: "trip" });
    return reply(res, async () => {
      const out = await tripNow(train, on, off);
      return out.error
        ? send(res, 200, { ok: false, error: out.error }, "public, s-maxage=86400")
        : send(res, 200, { ok: true, train, ...out }, "public, s-maxage=45");
    });
  }
  if (train !== null) {
    if (!TRAINS[train]) return send(res, 200, { ok: false, error: "unknown" }, "public, s-maxage=86400");
    return reply(res, async () => {
      const out = await trainNow(train);
      // Count origin lookups on server cache misses only. Never log the query or rider.
      if (process.env.VERCEL && !q.has("calls"))
        console.info("train-lookup", !out.run ? "outside-window" : out.run.borderUnknown ? "border-unknown" :
          out.run.found ? "matched" : "unmatched");
      if (out.run) out.run.supportsCalls = supportsCalls(train, out.run);
      if (q.get("calls") === "1") {
        const board = await callsForRun(train, out);
        return send(res, 200, { ok: true, board }, "public, s-maxage=45");
      }
      return send(
        res,
        200,
        { ok: true, train, border: out.from, to: TRAINS[train][4], ...out },
        "public, s-maxage=45",
      );
    });
  }
  if (q.has("station")) {
    const s = q.get("station") || "",
      st = NO_LONG.has(s) ? null : lookupStation(s);
    if (!st) return send(res, 400, { error: "station" });
    return reply(res, async () =>
      send(res, 200, { ok: true, station: st.name, ...(await stationBoard(st)) }, "public, s-maxage=45"),
    );
  }
  const from = lookupStation(q.get("from")),
    to = lookupStation(q.get("to"));
  if (!from || !to || from.eva === to.eva) return send(res, 400, { error: "stations" });
  const recovery = q.get("alternatives") === "1", commute = q.get("commute") === "1";
  if ((recovery || commute) && (NO_LONG.has(q.get("from")) || NO_LONG.has(q.get("to"))))
    return send(res, 400, { error: "stations" });
  return reply(res, async () =>
    send(
      res,
      200,
      { ok: true, from: from.name, to: to.name,
        ...(await (recovery || commute ? alternatives(from, to, commute) : board(from, to))) },
      "public, s-maxage=45",
    ),
  );
};

// Only resolve a train's own origin or a boarding stop on a valid segment.
// Use the same DB station and variant matching as the live view.
function departureStation(train, station, off) {
  if (!off) {
    const variants = TRAINS[train] && variantsOf(TRAINS[train]);
    const origin = variants?.find(v => (v[1] === "Frankfurt" ? "Frankfurt (Oder)" : v[1]) === station);
    return origin ? { eva:origin[0] } : null;
  }
  const stops = tripStops(STOPS, FOREIGN, train);
  if (!stops) return null;
  const i = stops.findIndex(s => fold(s.name) === fold(station) && s.cc === null && s.dep !== null);
  if (i < 0 || !stops.slice(i+1).some(s => fold(s.name) === fold(off) && s.arr !== null)) return null;
  return tripStation(stops[i].name) ?? null;
}

// The queue worker uses the same dated DB matches and rate-limited departure board.
module.exports.connectionFeed = { departureStation, dbEvent, changeNow, alternatives, lookupStation, NO_LONG, TRAIN_RE, minutesOf, stampOf, stampAt };
