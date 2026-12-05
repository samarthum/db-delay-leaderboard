import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const API = "https://api.transitous.org/api",
  UA = "zugmonitor/1.0 (+https://zugmonitor.de)",
  RAIL = ["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL"];
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const origins = read("data/foreign-origins.json"),
  stopsFile = read("data/stops.json"),
  liveTrains = read("data/live-trains.json");
const firstArr = Object.fromEntries(
  stopsFile.trains.map((t) => {
    const k = `${t[0]} ${t[1]}`,
      lt = liveTrains[k];
    return [k, lt ? lt[2].split(":").reduce((h, m) => +h * 60 + +m) : t[2][0][2]];
  }),
);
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
const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
const outPath = path.join(ROOT, "data/abroad-trips.json"),
  out = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : {};

let last = 0;
async function get(p) {
  const wait = last + 1500 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const r = await fetch(API + p, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!r.ok) throw new Error(`${r.status} ${p}`);
  return r.json();
}

const stopIds = {},
  boards = {};
async function stopFor(name) {
  if (name in stopIds) return stopIds[name];
  const want = fold(name).slice(0, 5),
    hits = await get(`/v1/geocode?type=STOP&text=${encodeURIComponent(name)}`);
  return (stopIds[name] =
    hits.find(
      (h) =>
        h.type === "STOP" && (h.modes || []).some((m) => RAIL.includes(m)) && fold(h.name).startsWith(want),
    )?.id || null);
}
const board = async (id) =>
  (boards[id] ??=
    (await get(`/v6/stoptimes?stopId=${encodeURIComponent(id)}&n=400&window=86400&mode=${RAIL.join(",")}`))
      .stopTimes || []);

let found = 0,
  noStop = 0,
  noRun = 0,
  noBorder = 0;
for (const [train, [origin]] of Object.entries(origins)) {
  try {
    const id = await stopFor(origin);
    if (!id) {
      noStop++;
      continue;
    }
    const re = new RegExp(`(^|\\D)${train.split(" ")[1]}$`);
    const cands = (await board(id))
      .filter((s) => re.test(String(s.tripShortName || "")) || re.test(String(s.displayName || "")))
      .sort((a, b) => Number(b.realTime) - Number(a.realTime));
    if (!cands.length) {
      noRun++;
      continue;
    }
    const arr = firstArr[train];
    if (arr == null) {
      noBorder++;
      continue;
    }
    const gap = ((((arr % 1440) - clockMin(cands[0].place.scheduledDeparture)) % 1440) + 1440) % 1440;
    if (gap < 5 || gap > 900) {
      noBorder++;
      continue;
    }
    out[train] = [id, gap];
    found++;
  } catch (e) {
    console.log("error", train, e.message);
  }
}
fs.writeFileSync(outPath, JSON.stringify(out) + "\n");
console.log(
  `abroad trips: found ${found}, origin stop unknown ${noStop}, not running in the next 24 h ${noRun}, no usable time gap ${noBorder}; file has ${Object.keys(out).length}`,
);
console.log("origins:", JSON.stringify(stopIds));
