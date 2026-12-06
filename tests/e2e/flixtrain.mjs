// End-to-end checks for the FlixTrain hub (/flixtrain/, /de/flixtrain/), FLX train pages,
// brand search ("flixtrain"), #compensation fold auto-open, and switched-off waitlist/privacy gates.
//   node tests/tools/serve.mjs &   then   node tests/e2e/flixtrain.mjs
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:4599';
const LAUNCH = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const b = await chromium.launch({ ...LAUNCH, args: ['--font-render-hinting=none'] });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

async function makePage(w, h) {
  const mobile = w < 700;
  const ctx = await b.newContext({
    viewport: { width: w, height: h },
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'en-GB',
  });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/api\/live|404/.test(m.text())) p.errs.push(m.text()); });
  return p;
}

const ov = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.visualViewport.width);

// 1. FlixTrain hub across EN + DE, 390 / 320 / 1280 px
for (const [url, w, h, h1Re] of [
  ['/flixtrain/', 390, 844, /^FlixTrain delays$/],
  ['/flixtrain/', 320, 700, /^FlixTrain delays$/],
  ['/flixtrain/', 1280, 900, /^FlixTrain delays$/],
  ['/de/flixtrain/', 390, 844, /^FlixTrain Verspätung$/],
  ['/de/flixtrain/', 320, 700, /^FlixTrain Verspätung$/],
  ['/de/flixtrain/', 1280, 900, /^FlixTrain Verspätung$/],
]) {
  const p = await makePage(w, h);
  await p.goto(BASE + url, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  const h1 = (await p.locator('main h1').innerText()).trim();
  ok(h1Re.test(h1), `${url}@${w}: h1 "${h1}"`);
  const rows = await p.locator('section[aria-labelledby=flx-trains] tbody tr').count();
  ok(rows >= 20, `${url}@${w}: lists regular FLX trains (${rows})`);
  const open = await p.locator('#compensation').evaluate((el) => el.open);
  ok(!open, `${url}@${w}: compensation fold starts closed`);
  ok((await ov(p)) <= 0.5, `${url}@${w}: no horizontal overflow (${await ov(p)})`);
  ok(p.errs.length === 0, `${url}@${w}: clean console (${p.errs.join('; ')})`);
  await p.context().close();
}

// 2. Hash link #compensation opens the fold automatically + paragraphs have spacing
for (const url of ['/flixtrain/#compensation', '/de/flixtrain/#compensation']) {
  const p = await makePage(390, 844);
  await p.goto(BASE + url, { waitUntil: 'networkidle' });
  await p.waitForTimeout(200);
  const open = await p.locator('#compensation').evaluate((el) => el.open);
  ok(open, `${url}: #compensation opens fold`);
  const gap = await p.locator('#compensation .body p').evaluateAll((ps) => {
    if (ps.length < 2) return 0;
    const a = ps[0].getBoundingClientRect(), b = ps[1].getBoundingClientRect();
    return Math.round(b.top - a.bottom);
  });
  ok(gap >= 8, `${url}: fold paragraphs have visible spacing (${gap}px)`);
  await p.context().close();
}

// 3. FlixTrain train pages (ranked + search-built): brand heading, no "DB's own rule", links to Flix fold (never DB claim)
for (const [url, foldHref] of [
  ['/train/flx-1807/', '/flixtrain/#compensation'],
  ['/de/zug/flx-1807/', '/de/flixtrain/#compensation'],
  ['/train/flx-1234/', '/flixtrain/#compensation'],
]) {
  const p = await makePage(390, 844);
  await p.goto(BASE + url, { waitUntil: 'networkidle' });
  const h1 = (await p.locator('main h1').innerText()).trim();
  ok(/^FlixTrain FLX \d+/.test(h1), `${url}: branded h1 (${h1})`);
  const body = await p.locator('main').innerText();
  ok(!/DB's own rule|DB-Regel/.test(body), `${url}: never labels 6+ bar as DB's own rule`);
  const flixLink = p.locator(`main a[href="${foldHref}"]`);
  ok((await flixLink.count()) === 1, `${url}: links to ${foldHref}`);
  ok((await p.locator('main a[href="/compensation/"], main a[href="/de/entschaedigung/"]').count()) === 0, `${url}: no DB compensation link`);
  ok((await p.locator('[data-testid="alert-signup"]').count()) === 0, `${url}: waitlist form hidden while off`);
  ok((await ov(p)) <= 0.5, `${url}: no overflow (${await ov(p)})`);
  // Clicking the Flix compensation link lands on the hub with the fold open
  await flixLink.click();
  await p.waitForURL(`**${foldHref}`, { timeout: 6000 });
  await p.waitForTimeout(250);
  const open = await p.locator('#compensation').evaluate((el) => el.open);
  ok(open, `${url}: clicking compensation link opens hub fold`);
  await p.context().close();
}

// 4. Search "flixtrain" offers the hub page and Enter navigates straight to /flixtrain/
{
  const p = await makePage(390, 844);
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  await p.locator('main input[type=search]').tap();
  await p.waitForTimeout(250);
  await p.keyboard.type('flixtrain', { delay: 20 });
  await p.waitForTimeout(450);
  ok(await p.locator('[role=dialog] button:has-text("FlixTrain delays")').isVisible(), 'search "flixtrain": offers FlixTrain hub');
  await p.keyboard.press('Enter');
  await p.waitForURL('**/flixtrain/', { timeout: 6000 });
  ok(p.url().endsWith('/flixtrain/'), `search "flixtrain" + Enter lands on /flixtrain/ (${p.url()})`);
  await p.context().close();
}

// 5. Switched-off waitlist & unpublished privacy gates
for (const [path, method, want] of [
  ['/privacy/', 'GET', 404],
  ['/de/datenschutz/', 'GET', 404],
  ['/api/alerts/', 'POST', 503],
]) {
  const r = await fetch(BASE + path, { method });
  ok(r.status === want, `gate ${method} ${path} -> ${r.status} (want ${want})`);
}

await b.close();
console.log(`flixtrain: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
