#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "zugmonitor.de",
  KEY = "7f9c4e2a8b1d6f305a9e2c4b8d1f6a3e",
  BATCH = 10000;
const live = process.argv.includes("--live"),
  dry = process.argv.includes("--dry");
const xml = live
  ? await fetch(`https://${HOST}/sitemap.xml`, {
      headers: { "User-Agent": "zugmonitor/1.0 (+https://zugmonitor.de)" },
    }).then((r) => {
      if (!r.ok) throw new Error(`sitemap fetch failed: ${r.status}`);
      return r.text();
    })
  : fs.readFileSync(path.join(ROOT, "out", "sitemap.xml"), "utf8");
const sitemap = [...new Set([...xml.matchAll(/<loc>(https:\/\/zugmonitor\.de[^<]+)<\/loc>/g)].map((m) => m[1]))];
// Limit submissions to new pages and pages linking to them in the matching export.
// Repeat --linked=/path/ for localized equivalents. Always submit canonical URLs.
const paths = process.argv.filter(a => a.startsWith("--linked=")).map(a => a.slice(9));
const trainPages = process.argv.includes("--trains");
if (trainPages && paths.length) throw new Error("Choose --trains or --linked, not both");
const targets = new Set(paths.map(p => `https://${HOST}${p}`));
for (const url of targets) {
  if (!sitemap.includes(url)) throw new Error(`Missing sitemap entry: ${url}`);
}
// A change to the train template affects existing canonical pages in both
// languages. Use the sitemap as the allowlist, never analytics or trip URLs.
const urls = trainPages ? sitemap.filter(url => /^\/(?:de\/zug|train)\/[^/]+\/$/.test(new URL(url).pathname)
  && !url.includes("?") && !url.includes("#")) : !paths.length ? sitemap : sitemap.filter(url => {
  if (targets.has(url)) return true;
  const file = path.join(ROOT, "out", new URL(url).pathname, "index.html");
  if (!fs.existsSync(file)) return false;
  const html = fs.readFileSync(file, "utf8").split("</main>")[0].split("<main")[1];
  return paths.some(p => html?.includes(`href="${p}"`) || html?.includes(`href="${p}#`));
});
console.log(`indexnow: ${urls.length} URLs from ${live ? "live sitemap" : "out/sitemap.xml"}`);
if (!urls.length) process.exit(1);
if (dry) {
  console.log("dry run sample:", urls.slice(0, 5));
  process.exit(0);
}
for (let i = 0; i < urls.length; i += BATCH) {
  const chunk = urls.slice(i, i + BATCH);
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: chunk }),
  });
  const text = await res.text().catch(() => "");
  console.log(
    `indexnow batch ${i / BATCH + 1}: HTTP ${res.status} (${chunk.length} URLs)${text ? ` — ${text.slice(0, 200)}` : ""}`,
  );
  if (res.status < 200 || res.status >= 300) process.exit(1);
}
