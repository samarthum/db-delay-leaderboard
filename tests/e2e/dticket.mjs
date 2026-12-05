// Deutschlandticket pages against the local static server (out/ on :4599):
//   node tests/tools/serve.mjs &  node tests/e2e/dticket.mjs
// Hub and ICE/IC page in both languages at 390, 320 and 1280 px (overflow, console, facts, folds closed, every train
// link resolves), the quiet row on train pages and its anchor, hreflang pairs, and the footer and guide links.
// The date-dependent states (price switch, sections dropping out) are covered by tests/unit/dticket.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = process.env.SHOTS || path.join(ROOT, 'test-results', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const LAUNCH = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const BASE = process.env.BASE || 'http://127.0.0.1:4599';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const b = await chromium.launch({ ...LAUNCH, args: ['--font-render-hinting=none'] });
async function page(w = 390, h = 844) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: w < 900, hasTouch: w < 900, locale: 'en-GB' });
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/scribe-token|api\/live|404 \(Not Found\)/.test(m.text())) p.errs.push(m.text().slice(0, 140)); });
  return p;
}
async function go(p, u) { const r = await p.goto(BASE + u, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); return r; }
const ov = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.visualViewport.width);
const PAGES = [
  ['/deutschlandticket/', 'en', 'hub'], ['/de/deutschlandticket/', 'de', 'hub'],
  ['/deutschlandticket/ice-ic/', 'en', 'ic'], ['/de/deutschlandticket/ice-ic/', 'de', 'ic'],
];
try {
  for (const [u, lang, kind] of PAGES) {
    for (const w of [390, 320, 1280]) {
      const p = await page(w); const r = await go(p, u);
      ok(r.status() === 200, `${u} @${w} status ${r.status()}`);
      ok(await ov(p) <= 0.5, `${u} @${w} no overflow (${await ov(p)})`);
      ok(p.errs.length === 0, `${u} @${w} console clean: ${p.errs.join(' | ')}`);
      ok(await p.locator('h1').count() === 1, `${u} @${w} one h1`);
      ok(await p.evaluate(() => document.documentElement.lang) === lang, `${u} @${w} html lang ${lang}`);
      // No leftover placeholders or "undefined"/"NaN" anywhere in the main text.
      const txt = await p.locator('main').innerText();
      ok(!/\{\w+\}|undefined|NaN/.test(txt), `${u} @${w} no raw placeholder in text`);
      await p.screenshot({ path: path.join(SHOTS, `dticket_${kind}_${lang}_${w}.png`), fullPage: true });
      await p.context().close();
    }
  }
  // Hub: facts strip, valid/not-valid split, section list linking to anchors on the ICE/IC page, folds closed.
  for (const [u, ic] of [['/deutschlandticket/', '/deutschlandticket/ice-ic/'], ['/de/deutschlandticket/', '/de/deutschlandticket/ice-ic/']]) {
    const p = await page(); await go(p, u);
    ok(await p.getByTestId('dt-facts').count() === 1, `${u} facts strip`);
    const links = await p.locator('[data-testid="dt-sections"] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    ok(links.length >= 6, `${u} section links (${links.length})`);
    ok(links.every((h) => h.startsWith(ic)), `${u} section links point at ${ic}`);
    const folds = p.locator('main details');
    ok(await folds.count() === 3, `${u} three folds (${await folds.count()})`);
    ok((await folds.evaluateAll((ds) => ds.filter((d) => d.open).length)) === 0, `${u} folds closed by default`);
    await folds.first().locator('summary').click(); await p.waitForTimeout(150);
    ok(await folds.first().evaluate((d) => d.open), `${u} first fold opens`);
    ok(await ov(p) <= 0.5, `${u} no overflow with a fold open`);
    ok(await p.locator(`main a[href*="deutschlandticket-"]`).count() >= 1, `${u} links to the delay guide`);
    // Every anchor on the hub exists on the ICE/IC page.
    const q = await page(); await go(q, ic);
    for (const h of links.filter((x) => x.includes('#'))) ok(await q.locator(`[id="${h.split('#')[1]}"]`).count() === 1, `${ic} has anchor ${h}`);
    await q.context().close(); await p.context().close();
  }
  // ICE/IC page: sections with train links that all resolve; the "no longer valid" fold.
  for (const u of ['/deutschlandticket/ice-ic/', '/de/deutschlandticket/ice-ic/']) {
    const p = await page(); await go(p, u);
    const secs = p.getByTestId('dt-section');
    ok(await secs.count() === 6, `${u} six sections (${await secs.count()})`);
    const hrefs = [...new Set(await p.locator('[data-testid="dt-section"] a').evaluateAll((as) => as.map((a) => a.getAttribute('href'))))];
    ok(hrefs.length > 100, `${u} train links (${hrefs.length})`);
    let bad = 0;
    for (const h of hrefs) { const r = await p.request.get(BASE + h); if (r.status() !== 200) { bad++; if (bad < 4) console.log('  bad link', h, r.status()); } }
    ok(bad === 0, `${u} every train link resolves (${bad} bad)`);
    ok(hrefs.every((h) => h.startsWith(u.startsWith('/de/') ? '/de/zug/' : '/train/')), `${u} train links in the page language`);
    ok(await p.locator('main details').count() === 2, `${u} two folds (bikes etc., earlier sections)`);
    ok((await p.locator('main details').evaluateAll((ds) => ds.filter((d) => d.open).length)) === 0, `${u} folds closed`);
    // Accessible names keep the type: "IC 1140", not "1140".
    const names = await p.locator('[data-testid="dt-section"] li a').evaluateAll((as) => as.slice(0, 5).map((a) => a.textContent));
    ok(names.every((x) => /^(IC|ICE) \d+$/.test(x)), `${u} link text keeps the type (${names.join(', ')})`);
    await p.context().close();
  }
  // Train pages: a line under the timetable where the ticket counts, linking to the section anchor; none elsewhere.
  for (const [u, anchor] of [['/train/ic-2260/', '/deutschlandticket/ice-ic/#rostock-stralsund'], ['/de/zug/ic-2260/', '/de/deutschlandticket/ice-ic/#rostock-stralsund'], ['/train/ice-1520/', '/deutschlandticket/ice-ic/#rostock-hamburg'], ['/train/ic-2150/', '/deutschlandticket/ice-ic/#erfurt-gera'], ['/train/ic-2270/', '/deutschlandticket/ice-ic/#dresden-chemnitz'], ['/train/ic-181/', '/deutschlandticket/ice-ic/#stuttgart-konstanz']]) {
    for (const w of [390, 320]) {
      const p = await page(w); await go(p, u);
      const row = p.getByTestId('dt-line');
      ok(await row.count() >= 1, `${u} @${w} has a Deutschlandticket row`);
      const hs = await p.locator('[data-testid="dt-line"] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      ok(hs.includes(anchor), `${u} @${w} row links ${anchor} (${hs.join(' ')})`);
      ok(await ov(p) <= 0.5, `${u} @${w} no overflow`);
      ok(p.errs.length === 0, `${u} @${w} console clean: ${p.errs.join(' | ')}`);
      if (w === 390) await p.screenshot({ path: path.join(SHOTS, `dticket_row_${u.replace(/\//g, '_')}.png`), fullPage: true });
      await p.context().close();
    }
  }
  for (const u of ['/train/ice-1541/', '/de/zug/ice-1541/', '/train/ec-114/', '/train/ic-2843/']) {
    const p = await page(); await go(p, u);
    ok(await p.getByTestId('dt-line').count() === 0, `${u} has no Deutschlandticket row`);
    await p.context().close();
  }
  // A reused number whose other run touches a section says on which runs it applies.
  { const p = await page(); await go(p, '/train/ic-2604/');
    const txt = await p.getByTestId('dt-line').innerText();
    ok(/When it runs from Tuttlingen to Stuttgart Hbf/.test(txt), `IC 2604 line names its other run (${txt})`);
    await p.context().close(); }
  // hreflang pairs and canonical.
  for (const [en, de] of [['/deutschlandticket/', '/de/deutschlandticket/'], ['/deutschlandticket/ice-ic/', '/de/deutschlandticket/ice-ic/']]) {
    for (const u of [en, de]) {
      const html = await (await fetch(BASE + u)).text();
      ok(html.includes(`hrefLang="en" href="https://zugmonitor.de${en}"`) && html.includes(`hrefLang="de" href="https://zugmonitor.de${de}"`), `${u} hreflang pair`);
      ok(html.includes(`rel="canonical" href="https://zugmonitor.de${u}"`), `${u} canonical`);
    }
  }
  // Footer link on another page and the link from the delay guide.
  { const p = await page(1280); await go(p, '/');
    ok(await p.locator('footer a[href="/deutschlandticket/"], nav a[href="/deutschlandticket/"]').count() >= 1, 'home links the hub in the footer or menu');
    await p.context().close(); }
  { const p = await page(); await go(p, '/compensation/deutschlandticket-delay/');
    ok(await p.locator('main a[href="/deutschlandticket/"]').count() >= 1, 'delay guide links the hub');
    await p.context().close(); }
  { const p = await page(); await go(p, '/de/entschaedigung/deutschlandticket-verspaetung/');
    ok(await p.locator('main a[href="/de/deutschlandticket/"]').count() >= 1, 'DE delay guide links the hub');
    await p.context().close(); }
  // Sitemap.
  const sm = fs.readFileSync(path.join(ROOT, 'out/sitemap.xml'), 'utf8');
  for (const u of ['/deutschlandticket/', '/de/deutschlandticket/', '/deutschlandticket/ice-ic/', '/de/deutschlandticket/ice-ic/']) ok(sm.includes(`<loc>https://zugmonitor.de${u}</loc>`), `sitemap has ${u}`);
} finally { await b.close(); }
console.log(`dticket e2e: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
