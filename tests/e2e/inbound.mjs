// The "usually comes in as" line (components/Inbound.tsx) in the train live box and in "Your trip", against MOCKED
// /api/live/ answers (tests/fixtures/live.mjs; no DB keys), EN + DE, at 320, 390 and 1280 px.
//   node tests/tools/serve.mjs &   then   node tests/e2e/inbound.mjs        (OUT=dir also saves screenshots)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { mockLive } from '../fixtures/live.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4599';
const OUT = process.env.OUT || '';
const LAUNCH = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const b = await chromium.launch({ ...LAUNCH, args: ['--font-render-hinting=none'] });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
if (OUT) fs.mkdirSync(OUT, { recursive: true });

async function open(url, live, { w = 390, trip = 'late' } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: OUT ? 2 : 1, isMobile: w < 900, hasTouch: w < 900 });
  await mockLive(ctx, live, { trip });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/scribe-token|_vercel/.test(m.text())) p.errs.push(m.text()); });
  await p.goto(BASE + url, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  p.ov = await p.evaluate(() => document.documentElement.scrollWidth - window.visualViewport.width);
  return p;
}
const close = (p) => p.context().close();
const text = (p, sel) => p.locator(sel).first().innerText().catch(() => '');
async function shot(p, name) {
  if (!OUT) return;
  const box = await p.locator('section.livenow').first().boundingBox().catch(() => null);
  if (box) await p.screenshot({ path: path.join(OUT, `${name}.png`), clip: { x: 0, y: Math.max(0, box.y - 8), width: p.viewportSize().width, height: Math.min(1200, box.height + 16) } });
}

for (const w of [320, 390, 1280]) {
  // 1. Incoming train late enough to hold this one: the line and the knock-on estimate.
  let p = await open('/train/ice-1095/', 'inboundLate', { w });
  let t = await text(p, '.ln-inbound');
  ok(/^Usually comes in as ICE 1094 from München Hbf: 45 min late, expected \d\d:\d\d/.test(t), `${w}: late line (got ${JSON.stringify(t)})`);
  ok(/The train usually needs 10 min to turn round, so expect it to leave around \d\d:\d\d\./.test(t), `${w}: knock-on line (got ${JSON.stringify(t)})`);
  const order = await p.evaluate(() => {
    const box = document.querySelector('section.livenow');
    const a = box?.querySelector('.ln-inbound'), d = box?.querySelector('.ln-leg');
    return a && d ? Boolean(a.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING) : false;
  });
  ok(order, `${w}: the line sits above the departure`);
  ok(p.ov <= 0.5 && p.errs.length === 0, `${w}: no overflow (${p.ov}) or errors (${p.errs.join(' | ')})`);
  await shot(p, `late-${w}`);
  await close(p);

  // 2. German page, same state.
  p = await open('/de/zug/ice-1095/', 'inboundLate', { w });
  t = await text(p, '.ln-inbound');
  ok(/^Kommt meist als ICE 1094 aus München Hbf: 45\u00a0Min\. Verspätung, Ankunft voraussichtlich \d\d:\d\d Uhr/.test(t), `${w} de: late line (got ${JSON.stringify(t)})`);
  ok(/Der Zug braucht meist 10\u00a0Min\. zum Wenden\. Rechne mit einer Abfahrt gegen \d\d:\d\d Uhr\./.test(t), `${w} de: knock-on (got ${JSON.stringify(t)})`);
  ok(p.ov <= 0.5 && p.errs.length === 0, `${w} de: no overflow (${p.ov}) or errors (${p.errs.join(' | ')})`);
  await shot(p, `late-de-${w}`);
  await close(p);
}

// 3. No delay reported: one line, no knock-on.
let p = await open('/train/ice-1095/', 'inboundOn');
let t = await text(p, '.ln-inbound');
ok(/^Usually comes in as ICE 1094 from München Hbf: no delay reported, due \d\d:\d\d$/.test(t.trim()), `on time: one line (got ${JSON.stringify(t)})`);
ok((await p.locator('.ln-knock').count()) === 0, 'on time: no knock-on');
await close(p);

// 4. Incoming train cancelled.
p = await open('/train/ice-1095/', 'inboundCanc');
t = await text(p, '.ln-inbound');
ok(t.trim() === 'Usually comes in as ICE 1094 from München Hbf. ICE 1094 is cancelled today.', `cancelled (got ${JSON.stringify(t)})`);
await close(p);

// 5. A normal answer without the field: no line.
p = await open('/train/ice-1095/', 'late');
ok((await p.locator('.ln-inbound').count()) === 0, 'no inbound field -> no line');
await close(p);

// 6. Train from abroad, before it leaves Amsterdam: the line comes before the Amsterdam line.
p = await open('/train/ice-127/', 'inboundAbroad');
t = await text(p, '.ln-inbound');
ok(/^Usually comes in as ICE 128 from Frankfurt \(Main\) Hbf: 75 min late/.test(t), `abroad (got ${JSON.stringify(t)})`);
ok((await p.locator('.ln-knock').count()) === 1, 'abroad: knock-on shown (75 late, 8 to turn)');
const abroadOrder = await p.evaluate(() => {
  const a = document.querySelector('.ln-inbound'), b = document.querySelector('.ln-abroad');
  return a && b ? Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) : false;
});
ok(abroadOrder, 'abroad: the line comes before the Amsterdam departure line');
await shot(p, 'abroad-390');
await close(p);

// 7. "Your trip" from Amsterdam.
for (const w of [320, 390, 1280]) {
  p = await open('/train/ice-127/?on=Amsterdam%20Centraal&off=D%C3%BCsseldorf%20Hbf', 'late', { w, trip: 'inbound' });
  t = await text(p, 'section.trip .ln-inbound');
  ok(/^Usually comes in as ICE 128 from Frankfurt \(Main\) Hbf: 75 min late/.test(t), `${w} trip (got ${JSON.stringify(t)})`);
  ok(/expect it to leave around/.test(t), `${w} trip: knock-on`);
  ok(p.ov <= 0.5 && p.errs.length === 0, `${w} trip: no overflow (${p.ov}) or errors (${p.errs.join(' | ')})`);
  await shot(p, `trip-${w}`);
  await close(p);
}

await b.close();
console.log(`inbound e2e: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
