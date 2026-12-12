// End-to-end verification of upcoming-trains filtering + progressive "Earlier trains" reveal
// across all three route train list surfaces:
//   1. Inline route search (RouteView, e.g. "Düsseldorf to Amsterdam")
//   2. Cross-border static route page (/route/duesseldorf-hbf-amsterdam-centraal/)
//   3. Domestic static route page (/route/koeln-hbf-berlin-hbf/)
// Plus explicit time query bypass, late-night fallback, German copy, and 320/390/1280px viewports.
//   node tests/tools/serve.mjs &   then   node tests/e2e/upcoming.mjs
import { chromium } from 'playwright';
import { mockLive } from '../fixtures/live.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4599';
const LAUNCH = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const b = await chromium.launch({ ...LAUNCH, args: ['--font-render-hinting=none'] });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

async function makePage(width, hour, minute) {
  const mobile = width < 700;
  const ctx = await b.newContext({
    viewport: { width, height: mobile ? 844 : 900 },
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'en-GB', timezoneId: 'America/New_York',
  });
  await mockLive(ctx, 'unknown');
  const p = await ctx.newPage();
  await p.addInitScript(({ h, m }) => {
    const Orig = Date;
    const fixed = Orig.UTC(2026, 11, 5, h - 1, m);
    class FakeDate extends Orig {
      constructor(...args) { super(...(args.length ? args : [fixed])); }
      static now() { return fixed; }
    }
    window.Date = FakeDate;
  }, { h: hour, m: minute });
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/scribe-token/.test(m.text())) p.errs.push(m.text()); });
  return p;
}

const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.visualViewport.width);
const depMin = (txt) => {
  const m = txt.match(/(\d{2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
};

async function searchRoute(p, langPath, q) {
  await p.goto(`${BASE}${langPath}/`, { waitUntil: 'networkidle' });
  const input = p.locator('main input[type=search]');
  const mobile = (p.viewportSize()?.width ?? 1280) < 700;
  if (mobile) { await input.tap(); await p.waitForTimeout(250); }
  else { await input.click(); }
  await p.keyboard.type(q, { delay: 20 });
  await p.waitForTimeout(800);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1800);
}

// 1. Inline RouteView: "düsseldorf to amsterdam" at 16:50 (390px + 320px + 1280px)
for (const w of [390, 320, 1280]) {
  const p = await makePage(w, 16, 50);
  await searchRoute(p, '', 'düsseldorf to amsterdam');
  const rows = p.locator('[class*=option]');
  const firstText = await rows.first().innerText();
  const firstDep = depMin(firstText);
  ok(firstDep >= 16 * 60 + 35, `search@${w} 16:50: first train is upcoming (${firstText.replace(/\s+/g, ' ')})`);
  const earlierBtn = p.locator('button:has-text("Earlier trains")');
  ok(await earlierBtn.isVisible(), `search@${w} 16:50: Earlier trains button visible`);
  const beforeCount = await rows.count();
  const m0 = (await earlierBtn.innerText()).match(/\((\d+)\)/);
  const hidden0 = m0 ? Number(m0[1]) : 0;
  ok(hidden0 > 0, `search@${w} 16:50: hidden count > 0 (${hidden0})`);
  // Click bit by bit until all earlier trains are revealed
  await earlierBtn.click();
  await p.waitForTimeout(150);
  const afterCount1 = await rows.count();
  const firstDepAfter1 = depMin(await rows.first().innerText());
  ok(afterCount1 > beforeCount && afterCount1 <= beforeCount + 4, `search@${w}: 1st click reveals <=4 (${beforeCount} -> ${afterCount1})`);
  ok(firstDepAfter1 < firstDep, `search@${w}: 1st click prepends earlier train (${firstDepAfter1} < ${firstDep})`);
  let guard = 0;
  while ((await earlierBtn.count()) > 0 && guard < 10) {
    await earlierBtn.click();
    await p.waitForTimeout(100);
    guard++;
  }
  ok((await earlierBtn.count()) === 0, `search@${w}: Earlier trains button hides once start reached`);
  ok((await overflow(p)) <= 1, `search@${w}: no horizontal overflow (${await overflow(p)})`);
  ok(p.errs.length === 0, `search@${w}: no console errors (${p.errs.join('; ')})`);
  await p.context().close();
}

// 2. Explicit time query ("8:25 düsseldorf to amsterdam") at 16:50 does NOT hide morning trains
{
  const p = await makePage(390, 16, 50);
  await searchRoute(p, '', '8:25 düsseldorf to amsterdam');
  const firstText = await p.locator('[class*=option]').first().innerText();
  const d = depMin(firstText);
  ok(d >= 6 * 60 && d <= 10 * 60, `explicit time 8:25 at 16:50: shows morning train first (${firstText.replace(/\s+/g, ' ')})`);
  ok((await p.locator('button:has-text("Earlier trains")').count()) === 0, 'explicit time: no Earlier trains button');
  await p.context().close();
}

// 2b. Multi-group cross-border search ("Köln Bruxelles") at 17:00 never leaks departed border-fallback trains
{
  const p = await makePage(390, 17, 0);
  await searchRoute(p, '', 'Köln Bruxelles');
  const allTexts = await p.locator('[class*=option]').allInnerTexts();
  ok(allTexts.length > 0 && allTexts.every((t) => depMin(t) >= 16 * 60 + 45), `Köln Bruxelles 17:00: every visible train is upcoming (${allTexts.map((t) => t.replace(/\s+/g, ' ')).join(' | ')})`);
  await p.context().close();
}

// 3. Late night fallback (23:50): never empty, shows last trains + Earlier trains
{
  const p = await makePage(390, 23, 50);
  await searchRoute(p, '', 'düsseldorf to amsterdam');
  const count = await p.locator('[class*=option]').count();
  ok(count > 0 && count <= 4, `late night 23:50 search: shows fallback last trains (${count})`);
  ok(await p.locator('button:has-text("Earlier trains")').isVisible(), 'late night 23:50: Earlier trains visible');
  await p.context().close();
}

// 4. Cross-border static route page (/route/duesseldorf-hbf-amsterdam-centraal/) at 16:50
{
  const p = await makePage(390, 16, 50);
  await p.goto(`${BASE}/route/duesseldorf-hbf-amsterdam-centraal/`, { waitUntil: 'networkidle' });
  const rows = p.locator('section[aria-labelledby=cb-trains] table.tt tbody tr');
  const firstText = await rows.first().innerText();
  ok(depMin(firstText) >= 16 * 60 + 35, `cross-border page 16:50: first train upcoming (${firstText.replace(/\s+/g, ' ')})`);
  const btn = p.locator('button.rt-earlier');
  ok(await btn.isVisible(), 'cross-border page 16:50: Earlier trains button visible');
  const n0 = await rows.count();
  await btn.click();
  await p.waitForTimeout(150);
  const n1 = await rows.count();
  ok(n1 > n0 && n1 <= n0 + 4, `cross-border page: click reveals <=4 (${n0} -> ${n1})`);
  ok((await overflow(p)) <= 1, `cross-border page: no overflow (${await overflow(p)})`);
  ok(p.errs.length === 0, `cross-border page: no errors (${p.errs.join('; ')})`);
  await p.context().close();
}

// 5. Domestic static route page (/route/koeln-hbf-berlin-hbf/) at 16:50 + German /de/
{
  const p = await makePage(390, 16, 50);
  await p.goto(`${BASE}/route/koeln-hbf-berlin-hbf/`, { waitUntil: 'networkidle' });
  const rows = p.locator('section[aria-labelledby=trains] table.tt tbody tr');
  const firstText = await rows.first().innerText();
  ok(depMin(firstText) >= 16 * 60 + 35, `domestic page 16:50: first train upcoming (${firstText.replace(/\s+/g, ' ')})`);
  const btn = p.locator('button.rt-earlier');
  ok(await btn.isVisible(), 'domestic page 16:50: Earlier trains button visible');
  const n0 = await rows.count();
  await btn.click();
  await p.waitForTimeout(150);
  const n1 = await rows.count();
  ok(n1 === n0 + 6 || n1 > n0, `domestic page: click reveals earlier chunk (${n0} -> ${n1})`);
  // Switching to "Most on time" shows full list and hides Earlier trains
  await p.locator('button:has-text("Most on time")').click();
  await p.waitForTimeout(150);
  ok((await btn.count()) === 0, 'domestic page: Most on time hides Earlier trains');
  await p.context().close();

  // German version at 320px
  const de = await makePage(320, 16, 50);
  await de.goto(`${BASE}/de/strecke/koeln-hbf-berlin-hbf/`, { waitUntil: 'networkidle' });
  ok(await de.locator('button:has-text("Frühere Züge")').isVisible(), 'de domestic@320: Frühere Züge visible');
  ok((await overflow(de)) <= 1, `de domestic@320: no overflow (${await overflow(de)})`);
  ok(de.errs.length === 0, `de domestic@320: no errors (${de.errs.join('; ')})`);
  await de.context().close();
}

await b.close();
console.log(`upcoming: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
