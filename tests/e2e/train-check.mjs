// Run against tests/tools/serve.mjs. Fixed wall times and local responses only.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { days } from '../fixtures/last7.mjs';

const base = process.env.BASE || 'http://127.0.0.1:4599';
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const trip = '?on=Hannover+Hbf&off=Dortmund+Hbf';
const whole = '/de/zug/ice-550/';
const pd = '2612122103';
const plan = { from: 'Magdeburg Hbf', to: 'Köln Hbf', ok: true, train: 'ICE 550',
  run: { found: true, state: 'running', pd, pa: '2612130213', asOf: '2612122130',
    late: 4, lateArr: 12, arrLive: true, supportsCalls: true } };
const board = { from: plan.from, pd, asOf: plan.run.asOf, calls: [
  { name: plan.from, departure: { plan: pd } },
  { name: 'Hannover Hbf', arrival: { plan: '2612122237', estimate: '2612122241' }, track: '6' },
  { name: 'Minden', cancelled: true },
  { name: plan.to, arrival: { plan: plan.run.pa } },
] };
const end = (pt, late) => ({ pt, late, live: late !== null, src: 'db', canc: false });
const noOverflow = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width < 600, hasTouch: width < 600 });
    p.setDefaultTimeout(6000);
    const errors = [], downloads = [];
    let noData = false, offline = false, calls = 0, histories = 0;
    const dates = days(), asOf = dates.at(-1);
    await p.route('**/last7/index.json', r => r.fulfill({ json: {
      days: dates, asOf, gaps: {}, shards: ['55'], calls: ['55'],
    } }));
    await p.route('**/last7/55.json', r => r.fulfill({ json: {
      'ICE 550': { o: plan.from, d: plan.to, c: dates.map(() => [0, 98]) },
    } }));
    await p.route('**/last7/calls-55.json', r => {
      histories++;
      const on = ['Hannover Hbf', 4, 20], off = ['Dortmund Hbf', 30, 15];
      const row = [
        [on, off], [on, [off[0], 10, 6]], [on, [off[0], 4, -2]],
        [[on[0], 'x', 7], off], [off, on], [on, on, off], [on, [plan.to, null, 98]],
      ];
      return r.fulfill({ json: { asOf, trains: { 'ICE 550': noData ? Array(7).fill('?') : row } } });
    });
    p.on('pageerror', e => errors.push(e.message));
    p.on('request', r => { if (r.url().includes('/search/stops.json')) downloads.push(r.url()); });
    await p.addInitScript(() => Object.defineProperty(navigator, 'share', { value: async data => { window.payload = data; } }));
    await p.route('**/api/live/**', r => {
      if (offline) return r.abort('failed');
      const q = new URL(r.request().url()).searchParams;
      if (q.has('calls')) {
        calls++;
        return r.fulfill({ json: { ok: true, board: width === 320 ? { ...board, pd: '2612112103' } : board } });
      }
      if (!q.has('on')) return r.fulfill({ json: plan });
      return r.fulfill({ json: { ok: true, train: plan.train, run: {
        pd: '2612122240', asOf: '2612122130', on: end('2612122240', noData ? null : 4),
        off: end('2612130032', noData ? null : 12) } } });
    });
    await p.goto(base + whole, { waitUntil: 'networkidle' });
    assert.equal(calls, 0);
    assert.equal(histories, 0);
    await p.click('.run-stops summary');
    if (width === 320) {
      await p.getByText('Keine Zeitangaben', { exact: false }).waitFor();
      assert.equal(await p.locator('.run-stops li').count(), 0);
    } else {
      await p.waitForSelector('.run-stops li[data-next]');
      assert.match(await p.innerText('.run-stops li[data-next]'), /Hannover Hbf/);
      assert.equal(await p.innerText('.run-stops li s'), '22:37');
      assert.match(await p.innerText('.run-stops li[data-next]'), /22:41/);
      assert.equal(await p.locator('.run-stops strong').count(), 1);
    }
    await noOverflow(p);
    await p.click('.run-stops summary');
    await p.click('.own-toggle');
    const station = name => p.locator('.own-row', { hasText: name });
    assert.ok(await station('Köln Hbf').isDisabled());
    await station('Hannover Hbf').click();
    assert.ok(await station('Magdeburg Hbf').isDisabled());
    const arrival = await station('Dortmund Hbf').innerText();
    assert.match(arrival, /00:32/);
    assert.doesNotMatch(arrival, /00:35/);
    assert.match(arrival, /Folgetag/);
    await station('Dortmund Hbf').click();
    await p.waitForSelector('.trip[data-state=live]');
    assert.equal(p.url(), base + whole + trip);
    assert.equal(await p.innerText('.trip [data-end=off] .journey-clock b'), '00:44');
    const week = p.locator('.wk[data-trip]');
    await week.waitFor();
    assert.match(await week.innerText(), /im Schnitt 7\s*Min/);
    assert.match(await week.innerText(), /2 von 3 Tagen .*1 von 3/);
    await week.locator('summary').click();
    assert.deepEqual(await week.locator('.wk-label').allInnerTexts(), ['Abfahrt in Hannover Hbf', 'Ankunft in Dortmund Hbf']);
    assert.equal(await week.locator('.wk-canc').count(), 1);
    assert.equal(await week.locator('.wk-gap').count(), 6);
    assert.equal(await week.locator('.wk-v').first().innerText(), '4');
    assert.equal(await p.locator('.wk').count(), 1);
    await noOverflow(p);
    await week.locator('summary').click();
    await noOverflow(p);
    await p.click('main .savebtn');
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('gp-saved-v1')).de[0]);
    assert.equal(saved.href, whole + trip);
    const share = p.locator('main .acts button[title]').last();
    await share.click();
    const payload = await p.evaluate(() => window.payload);
    assert.equal(new URL(payload.url).search, trip);
    assert.match(payload.text, /Dortmund/);
    assert.match(payload.text, /00:44/);
    await p.goBack();
    await p.waitForSelector('.run-stops');
    await p.locator('.wk:not([data-trip])').waitFor();
    assert.equal(await week.count(), 0);
    assert.equal(p.url(), base + whole);
    await p.goForward();
    await p.waitForSelector('.trip[data-state=live]');
    if (width === 390) {
      await p.goto(base + '/de/', { waitUntil: 'networkidle' });
      const link = p.locator('.yt a[href*="on=Hannover"]').first();
      assert.match(await link.innerText(), /00:44/);
      await link.click();
      await p.waitForSelector('.trip[data-state=live]');
      assert.equal(p.url(), base + whole + trip);
      const refresh = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      offline = true;
      await refresh();
      await p.waitForSelector('.trip[data-state=plan]');
      assert.equal(await p.locator('.trip .ln-status').count(), 0);
      await share.click();
      assert.doesNotMatch((await p.evaluate(() => window.payload)).text, /00:44/);
      offline = false;
      await refresh();
      await p.waitForSelector('.trip[data-state=live]');
    }
    noData = true;
    await p.getByRole('link', { name: 'English' }).first().click();
    await p.getByText('No live times available for these stops.').waitFor();
    await p.getByText('No records link both stops on the same trip in these 7 days.').waitFor();
    assert.equal(await p.locator('.wk-table').count(), 0);
    assert.equal(new URL(p.url()).search, trip);
    assert.equal(await p.locator('.trip .ln-dot, .trip .ln-status').count(), 0);
    await share.click();
    const fallback = await p.evaluate(() => window.payload);
    assert.equal(new URL(fallback.url).search, trip);
    assert.doesNotMatch(fallback.text, /delay|00:44/);
    assert.deepEqual(downloads, []);
    assert.deepEqual(errors, []);
    await p.close();
    console.log('train check passed at', width);
  }
} finally {
  await browser.close();
}
