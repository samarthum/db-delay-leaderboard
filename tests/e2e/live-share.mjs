// The train page's share icon while today's run is live: the message it hands to the share sheet (or the clipboard)
// in every live state, EN + DE, against MOCKED /api/live/ answers; the train's record when nothing is live; the
// virtual pageview /out/share-live/<page path>; layout at 390 / 320 / 1280 px. No DB keys needed.
//   node tests/tools/serve.mjs &   then   node tests/e2e/live-share.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
import { stamp } from '../fixtures/live.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4599';
const LAUNCH = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const b = await chromium.launch({ ...LAUNCH, args: ['--font-render-hinting=none'] });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (got, want, m) => ok(got === want, `${m}\n   got:  ${JSON.stringify(got)}\n   want: ${JSON.stringify(want)}`);

const TRAINS = JSON.parse(fs.readFileSync(new URL('../../data/live-trains.json', import.meta.url)));
const TRAIN = 'ICE 1541';
const [, FROM, , , TO, , , DUR] = TRAINS[TRAIN];
const clock = (s) => `${s.slice(6, 8)}:${s.slice(8, 10)}`;
const after = (s, n) => { const m = (Number(s.slice(6, 8)) * 60 + Number(s.slice(8, 10)) + n) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const NB = ' ';

// Each state: the mocked run (stamps fixed once, so the expected text and the answer agree) and the message per language.
const run = (o) => ({ found: true, state: 'soon', late: 0, canc: false, plat: '7', platChanged: false, lateArr: null, arrLive: true, arrCanc: false, abroadDest: false, asOf: stamp(0), abroad: null, ...o });
function states() {
  const s = {};
  { const pd = stamp(40), pa = stamp(40 + DUR);
    s.soon = { run: run({ state: 'soon', pd, pa }),
      en: `${TRAIN} today: no delay reported, due in ${TO} at ${clock(pa)}.`,
      de: `${TRAIN} heute: keine Verspätung gemeldet, Ankunft in ${TO} um ${clock(pa)}${NB}Uhr.` }; }
  { const pd = stamp(-60), pa = stamp(-60 + DUR);
    s.runningOn = { run: run({ state: 'running', pd, pa, late: 0, lateArr: 0 }), en: `${TRAIN} today: no delay reported, due in ${TO} at ${clock(pa)}.`,
      de: `${TRAIN} heute: keine Verspätung gemeldet, Ankunft in ${TO} um ${clock(pa)}${NB}Uhr.` }; }
  { const pd = stamp(-60), pa = stamp(-60 + DUR);
    s.late25 = { run: run({ state: 'running', pd, pa, late: 22, lateArr: 25 }),
      en: `${TRAIN} today: 25 min late, expected in ${TO} at ${after(pa, 25)} instead of ${clock(pa)}.`,
      de: `${TRAIN} heute: aktuell 25${NB}Min. Verspätung, Ankunft in ${TO} voraussichtlich um ${after(pa, 25)}${NB}Uhr statt ${clock(pa)}${NB}Uhr.` }; }
  { const pd = stamp(30);
    s.cancelled = { run: run({ state: 'cancelled', pd, late: null, canc: true, pa: null }),
      en: `${TRAIN} from ${FROM} to ${TO} is cancelled today (was due to leave at ${clock(pd)}).`,
      de: `${TRAIN} von ${FROM} nach ${TO} fällt heute aus (planmäßige Abfahrt ${clock(pd)}${NB}Uhr).` }; }
  { const pd = stamp(-DUR - 30), pa = stamp(-30);
    s.arrivedLate = { run: run({ state: 'arrived', pd, pa, late: 3, lateArr: 8 }),
      // Past DB's arrival time: the same wording as before it (the page never says "arrived" either).
      en: `${TRAIN} today: 8 min late, expected in ${TO} at ${after(pa, 8)} instead of ${clock(pa)}.`,
      de: `${TRAIN} heute: aktuell 8${NB}Min. Verspätung, Ankunft in ${TO} voraussichtlich um ${after(pa, 8)}${NB}Uhr statt ${clock(pa)}${NB}Uhr.` }; }
  { const pd = stamp(-DUR - 30), pa = stamp(-30);
    s.arrivedOn = { run: run({ state: 'arrived', pd, pa, late: 0, lateArr: 0 }),
      en: `${TRAIN} today: no delay reported, due in ${TO} at ${clock(pa)}.`,
      de: `${TRAIN} heute: keine Verspätung gemeldet, Ankunft in ${TO} um ${clock(pa)}${NB}Uhr.` }; }
  { const pd = stamp(-20), pa = stamp(-20 + DUR);
    s.arrCanc = { run: run({ state: 'running', pd, pa, late: 5, arrCanc: true }),
      en: `${TRAIN} today: Deutsche Bahn reports no stop at ${TO}.`,
      de: `${TRAIN} heute: Halt in ${TO} entfällt laut Deutscher Bahn.` }; }
  { const pd = stamp(25);
    s.noArrLate = { run: run({ state: 'soon', pd, pa: null, late: 12 }),
      en: `${TRAIN} today: 12 min late leaving ${FROM}, at ${after(pd, 12)} instead of ${clock(pd)}. No arrival forecast yet.`,
      de: `${TRAIN} heute: 12${NB}Min. Verspätung, Abfahrt in ${FROM} um ${after(pd, 12)}${NB}Uhr statt ${clock(pd)}${NB}Uhr. Noch keine Prognose für die Ankunft.` }; }
  { const pd = stamp(25);
    s.noArrOn = { run: run({ state: 'soon', pd, pa: null, late: 0 }),
      en: `${TRAIN} today: departure from ${FROM} at ${clock(pd)}, no delay reported. No arrival forecast yet.`,
      de: `${TRAIN} heute: Abfahrt in ${FROM} um ${clock(pd)}${NB}Uhr, keine Verspätung gemeldet. Noch keine Prognose für die Ankunft.` }; }
  return s;
}
const S = states();
const body = (st) => (st === 'next'
  ? { ok: true, train: TRAIN, from: FROM, to: TO, run: null, next: { pd: stamp(300), liveFrom: stamp(120) } }
  : st === 'unknown' ? { ok: false, error: 'unknown' }
  : { ok: true, train: TRAIN, from: FROM, border: FROM, to: TO, run: S[st].run });

// share: 'ok' (sheet takes it), 'abort' (the visitor closes the sheet), 'none' (no Web Share: clipboard).
async function open(url, st, { w = 390, h = 844, share = 'ok' } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 900, hasTouch: w < 900, locale: 'en-GB' });
  if (share === 'none') await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await ctx.addInitScript((mode) => {
    window.__shared = [];
    if (mode === 'none') { Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true }); return; }
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async (d) => {
      window.__shared.push({ title: d.title, text: d.text, url: d.url, files: (d.files || []).length });
      if (mode === 'abort') throw new DOMException('closed', 'AbortError');
    } });
  }, share);
  await ctx.route('**/api/live/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body(st)) }));
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/scribe-token/.test(m.text())) p.errs.push(m.text()); });
  await p.goto(BASE + url, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  if (S[st]) await p.locator('.livenow').waitFor({ timeout: 5000 }).catch(() => {});
  else await p.waitForTimeout(400);
  p.ov = await p.evaluate(() => document.documentElement.scrollWidth - window.visualViewport.width);
  return p;
}
const icon = (p) => p.locator('main .acts button[title]').last();
async function tap(p) {
  await icon(p).click();
  await p.waitForTimeout(300);
  return p.evaluate(() => ({ shared: window.__shared, views: (window.vaq || []).filter((x) => x[0] === 'pageview').map((x) => x[1].path) }));
}
const close = (p) => p.context().close();

try {
  for (const [lang, path, label] of [['en', '/train/ice-1541/', "Share today's status"], ['de', '/de/zug/ice-1541/', 'Aktuellen Stand teilen']]) {
    const pagePath = path.replace(/\/$/, '');
    for (const st of Object.keys(S)) {
      const p = await open(path, st);
      eq(await icon(p).getAttribute('aria-label'), label, `${lang} ${st}: icon label`);
      const r = await tap(p);
      eq(r.shared.length, 1, `${lang} ${st}: one share`);
      eq(r.shared[0]?.text, S[st][lang], `${lang} ${st}: message`);
      eq(r.shared[0]?.url, `https://zugmonitor.de${path}`, `${lang} ${st}: link is the plain page URL`);
      eq(r.shared[0]?.files, 0, `${lang} ${st}: no picture with a live message`);
      ok(!/on time|pünktlich/i.test(r.shared[0]?.text ?? ''), `${lang} ${st}: never "on time"`);
      ok(r.views.includes(`/out/share-live${pagePath}`), `${lang} ${st}: pageview /out/share-live${pagePath} (${r.views.join(',')})`);
      ok(p.ov <= 0.5 && p.errs.length === 0, `${lang} ${st}: no overflow, clean console ${p.errs.join('|')}`);
      await close(p);
    }
    // Nothing live: the train's record and its picture, no live pageview.
    for (const st of ['next', 'unknown']) {
      const p = await open(path, st);
      ok(!/today's status|Aktuellen Stand/.test(await icon(p).getAttribute('aria-label')), `${lang} ${st}: record label`);
      const r = await tap(p);
      ok(r.shared.length === 1 && /ICE 1541/.test(r.shared[0].text) && !/today|heute/.test(r.shared[0].text), `${lang} ${st}: record text ${r.shared[0]?.text}`);
      eq(r.shared[0]?.files, 1, `${lang} ${st}: picture attached`);
      ok(!r.views.some((v) => v.startsWith('/out/share-live')), `${lang} ${st}: no live pageview`);
      await close(p);
    }
  }
  // Closing the share sheet is not a share.
  { const p = await open('/train/ice-1541/', 'late25', { share: 'abort' }); const r = await tap(p);
    ok(r.shared.length === 1 && !r.views.some((v) => v.startsWith('/out/share-live')), 'abort: no pageview'); await close(p); }
  // A train page built from the search index (SearchTrainPage).
  { const p = await open('/train/ice-224/', 'late25'); const r = await tap(p);
    ok(/^ICE 224 today: 25 min late, expected in /.test(r.shared[0]?.text ?? ''), 'search train page: live message ' + r.shared[0]?.text);
    ok(r.views.includes('/out/share-live/train/ice-224'), 'search train page: pageview'); await close(p); }
  // Desktop without Web Share: message + link copied, toast says so.
  { const p = await open('/train/ice-1541/', 'late25', { w: 1280, h: 900, share: 'none' }); const r = await tap(p);
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    eq(clip, `${S.late25.en}\nhttps://zugmonitor.de/train/ice-1541/`, 'desktop: clipboard holds message and link');
    ok(/Message copied\./.test(await p.locator('main .acts [role=status]').last().innerText()), 'desktop: toast');
    ok(r.views.includes('/out/share-live/train/ice-1541'), 'desktop: pageview');
    ok(p.ov <= 0.5 && p.errs.length === 0, 'desktop: no overflow, clean console ' + p.errs.join('|')); await close(p); }
  // Narrow German phone: the toast and the title row stay inside the page.
  { const p = await open('/de/zug/ice-1541/', 'cancelled', { w: 320, h: 640, share: 'none' }); await tap(p);
    ok(/Nachricht kopiert\./.test(await p.locator('main .acts [role=status]').last().innerText()), 'de 320: toast');
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.visualViewport.width);
    ok(ov <= 0.5 && p.errs.length === 0, 'de 320: no overflow after the toast, clean console ' + p.errs.join('|')); await close(p); }
} finally {
  await b.close();
}
console.log(`live-share: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
