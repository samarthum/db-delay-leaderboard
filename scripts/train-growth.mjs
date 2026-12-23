// Read-only report for a UTC date range. Run after building the matching export.
// node scripts/train-growth.mjs 2026-12-01 2026-12-14 > /tmp/train-baseline.json
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { todayTitleGroup } from "../lib/trainSearchTest.ts";

const [start, end] = process.argv.slice(2);
const valid = date => /^\d{4}-\d\d-\d\d$/.test(date) && new Date(date).toISOString().slice(0, 10) === date;
if (!valid(start) || !valid(end) || start > end || Date.parse(end) - Date.parse(start) >= 31 * 86400000)
  throw new Error("Specify an inclusive range of 1–31 UTC days as YYYY-MM-DD YYYY-MM-DD");

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const live = JSON.parse(read("data/live-trains.json"));
const groups = { today: [], comparison: [] };
const byPath = {};
const sitemap = read("out/sitemap.xml");
for (const [, number] of sitemap.matchAll(/<loc>https:\/\/zugmonitor\.de\/train\/ice-(\d+)\/<\/loc>/g)) {
  const name = "ICE " + number;
  if (!Object.hasOwn(live, name)) continue;
  const paths = ["/de/zug/ice-" + number, "/train/ice-" + number];
  if (!sitemap.includes("https://zugmonitor.de" + paths[0] + "/</loc>")) throw new Error("Missing German URL");
  const group = todayTitleGroup(name) ? "today" : "comparison";
  groups[group].push(...paths);
  for (const path of paths) byPath[path] = { group, views: 0, days: {} };
}
if (!groups.today.length || !groups.comparison.length) throw new Error("No train test groups in export");

function report(filter, dimension) {
  const params = new URLSearchParams({
    projectId: "german-punctuality", by: "day", since: start + "T00:00:00Z",
    until: end + "T23:59:59Z", limit: "100", filter,
  });
  if (dimension) params.append("by", dimension);
  const output = execFileSync("vercel", ["api", "/v1/query/web-analytics/visits/aggregate?" + params,
    "--scope", "samarthums-projects"], { encoding: "utf8", timeout: 30000 });
  const result = JSON.parse(output);
  if (!Array.isArray(result.data) || result.data.some(r => r.requestPath === "Others" || !Number.isInteger(r.pageviews)))
    throw new Error("Incomplete analytics breakdown");
  return result.data;
}

const google = "referrerHostname eq 'google.com' and ";
const paths = "(startswith(requestPath,'/train/') or startswith(requestPath,'/de/zug/'))";
const counters = ["open","ready","install","unsupported","key-error","attempt","blocked","dismissed","failed",
  "saved","activated","push-open","push-focus","return"];
const daily = {};
for (let time = Date.parse(start); time <= Date.parse(end); time += 86400000) {
  daily[new Date(time).toISOString().slice(0, 10)] = {
    googleTrain: 0, mobile: 0, today: 0, comparison: 0,
    ...Object.fromEntries(counters.map(c => [c, 0])),
  };
}
const row = r => daily[r.timestamp.slice(0, 10)];
for (const r of report(google + paths, "deviceType")) {
  row(r).googleTrain += r.pageviews;
  if (r.deviceType === "mobile") row(r).mobile += r.pageviews;
}
for (const r of report("startswith(requestPath,'/out/alerts/')", "requestPath")) {
  const counter = r.requestPath.split("/")[3];
  if (counters.includes(counter)) row(r)[counter] += r.pageviews;
}
// Vercel normalizes trailing slashes. Keep each list under the 100-path API
// limit so even a busy period doesn't silently lose less common train numbers.
for (const [group, list] of Object.entries(groups)) {
  for (let i = 0; i < list.length; i += 90) {
    const batch = list.slice(i, i + 90);
    const filter = google + "requestPath in ('" + batch.join("','") + "')";
    for (const r of report(filter, "requestPath")) {
      if (!batch.includes(r.requestPath)) throw new Error("Unexpected path in train group");
      row(r)[group] += r.pageviews;
      const { requestPath, pageviews, timestamp } = r;
      byPath[requestPath].views += pageviews;
      byPath[requestPath].days[timestamp.slice(0, 10)] = pageviews;
    }
  }
}
const totals = {};
for (const day of Object.values(daily)) {
  if (day.today + day.comparison > day.googleTrain) throw new Error("Inconsistent train totals");
  for (const [key, count] of Object.entries(day)) totals[key] = (totals[key] ?? 0) + count;
}
console.log(JSON.stringify({ start, end, todayTrains: groups.today.length / 2,
  comparisonTrains: groups.comparison.length / 2, totals, daily, byPath }, null, 2));
