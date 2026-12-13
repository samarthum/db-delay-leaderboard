// Fixed German time and DB-shaped fixtures. Run against tests/tools/serve.mjs.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import fs from 'node:fs';

const base = process.env.BASE || 'http://127.0.0.1:4599';
const browser = await chromium.launch(process.env.CHROMIUM ? {executablePath: process.env.CHROMIUM} : {});
const clock = new Date('2026-12-12T10:12:00Z');
const a = { pt:'2612121123', ct:'2612121129', late:6, canc:false, plat:'3', platChanged:false };
const b = { pt:'2612121131', ct:'2612121132', late:1, canc:false, plat:'9', platChanged:true };
const plan = { a, b, spare:3, asOf:'2612121112' };
const trip = '/de/zug/ice-787/?on=Hamburg+Dammtor&off=Hannover+Hbf';
const pair = '?t=ICE+787&at=Hannover+Hbf&n=ICE+545';
const file = JSON.parse(fs.readFileSync(new URL('../../data/connection-pairs.json', import.meta.url)));
const row = file['ICE 787'].s['Hannover Hbf'].b.find(r => r[0] === 'ICE 545');
const tidy = s => s.replace(/\s+/g,' ').trim();
const checkWidth = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

try {
  for (const width of [320,390,1280]) {
    const p = await browser.newPage({ viewport:{ width, height:width === 320 ? 640 : 844 },
      timezoneId:'America/New_York', isMobile:width < 700, hasTouch:width < 700 });
    p.setDefaultTimeout(7500);
    await p.clock.setFixedTime(clock);
    await p.addInitScript(() => Object.defineProperty(navigator,'share',{value:async d => {window.shared = d;}}));
    const errors = [], downloads = [], requests = [];
    let run = plan;
    p.on('pageerror', e => errors.push(e.message));
    p.on('request', r => { if (/pairs.*json/.test(r.url())) downloads.push(r.url()); });
    await p.route('**/api/live/**', r => {
      const params = new URL(r.request().url()).searchParams;
      if (!params.has('at')) return r.fulfill({ json:{ ok:false, error:'disabled' } });
      requests.push(params);
      if (run === 'offline') return r.abort('failed');
      return r.fulfill({ json:{ok:true,run:params.has('b') ? run : { ...plan, b:null, spare:null }} });
    });
    const text = async selector => tidy(await p.innerText(selector));
    await p.goto(base + trip, {waitUntil:'networkidle'});
    assert.equal(downloads.length,0);
    const button = p.locator('.trip .train-change');
    assert.match(await button.innerText(), /Hannover Hbf/);
    await button.click();
    await p.waitForSelector('.bt.ct .rowbtn');
    assert.equal(new URL(p.url()).searchParams.get('at'), 'Hannover Hbf');
    await checkWidth(p);
    await p.locator('.bt.ct .rowbtn',{hasText:'ICE 545'}).click();
    await p.waitForSelector('.cx-today');
    assert.match(await text('.cx-today-l'),/^3 Min/);
    assert.equal(new URL(p.url()).search, pair);
    assert.match(await text('.cx-time:last-of-type'), /Gleis 9.*11:32/);
    assert.match(await text('.cx-history .lead'), new RegExp(row[7] + ' von ' + row[2]));
    assert.equal(requests.filter(q => q.get('b') === 'ICE 545').length,1);
    assert.ok(downloads.some(url => url.endsWith('/pairs-87.json')));
    assert.ok(!downloads.some(url => url.endsWith('connection-pairs.json')));
    await p.locator('[aria-labelledby="ct-pace"] button').last().click();
    assert.match(await text('.cx-today-l'),/^Nur 3 Min/);
    assert.match(await text('.cx-history .lead'), new RegExp(row[9] + ' von ' + row[2]));
    await p.click('.cx-pair button[title]:not(.savebtn)');
    const shared = await p.evaluate(() => window.shared);
    assert.equal(new URL(shared.url).search,pair);
    assert.doesNotMatch(shared.text,/11:32|Gleis/);
    await checkWidth(p);
    requests.length = 0;
    if (width === 390) {
      // One successful transfer in 22 comparable days, independent of monthly data refreshes.
      const sample = structuredClone(file['ICE 787']);
      const bins = sample.s['Hannover Hbf'].b.find(r => r[0] === 'ICE 545')[12];
      bins.splice(3, 3, 22, 1, 1);
      await p.route('**/search/pairs-87.json', r => r.fulfill({ json: { 'ICE 787': sample } }), { times: 1 });
    }
    await p.goto(base + '/change/' + pair, { waitUntil:'networkidle' });
    assert.equal(requests.length,1,'one request on a direct link');
    assert.match(await text('.cx-today'),/11:29.*11:32/);
    if (width === 390) assert.match(await text('.cx-today-like'), /worked on 1 of 22 days\./);
    const bounds = await p.locator('.cx-time').last().boundingBox();
    assert.ok(bounds.y + bounds.height < p.viewportSize().height - (width < 700 ? 64 : 0));
    await checkWidth(p);
    if (width === 390) {
      const refresh = async (value, label) => {
        run = value;
        await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await p.getByText(label).first().waitFor();
        await checkWidth(p);
      };
      await refresh({ ...plan, a:{...a, ct:'2612121132',late:9}, spare:0 }, /arrives as/);
      await refresh({ ...plan, a:{...a, ct:'2612121133',late:10}, spare:-1 }, /leaves before/);
      await refresh({ ...plan, b:null, spare:null }, /no current departure/);
      assert.equal(await p.locator('.cx-time').count(),1);
      await refresh({ ...plan, a:null, spare:null }, /no current arrival/);
      await refresh({ ...plan, b:{...b,canc:true}, spare:null }, /545 is cancelled/);
      assert.equal(await p.locator('.cx-today-like').count(),0);
      await refresh('offline', /Live times unavailable/);
      assert.equal(await p.locator('.cx-today').count(),0);
      await refresh(plan, /3 min to change/);
      await p.click('.cx-pair > button');
      await p.waitForSelector('.bt.ct');
      await p.click('#ct-q1 button');
      await p.fill('#ct-train', '1541');
      await p.locator('button',{hasText:'ICE 1541'}).first().waitFor();
      assert.ok(downloads.some(url => url.endsWith('connection-pairs.json')));
      await p.clock.setFixedTime(new Date('2026-12-12T02:12:00Z'));
      requests.length = 0;
      await p.goto(base + '/change/' + pair, { waitUntil:'networkidle' });
      assert.equal(requests.length,0);
      assert.equal(await p.locator('.cx-today').count(),0);
      assert.match(await text('.cx-history'), /History, not live/);
      const target = base + '/change/' + pair;
      await p.route('**/search/*pairs*.json', r => r.abort('failed'));
      await p.goto(target, {waitUntil:'networkidle'});
      await p.waitForSelector('main [role=alert]');
      assert.equal(p.url(),target,'failed data download preserves the pair');
      await p.unroute('**/search/*pairs*.json');
      await p.click('main [role=alert] button');
      await p.waitForSelector('.cx-history');
      assert.equal(p.url(),target);
      await p.goto(base + '/change/?t=ICE+787&at=MissingStation&n=ICE+545', {waitUntil:'networkidle'});
      assert.equal(new URL(p.url()).search, '?t=ICE+787');
      assert.equal(await p.locator('.cx-answer').count(),0);
    }
    assert.deepEqual(errors,[]);
    await p.close();
    console.log('Connection checks passed at',width);
  }
} finally { await browser.close(); }
