// "What now?" under a train's live status (components/WhatNow.tsx) in every live state, against MOCKED /api/live/
// answers (tests/fixtures/live.mjs; no DB keys), plus the static per-train compensation fold (components/TrainRights.tsx)
// and the "train cancelled" guide.
//   node tests/tools/serve.mjs &   then   node tests/e2e/whatnow.mjs        (OUT=dir also saves a screenshot per state)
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

const COMP = JSON.parse(fs.readFileSync(new URL('../../data/compensation.json', import.meta.url))).trains;

async function open(url, { w = 390, live = 'disabled' } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: OUT ? 2 : 1, isMobile: w < 900, hasTouch: w < 900, locale: 'en-GB' });
  await mockLive(ctx, live);
  const p = await ctx.newPage();
  p.errs = [];
  p.apiCalls = [];
  p.on('request', (r) => { if (r.url().includes('/api/live/')) p.apiCalls.push(decodeURIComponent(r.url())); });
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/scribe-token|_vercel/.test(m.text())) p.errs.push(m.text()); });
  await p.goto(BASE + url, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(400);
  p.ov = await p.evaluate(() => document.documentElement.scrollWidth - window.visualViewport.width);
  return p;
}
const close = (p) => p.context().close();
/** Visible text lines of an element at the current width: distinct line boxes of its rendered text, a table row as one
 *  line, the closed fold's body excluded. */
const lines = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return 0;
  const tops = new Set();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const host = n.parentElement;
    if (host.closest('details:not([open]) > :not(summary)')) continue;
    const row = host.closest('tr');
    if (row) { tops.add(Math.round(row.getBoundingClientRect().top)); continue; }
    const r = document.createRange();
    r.selectNodeContents(n);
    for (const rect of r.getClientRects()) if (rect.width > 0) tops.add(Math.round(rect.top + rect.height / 2));
  }
  // Text pieces on one visual line can differ by a pixel or two (bold vs regular): merge tops within 6 px.
  const sorted = [...tops].sort((a, b) => a - b);
  return sorted.filter((t, i) => i === 0 || t - sorted[i - 1] > 6).length;
}, sel);
async function shot(p, name) {
  if (!OUT) return;
  const box = await p.locator('section.livenow').first().boundingBox().catch(() => null);
  if (box) await p.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true, clip: { x: 0, y: Math.max(0, box.y - 8), width: p.viewportSize().width, height: Math.min(1600, box.height + 16) } });
  else await p.screenshot({ path: path.join(OUT, `${name}.png`) });
}
const report = [];

try {
  const pages = [
    ['/train/ice-1541/', 'ICE 1541', 'en'],
    ['/de/zug/ice-1541/', 'ICE 1541', 'de'],
    ['/train/ice-1033/', 'ICE 1033', 'en'],
    ['/de/zug/ice-1033/', 'ICE 1033', 'de'],
  ];
  // Live states. `alt`: the next trains list (only before departure or when cancelled).
  const states = [
    { live: 'disabled', box: false, wn: null },
    { live: 'next', box: false, wn: null },
    { live: 'onTime', box: true, wn: null },
    { live: 'late', box: true, wn: null }, // 12 min: below every rule
    { live: 'late25', box: true, wn: '20', alt: true },
    { live: 'late70', box: true, wn: '60', alt: false },
    { live: 'late130', box: true, wn: '120', alt: false },
    { live: 'cancelled', box: true, wn: 'canc', alt: true },
    { live: 'platform', box: true, wn: 'stop', alt: false }, // running, only the last stop cancelled
  ];
  for (const [url, train, lang] of pages) {
    for (const s of states) {
      const p = await open(url, { live: s.live });
      if (s.box) await p.locator('section.livenow').first().waitFor({ timeout: 5000 }).catch(() => {});
      if (s.wn && s.alt) await p.waitForLoadState('networkidle');
      const tag = `${train} ${lang} ${s.live}`;
      ok(p.errs.length === 0, `${tag}: console ${p.errs.join(' | ')}`);
      ok(p.ov <= 0, `${tag}: overflow ${p.ov}`);
      ok((await p.locator('section.livenow').count()) === (s.box ? 1 : 0), `${tag}: live box ${s.box}`);
      const wn = p.locator('[data-testid=whatnow]');
      ok((await wn.count()) === (s.wn ? 1 : 0), `${tag}: what-now block ${s.wn}`);
      const routeCalls = p.apiCalls.filter((u) => u.includes('from=')).length;
      if (s.wn) {
        ok((await wn.getAttribute('data-tier')) === s.wn, `${tag}: tier`);
        ok((await wn.locator('details').count()) === 1 && !(await wn.locator('details').evaluate((d) => d.open)), `${tag}: rights fold closed`);
        const rows = await wn.locator('tbody tr').count();
        ok(s.alt ? rows === 2 : rows === 0, `${tag}: next trains ${rows}`);
        ok(routeCalls === (s.alt ? 1 : 0), `${tag}: route board requests ${routeCalls}`);
        if (s.alt) ok(!(await wn.innerText()).includes('IC 2041') && !(await wn.innerText()).includes(train), `${tag}: no cancelled or same train in the list`);
        ok((await p.locator('.ln-after').count()) === 0, `${tag}: LiveNow's own follow-up links hidden`);
        const doText = await wn.locator('p').first().innerText();
        ok(!/on time|pünktlich|you are owed|you get|steht dir zu/i.test(doText), `${tag}: honest wording "${doText}"`);
        const visible = await lines(p, '[data-testid=whatnow]');
        report.push(`${tag}: ${visible} visible lines`);
        ok(visible <= 8, `${tag}: ${visible} visible lines`);
        await shot(p, `${train.replace(' ', '-').toLowerCase()}-${lang}-${s.live}`);
        // Opening the fold shows the rules; a guide link logs a virtual pageview under /out/whatnow/.
        await wn.locator('summary').click();
        ok((await wn.locator('details li').count()) >= 2, `${tag}: rules inside the fold`);
        const link = wn.locator('p a[href*="compensation"], p a[href*="entschaedigung"]').first();
        // 60+, 120+ and cancelled: the claim form, filled in with this train, its stops and today's date.
        const form = wn.locator('p a[href*="claim-form/?"], p a[href*="fahrgastrechte-formular/?"]');
        ok((await form.count()) === (s.wn === '20' ? 0 : 1), `${tag}: claim form link only from 60 min or cancelled`);
        if (s.wn !== '20') ok(/train=ICE\+\d+&on=.+&off=.+&date=20\d\d-\d\d-\d\d/.test((await form.first().getAttribute('href')) ?? ''), `${tag}: claim form link carries the trip`);
        await p.evaluate(() => document.addEventListener('click', (e) => e.preventDefault(), { capture: true, once: true }));
        await link.click();
        const q = await p.evaluate(() => JSON.stringify(window.vaq || []));
        ok(/\/out\/whatnow\/(guide-|comp|claimform)/.test(q), `${tag}: click logged as /out/whatnow/ pageview (${q.slice(0, 120)})`);
      } else {
        ok(routeCalls === 0, `${tag}: no route board request (${routeCalls})`);
      }
      if (s.wn && s.live === 'cancelled') await shot(p, `${train.replace(' ', '-').toLowerCase()}-${lang}-${s.live}-fold-open`);
      else if (!s.wn && lang === 'en') await shot(p, `${train.replace(' ', '-').toLowerCase()}-${lang}-${s.live}`);
      await close(p);
    }
  }

  // German is longer: 320 px; desktop 1280.
  for (const [w, live] of [[320, 'cancelled'], [320, 'late70'], [320, 'late25'], [1280, 'late25'], [1280, 'cancelled']]) {
    for (const url of ['/de/zug/ice-1033/', '/train/ice-1541/']) {
      const p = await open(url, { w, live });
      ok(p.ov <= 0, `${url} ${w}px ${live}: overflow ${p.ov}`);
      ok(p.errs.length === 0, `${url} ${w}px ${live}: console ${p.errs.join(' | ')}`);
      await p.locator('[data-testid=whatnow]').first().waitFor({ timeout: 5000 }).catch(() => {});
      ok((await p.locator('[data-testid=whatnow]').count()) === 1, `${url} ${w}px ${live}: block shows`);
      if (url.startsWith('/de') && w === 320) await shot(p, `ice-1033-de-320-${live}`);
      await close(p);
    }
  }

  // FlixTrain: other conditions, no block and no static fold.
  { const p = await open('/train/flx-1234/', { live: 'late70' });
    ok((await p.locator('section.livenow').count()) === 1, 'FLX 1234: live box shows');
    ok((await p.locator('[data-testid=whatnow]').count()) === 0, 'FLX 1234: no what-now block');
    ok((await p.locator('[data-testid=train-rights]').count()) === 0, 'FLX 1234: no static fold');
    ok((await p.locator('main a[href="/flixtrain/#compensation"]').count()) >= 1, 'FLX 1234: links the FlixTrain compensation fold');
    ok((await p.locator('main a[href^="/compensation/"]').count()) === 0, 'FLX 1234: no link to DB compensation pages');
    await close(p); }

  // Static fold: in the HTML (indexable), closed, numbers equal data/compensation.json.
  for (const [url, train, lang] of [['/train/ice-1033/', 'ICE 1033', 'en'], ['/de/zug/ice-1033/', 'ICE 1033', 'de'], ['/train/ice-1541/', 'ICE 1541', 'en']]) {
    const html = await (await fetch(BASE + url)).text();
    const [n, n60] = COMP[train];
    const pct = (100 * n60 / n).toFixed(1);
    ok(html.includes('data-testid="train-rights"'), `${url}: static fold in the HTML`);
    ok(html.includes(lang === 'de' ? pct.replace('.', ',') : pct), `${url}: 60+ share ${pct} in the HTML`);
    ok(html.includes(lang === 'de' ? '/de/entschaedigung/zug-ausgefallen/' : '/compensation/train-cancelled/'), `${url}: links the cancelled guide`);
    const p = await open(url);
    const f = p.locator('[data-testid=train-rights] details');
    ok((await f.count()) === 1 && !(await f.evaluate((d) => d.open)), `${url}: fold closed`);
    report.push(`${url} static: ${await lines(p, '[data-testid=train-rights]')} visible line(s)`);
    await close(p);
  }
  for (const url of ['/train/ice-1113/', '/train/ic-1082/']) {
    const res = await fetch(BASE + url);
    if (res.status === 200) ok(!(await res.text()).includes('data-testid="train-rights"'), `${url}: no static fold (few runs or none 60+ late)`);
  }

  // The guide: own URL in both languages, hreflang pair, in the sitemap, linked from the Compensation page.
  for (const [url, other] of [['/compensation/train-cancelled/', '/de/entschaedigung/zug-ausgefallen/'], ['/de/entschaedigung/zug-ausgefallen/', '/compensation/train-cancelled/']]) {
    const p = await open(url);
    ok(p.errs.length === 0 && p.ov <= 0, `${url}: console/overflow`);
    ok((await p.locator('h1').count()) === 1, `${url}: one h1`);
    ok((await p.locator(`link[rel=alternate][hreflang="${other.startsWith('/de/') ? 'de' : 'en'}"][href$="${other}"]`).count()) === 1, `${url}: hreflang to ${other}`);
    await shot(p, url.includes('/de/') ? 'guide-de' : 'guide-en');
    await close(p);
  }
  const sm = await (await fetch(BASE + '/sitemap.xml')).text();
  ok(sm.includes('/compensation/train-cancelled/') && sm.includes('/de/entschaedigung/zug-ausgefallen/'), 'sitemap lists the guide');
  for (const url of ['/compensation/', '/de/entschaedigung/']) {
    const html = await (await fetch(BASE + url)).text();
    ok(/href="\/(de\/entschaedigung\/zug-ausgefallen|compensation\/train-cancelled)\/"/.test(html), `${url}: links the guide`);
  }
} finally {
  await b.close();
}
console.log(report.join('\n'));
console.log(`whatnow: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
