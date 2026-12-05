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
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: chunk }),
  });
  const text = await res.text().catch(() => "");
  console.log(
    `indexnow batch ${i / BATCH + 1}: HTTP ${res.status} (${chunk.length} URLs)${text ? ` — ${text.slice(0, 200)}` : ""}`,
  );
  if (res.status < 200 || res.status >= 300) process.exit(1);
}
