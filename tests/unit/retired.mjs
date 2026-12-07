// Unit tests for retired pages: scripts/retired.mjs (the list logic), data/retired.json against the pages the current
// data builds and, when out/ exists (after `npm run build`), the built pages.
//
//   node tests/unit/retired.mjs
//
// No browser and no node_modules needed (the workflow .github/workflows/retired.yml runs it before the list).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pagesOfTree, update } from "../../scripts/retired.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let pass = 0;
let fail = 0;
const ok = (c, m) => {
  if (c) pass++;
  else {
    fail++;
    console.log("FAIL", m);
  }
};

// update(): adds what an older commit built and now is gone, keeps the newest name, drops what came back.
const pages = (lastMonth, trains = {}, lines = {}, routes = {}) => ({
  lastMonth,
  trains: new Map(Object.entries(trains)),
  lines: new Map(Object.entries(lines)),
  routes: new Map(Object.entries(routes)),
});
{
  const a = { name: "EC 1", from: "A", to: "B" };
  const older = pages("2026-10", { "ec-1": a, "ice-2": { name: "ICE 2", from: "C", to: "D" } }, {}, { "a-b": { from: "A", to: "B" } });
  const newer = pages("2026-11", { "ec-1": { ...a, to: "B2" } });
  const now = pages("2026-11", { "ice-2": {} });
  const current = { routes: { "x-y": { from: "X", to: "Y", until: "2026-09" } }, trains: { "ice-2": { name: "ICE 2", from: "C", to: "D", until: "2026-09" } } };
  const { out, changes } = update(current, [older, newer], now);
  ok(out.trains["ec-1"]?.to === "B2" && out.trains["ec-1"].until === "2026-11", "newest commit names a retired train");
  ok(!("ice-2" in out.trains), "a train built again leaves the list");
  ok(out.routes["a-b"]?.until === "2026-10" && out.routes["x-y"]?.until === "2026-09", "routes added, earlier entries kept");
  ok(changes.added === 2 && changes.back === 1, `change counts ${JSON.stringify(changes)}`);
  ok(JSON.stringify(Object.keys(out)) === '["trains","lines","routes"]' && Object.keys(out.lines).length === 0, "every kind present");
  const again = update(out, [older, newer], now);
  ok(JSON.stringify(again.out) === JSON.stringify(out) && again.changes.added === 0, "idempotent");
}

// data/retired.json: well formed, sorted, and none of it built by the current data (the page would be built twice).
const file = JSON.parse(fs.readFileSync(path.join(ROOT, "data/retired.json"), "utf8"));
const live = pagesOfTree(ROOT);
for (const kind of ["trains", "lines", "routes"]) {
  const slugs = Object.keys(file[kind] ?? {});
  ok(slugs.length > 0, `${kind}: entries`);
  ok(JSON.stringify(slugs) === JSON.stringify([...slugs].sort()), `${kind}: sorted`);
  for (const [slug, e] of Object.entries(file[kind])) {
    ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug), `${kind} ${slug}: slug shape`);
    ok(!live[kind].has(slug), `${kind} ${slug}: not built by the current data`);
    ok(typeof e.from === "string" && e.from && typeof e.to === "string" && e.to, `${kind} ${slug}: from and to`);
    ok(kind === "routes" || (typeof e.name === "string" && e.name), `${kind} ${slug}: name`);
    ok(/^\d{4}-\d{2}$/.test(e.until), `${kind} ${slug}: until`);
  }
}

// Built pages (skipped without out/): every retired address in both languages, noindex, a search box, not in the sitemap.
const out = path.join(ROOT, "out");
if (fs.existsSync(path.join(out, "sitemap.xml"))) {
  const sitemap = fs.readFileSync(path.join(out, "sitemap.xml"), "utf8");
  const seg = { trains: ["train", "zug"], lines: ["line", "linie"], routes: ["route", "strecke"] };
  let n = 0;
  for (const kind of Object.keys(seg))
    for (const slug of Object.keys(file[kind]))
      for (const [lang, p] of [["en", `/${seg[kind][0]}/${slug}/`], ["de", `/de/${seg[kind][1]}/${slug}/`]]) {
        const f = path.join(out, p, "index.html");
        if (!fs.existsSync(f)) {
          ok(false, `${p}: built`);
          continue;
        }
        n++;
        const html = fs.readFileSync(f, "utf8");
        ok(html.includes('<meta name="robots" content="noindex, follow"/>'), `${p}: noindex`);
        ok(html.includes(`<html lang="${lang}"`), `${p}: lang`);
        ok(/<form[^>]*role="search"/.test(html), `${p}: search box`);
        ok(!html.includes("{") || !/\{[a-z]+\}/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")), `${p}: no raw placeholder`);
        ok(!sitemap.includes(`https://zugmonitor.de${p}<`) && !sitemap.includes(`https://zugmonitor.de${p}"`), `${p}: not in the sitemap`);
      }
  console.log(`built retired pages checked: ${n}`);
} else console.log("out/ not built: page checks skipped");

console.log(`retired: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
