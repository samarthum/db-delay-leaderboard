import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const envFile = process.env.DB_ENV_FILE || path.join(ROOT, ".env.local");
if (!process.env.DB_API_KEY && fs.existsSync(envFile))
  for (const l of fs.readFileSync(envFile, "utf8").split("\n")) {
    const i = l.indexOf("=");
    if (i > 0) process.env[l.slice(0, i)] = l.slice(i + 1).trim();
  }
const BASE = "https://apis.deutschebahn.com/db-api-marketplace/apis/timetables/v1";
const stops = JSON.parse(fs.readFileSync(path.join(ROOT, "data/stops.json"), "utf8"));
const border = JSON.parse(fs.readFileSync(path.join(ROOT, "data/border-stations.json"), "utf8"));
const outPath = path.join(ROOT, "data/foreign-origins.json");
const out = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : {};
const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
const german = new Set(stops.stations.map(fold)),
  cache = new Map();
let last = 0;
async function plan(eva, day, hour) {
  const k = `${eva}/${day}/${hour}`;
  if (cache.has(k)) return cache.get(k);
  const wait = last + 1250 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const r = await fetch(`${BASE}/plan/${k}`, {
    headers: {
      "DB-Client-Id": process.env.DB_CLIENT_ID,
      "DB-Api-Key": process.env.DB_API_KEY,
      Accept: "application/xml",
      "User-Agent": "zugmonitor.de",
    },
  });
  const x = r.ok ? await r.text() : "";
  cache.set(k, x);
  return x;
}
const unent = (v) =>
  v
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  year: "2-digit",
  month: "2-digit",
  day: "2-digit",
});
const days = [0, 1].map((k) => {
  const p = Object.fromEntries(
    fmt.formatToParts(new Date(Date.now() + k * 86400e3)).map((x) => [x.type, x.value]),
  );
  return `${p.year}${p.month}${p.day}`;
});

let asked = 0,
  found = 0,
  notRunning = 0,
  domestic = 0;
for (const [tt, num, st] of stops.trains) {
  const first = st[0],
    name = stops.stations[first[0]],
    eva = border[name];
  if (first[2] === null || first[3] < 20 || !eva) continue;
  asked++;
  const arr = ((first[2] % 1440) + 1440) % 1440;
  let ppth = null;
  for (const day of days) {
    for (const h of new Set([
      Math.floor(arr / 60),
      Math.floor(((arr + 1439) % 1440) / 60),
      Math.floor(((arr + 1) % 1440) / 60),
    ])) {
      const x = await plan(eva, day, String(h).padStart(2, "0"));
      for (const m of x.matchAll(/<s id="[^"]+"[^>]*>([\s\S]*?)<\/s>/g)) {
        if (!new RegExp(`<tl [^>]*c="${tt}"`).test(m[1]) || !new RegExp(`<tl [^>]*n="${num}"`).test(m[1]))
          continue;
        const ar = m[1].match(/<ar [^>]*ppth="([^"]*)"/);
        if (ar) ppth = unent(ar[1]).split("|");
      }
      if (ppth) break;
    }
    if (ppth) break;
  }
  if (!ppth) {
    notRunning++;
    continue;
  }
  if (german.has(fold(ppth[0]))) {
    domestic++;
    continue;
  }
  out[`${tt} ${num}`] = [ppth[0], name];
  found++;
}
fs.writeFileSync(outPath, JSON.stringify(out, null, 0) + "\n");
console.log(
  `foreign origins: asked ${asked}, found abroad ${found}, start in Germany ${domestic}, not running today/tomorrow ${notRunning}; file has ${Object.keys(out).length}`,
);
