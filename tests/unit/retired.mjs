// Unit tests for retired pages: scripts/retired.mjs (the list logic), data/retired.json against the pages the current
// data builds and, when out/ exists (after `npm run build`), the built pages.
//
//   node tests/unit/retired.mjs [--logic | --no-out]
//
// No browser and no node_modules needed. --logic runs only the list logic (the workflow runs that before it updates the
// list, and the whole file after, so a page that comes back in the data can never block the job that removes it).
// --no-out skips the built pages (npm run check runs it before a build, which also proves the lister still runs lib/).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { KEEP_MONTHS, MAX_ADDED, pagesOfTree, sanity, update } from "../../scripts/retired.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let pass = 0;
let fail = 0;
const KINDS_OK = (o) => JSON.stringify(Object.keys(o)) === '["trains","lines","routes"]';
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
  const empty = update({}, [], pages("2026-11"));
  ok(KINDS_OK(empty.out) && Object.values(empty.out).every((k) => Object.keys(k).length === 0), "an empty list is fine");
}
// Expiry: an entry that ended more than KEEP_MONTHS before the window's last month goes; one inside stays.
{
  const cur = { trains: { old: { name: "IC 1", from: "A", to: "B", until: "2025-04" }, fresh: { name: "IC 2", from: "A", to: "B", until: "2025-06" } } };
  const { out, changes } = update(cur, [], pages("2026-12"));
  ok(KEEP_MONTHS === 18 && !("old" in out.trains) && "fresh" in out.trains && changes.expired === 1, `expiry ${JSON.stringify(out.trains)}`);
}
// Safety stop: a working tree that suddenly builds far fewer pages, or a flood of additions, writes nothing.
{
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`t-${i}`, { name: "X", from: "A", to: "B" }]));
  const before = [pages("2026-11", many(1000))];
  ok(sanity(before, pages("2026-11"), { added: 0 })?.includes("under 80%"), "empty working tree stops");
  ok(sanity([...before, pages("2026-11", many(500))], pages("2026-11", many(500)), { added: 0 })?.includes("under 80%"), "a broken newest commit is caught against the window");
  ok(sanity(before, pages("2026-11", many(900)), { added: 100 }) === null, "a normal drop passes");
  ok(sanity(before, pages("2026-11", many(900)), { added: MAX_ADDED + 1 })?.includes("would be added"), "too many additions stop");
  ok(sanity([], pages("2026-11"), { added: 0 }) === null, "no commits read: nothing to compare");
}
if (process.argv.includes("--logic")) {
  console.log(`retired (logic): ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

// data/retired.json: well formed, sorted, and none of it built by the current data (the page would be built twice).
const file = JSON.parse(fs.readFileSync(path.join(ROOT, "data/retired.json"), "utf8"));
const live = pagesOfTree(ROOT);
for (const kind of ["trains", "lines", "routes"]) {
  const slugs = Object.keys(file[kind] ?? {});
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
if (!process.argv.includes("--no-out") && fs.existsSync(path.join(out, "sitemap.xml"))) {
  const sitemap = fs.readFileSync(path.join(out, "sitemap.xml"), "utf8");
  const seg = { trains: ["train", "zug"], lines: ["line", "linie"], routes: ["route", "strecke"] };
  // A line whose slug moved (same name, a shared end station) links the live line instead of a search box.
  const nextLine = (e) => {
    const same = [...live.lines].filter(([, u]) => u.name === e.name && [u.from, u.to].some((x) => x === e.from || x === e.to));
    const both = same.find(([, u]) => [u.from, u.to].includes(e.from) && [u.from, u.to].includes(e.to));
    return (both ?? same[0])?.[0] ?? null;
  };
  // A train relabelled with the same number and both end stations (EC 172 now RJ 172) links the live train.
  // lib/routeSlug.ts shortStation()
  const st = (x) => {
    let n = x.replace("Hauptbahnhof", "Hbf");
    if (n === "Frankfurt am Main Flughafen Fernbahnhof") return "Frankfurt Flughafen";
    n = n.replace("Frankfurt (Main) ", "Frankfurt ");
    for (const f of [" (Westf)", " (Breisgau)", " (Saale)", " (Oder)"]) n = n.replace(f, "");
    return n;
  };
  const nextTrain = (e) => {
    const num = e.name.split(" ").at(-1);
    return [...live.trains].find(([s, u]) => s.endsWith(`-${num}`) && u.name.split(" ").at(-1) === num && st(u.from) === st(e.from) && st(u.to) === st(e.to))?.[0] ?? null;
  };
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
        const moved = kind === "lines" ? nextLine(file.lines[slug]) : kind === "trains" ? nextTrain(file.trains[slug]) : null;
        if (moved) ok(html.includes(`href="${lang === "en" ? "" : "/de"}/${seg[kind][lang === "en" ? 0 : 1]}/${moved}/"`), `${p}: links its live page ${moved}`);
        else {
          ok(/<form[^>]*role="search"/.test(html), `${p}: search box`);
          // "A to B" goes to the home page's route list (r=1), as its own box does on Enter, never to "Nothing found".
          const q = (html.match(/<input[^>]*name="q"[^>]*value="([^"]*)"/) ?? html.match(/<input[^>]*value="([^"]*)"[^>]*name="q"/))?.[1] ?? "";
          ok(q.length > 1, `${p}: search box filled`);
          ok(/\s(to|nach)\s/.test(q) === /<input type="hidden" name="r" value="1"\/>/.test(html), `${p}: r=1 exactly when the box holds two stations (${q})`);
        }
        ok(/<p class="lead"[^>]*>[^<]{20,}<\/p>/.test(html), `${p}: lead sentence`);
        ok(!html.includes("{") || !/\{[a-z]+\}/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")), `${p}: no raw placeholder`);
        ok(!sitemap.includes(`https://zugmonitor.de${p}<`) && !sitemap.includes(`https://zugmonitor.de${p}"`), `${p}: not in the sitemap`);
      }
  console.log(`built retired pages checked: ${n}`);
} else console.log("built pages not checked (no out/ or --no-out)");

console.log(`retired: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
