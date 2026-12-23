import assert from "node:assert/strict";
import fs from "node:fs";
import { compareEarlier } from "../../lib/earlier.ts";

const times = [["A", 442, 579], ["B", 456, 589], ["C", 431, 570]];
const days = (n, x, y, recent = 3) => [recent, ...Array(n).fill([x,y]).flat()];
const check = (week, weekend = [0], day = "week", deadline = 600) =>
  compareEarlier(times, [[0, 1, week, weekend]], deadline, day);
assert.equal(check(days(19, 0, 0)).result, null);
assert.equal(check([...days(19, 0, 0), -1, 0]).result, null);
assert.equal(check(days(20, 0, 0, 2)).result, null);
assert.equal(check(days(12, 0, 0, 1), days(8, 0, 0, 2), "all").result.total, 20);
assert.equal(check(days(23, 0, 0), days(8, 0, 0, 2), "weekend").result, null);
const sample = [...days(20, 21, 11), -1, 0, 1, -1, 0, 12, 22, 12, -1, -1];
const { result } = check(sample);
assert.deepEqual([result.total, result.onlyA, result.onlyB], [25, 2, 1]);
assert.deepEqual(result.services.map(s => [s.train, s.hit, s.cancelled]), [["A",22,2],["B",21,2]]);
assert.deepEqual(check(sample,[0],"week",588).nearby,[589]);
assert.deepEqual(check(sample,[0],"week",760).nearby,[759]);
assert.equal(check(sample,[0],"week",759).result.total,25);
assert.equal(check(sample,[0],"week",0).result,null);
// Prefer the closest qualifying train regardless of its success rate.
const loser = compareEarlier(times, [[2,1,days(85,0,20),[0]],[0,1,days(20,22,10),[0]]],600,"week").result;
assert.equal(loser.onlyB,20);
assert.equal(loser.services[0].train,"A");
const read = path => fs.readFileSync(new URL("../../" + path,import.meta.url),"utf8");
const {window, routes, matched} = JSON.parse(read("data/arrivals.json"));
const csv = read("out/earlier-train.csv").trim().split(/\r?\n/).slice(1);
let n = 0;
for (const [slug, pairs] of Object.entries(matched)) {
  const file = JSON.parse(read(`out/earlier-data/${window.lastMonth}-${slug}.json`));
  assert.deepEqual(file.matched,pairs);
  assert.deepEqual(file.rows,routes[slug]);
  for (const [i,j] of pairs) {
    const [a,b]=[file.rows[i],file.rows[j]];
    assert(a[0]!==b[0] && a[1]<a[2] && b[1]<b[2] && b[1]>a[1] && b[1]-a[1]<=60);
  }
  for(const [section,path] of [["route","earlier-train"],["de/strecke","de/frueherer-zug"]]) {
    const html = read(`out/${section}/${slug}/index.html`);
    const match = html.match(new RegExp(`href="/${path}/#${slug}&amp;by=(\\d+):(\\d+)&amp;day=(week|all)"`));
    assert(match,slug);
    const [,h,m,day]=match;
    assert(compareEarlier(file.rows,pairs,+h*60 + +m,day).result,slug);
  }
  if (compareEarlier(file.rows, pairs, 600, "week").result) n++;
}
assert.equal(n,csv.length);
console.log("Shared dates, deadlines, cancellations, route presets, assets and", n,"study rows passed.");
