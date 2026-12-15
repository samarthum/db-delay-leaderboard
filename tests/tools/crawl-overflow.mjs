// Every page in out/sitemap.xml at 390 px: horizontal overflow and console errors. Needs the test server running.
//   node tests/tools/crawl-overflow.mjs [substring-filter]
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = process.env.BASE || 'http://127.0.0.1:4599';
const LAUNCH = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const sm = fs.readFileSync(path.join(ROOT, 'out/sitemap.xml'), 'utf8');
let urls = [...sm.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
if (process.argv[2]) urls = urls.filter((u) => u.includes(process.argv[2]));
// Keep serial checks on small machines and remote hosts. Larger local builds
// can opt into bounded parallel checks without skipping any sitemap entries.
const local = ["127.0.0.1", "localhost"].includes(new URL(BASE).hostname);
const jobs = local ? Math.min(16, Math.max(1, parseInt(process.env.CRAWL_JOBS, 10) || 1)) : 1;
const bad = [], errs = [];
let done = 0;
async function check(ctx, n) {
  const p = await ctx.newPage(); const ce = [];
  p.on('console', (m) => m.type() === 'error' && ce.push(m.text().slice(0, 160))); p.on('pageerror', (e) => ce.push(String(e).slice(0, 160)));
  try {
    await p.goto(BASE + urls[n], { waitUntil: 'load', timeout: 20000 }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
    // Measure against visualViewport: under mobile emulation innerWidth grows with the overflow.
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.visualViewport.width);
    if (ov > 0.5) bad.push([urls[n], ov]); if (ce.length) errs.push([urls[n], ce[0]]);
  } catch (e) { errs.push([urls[n], 'ERR ' + e.message.slice(0, 80)]); }
  await p.close();
  if (++done % 500 === 0) console.log(`checked ${done}/${urls.length}`);
}
for (let start = 0; start < urls.length; start += 25) {
  const b = await chromium.launch({ ...LAUNCH, args: ['--font-render-hinting=none'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const end = Math.min(start + 25, urls.length);
  let next = start;
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (next < end) await check(ctx, next++);
  }));
  await b.close();
}
console.log(`crawl: ${urls.length} pages, overflow ${bad.length}, errors ${errs.length}`);
for (const x of [...bad, ...errs].slice(0, 30)) console.log(' ', ...x);
process.exit(bad.length || errs.length ? 1 : 0);
