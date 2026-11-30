#!/usr/bin/env node
/**
 * Submit all sitemap URLs to IndexNow (Bing, Yandex, Naver, Seznam; feeds ChatGPT Search & Copilot via Bing).
 * Public verification file lives at public/<INDEXNOW_KEY>.txt (served at https://zugmonitor.de/<key>.txt).
 *
 * Usage:
 *   node scripts/indexnow.mjs           # reads out/sitemap.xml
 *   node scripts/indexnow.mjs --live    # fetches https://zugmonitor.de/sitemap.xml
 *   node scripts/indexnow.mjs --dry     # print count & sample only, do not POST
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "zugmonitor.de";
const KEY = "7f9c4e2a8b1d6f305a9e2c4b8d1f6a3e";
const KEY_LOC = `https://${HOST}/${KEY}.txt`;
const BATCH = 10000;

const live = process.argv.includes("--live");
const dry = process.argv.includes("--dry");

let xml = "";
if (live) {
  const r = await fetch(`https://${HOST}/sitemap.xml`, { headers: { "User-Agent": "zugmonitor/1.0 (+https://zugmonitor.de)" } });
  if (!r.ok) throw new Error(`sitemap fetch failed: ${r.status}`);
  xml = await r.text();
} else {
  xml = fs.readFileSync(path.join(ROOT, "out", "sitemap.xml"), "utf8");
}

const urls = [...new Set([...xml.matchAll(/<loc>(https:\/\/zugmonitor\.de[^<]+)<\/loc>/g)].map((m) => m[1]))];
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
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOC, urlList: chunk }),
  });
  const text = await res.text().catch(() => "");
  console.log(`indexnow batch ${i / BATCH + 1}: HTTP ${res.status} (${chunk.length} URLs)${text ? ` — ${text.slice(0, 200)}` : ""}`);
  if (res.status < 200 || res.status >= 300) process.exit(1);
}
