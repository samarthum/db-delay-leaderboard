import assert from "node:assert/strict";
import fs from "node:fs";
import { compareArrivals } from "../../lib/arriveBy.ts";

const wd = [23, 3, 5, 0, 16, 5, 3, 6, 1], we = [21, 1, 4, 0, 16, 10, 4];
const sample = [
  ["ICE 1", 1320, 1435, wd, we],
  ["ICE 2", 1370, 0, we, wd],
  ["ICE 3", 5, 45, wd, we],
];
const rows = compareArrivals(sample, 0, "week", false);
assert.deepEqual(rows.map(r => [r.train, r.departure, r.arrival, r.total, r.hit, r.cancelled]), [
  ["ICE 2", -70, 0, 21, 16, 1], ["ICE 1", -120, -5, 23, 19, 3],
]);
assert.equal(compareArrivals(sample, 0, "week", true)[0].train, "ICE 1");
assert.equal(compareArrivals(sample, 0, "weekend", false)[1].hit, 16);
assert.equal(compareArrivals(sample, 0, "all", false)[1].hit, 35);
assert.equal(compareArrivals(sample, 175, "all", false).length, 3);
assert.equal(compareArrivals(sample, 176, "all", false).length, 2);
for (const missing of [[19, 0, 10, 0, 19], [24, 5, 12, 0, 19], [23, 3, 2, 0, 20], [28, 28, 0]]) {
  assert.deepEqual(compareArrivals([["A", 425, 480, missing, wd]], 540, "week", false), []);
}

const root = new URL("../../", import.meta.url);
const read = file => fs.readFileSync(new URL(file, root), "utf8");
const { window, routes } = JSON.parse(read("data/arrivals.json"));
const live = new Set(JSON.parse(read("data/routes.json")).routes.map(r => r.slug));
let count = 0;
for (const [slug, patterns] of Object.entries(routes)) {
  assert(live.has(slug), slug);
  const asset = JSON.parse(read(`out/arrival-data/${window.lastMonth}-${slug}.json`));
  assert.equal(asset.slug, slug);
  assert.deepEqual(asset.rows, patterns);
  for (const [train, , , ...parts] of patterns) {
    for (const [n, canc, recent, ...bins] of parts) {
      let sum = canc;
      for (let i = 0; i < bins.length; i += 2) {
        assert(bins[i] >= 0 && (i === 0 || bins[i] > bins[i-2]));
        sum += bins[i+1];
      }
      assert.equal(sum, n);
      assert(recent <= n - canc);
    }
    const link = asset.links[train];
    if (link) assert(fs.existsSync(new URL(`out/train/${link[0]}/index.html`, root)), train);
    count++;
  }
  for (const [prefix, path] of [["de/strecke", "/de/ankunftszeit/"], ["route", "/arrive-by/"]]) {
    assert(read(`out/${prefix}/${slug}/index.html`).includes(`href="${path}#${slug}"`), slug);
  }
}
console.log(`Verified arrival dates, thresholds, links and static rows for ${count} patterns on ${Object.keys(routes).length} routes.`);
