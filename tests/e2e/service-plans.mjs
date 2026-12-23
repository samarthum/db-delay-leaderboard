import { chromium } from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const base = process.env.BASE || 'http://127.0.0.1:4599';
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const runs = JSON.parse(fs.readFileSync(new URL('../../data/service-plans.json', import.meta.url))).trains;
const ta = JSON.parse(fs.readFileSync(new URL('../../public/search/ta.json', import.meta.url))).trains;
const extra = ta.find(t => t[2] === 0 && !t[4] && t[0] === 'ICE' && runs['ICE '+t[1]]);
const planned = '2612222355', pd = '2612221127', asOf = '2612221341';
const leg = '?on=Berlin+Hauptbahnhof&off=Bonn+Hbf';
try {
  for (const [width, de] of [[320,true],[390,true],[1280,false]]) {
    const p = await browser.newPage({viewport:{width,height:844},isMobile:width < 600,hasTouch:width < 600});
    const errors = [];
    let forecast = true, cancelled = false;
    p.setDefaultTimeout(9500);
    p.on('pageerror', e => errors.push(e.message));
    await p.route('**/api/live/**', r => {
      const q = new URL(r.request().url()).searchParams;
      const run = q.has('off') ? { pd, pa: planned, asOf,
        on: {pt:'2612221141',late:4,live:true,src:'db'},
        off:{pt:planned,late:forecast ? 15 : 0,live:true,src:'db',forecast,canc:cancelled},
      } : { pd, pa:planned, asOf, state:'running',found:true,late:4,arrLive:true,
        arrCanc:cancelled,lateArr:forecast ? 15 : null };
      return r.fulfill({ json:q.get('train') === 'ICE 558'
        ? { ok:true, from:'Berlin Ostbahnhof',to:'Bonn Hbf',train:'ICE 558',run }
        : { ok:false,error:'unknown' } });
    });
    const check = async () => {
      assert.deepEqual(errors, []);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at '+width);
    };
    const url = base + (de ? '/de/zug/' : '/train/') + 'ice-558/';
    await p.goto(url);
    const panel = p.locator('details').filter({ has: p.locator('input[type="time"]') }).last();
    const open = async () => {
      await panel.locator('summary').first().click();
      await panel.locator('input').fill('00:20');
      await panel.locator('select').selectOption('1');
    };
    const output = async () => (await panel.locator('output').innerText()).replaceAll('\u00a0',' ');
    await open();
    assert.match(await output(), /00:10.*10 (min to spare|Min\. Puffer)/);
    await panel.locator('input').fill('00:10');
    assert.match(await output(), /kein Puffer|no time to spare/);
    await panel.locator('input').fill('00:08');
    assert.match(await output(), /2 (min past|Min\. später)/);
    assert.ok(decodeURIComponent(await panel.locator('a').getAttribute('href')).includes('Bonn'));
    await check();
    if (process.env.SHOTS) await p.screenshot({path:process.env.SHOTS+'/target-'+width+'.png'});
    forecast = false;
    await p.reload();
    await open();
    assert.match(await output(), /keine Prognose|No arrival estimate/);
    assert.equal(await panel.locator('a').count(), 0);
    forecast = true;
    if (width === 390 && runs['ICE 558']?.calls.some(([id]) => id === '8011160')) {
      await p.goto(url+leg);
      await open();
      assert.match(await output(), /10 Min\. Puffer/);
      assert.match(await panel.innerText(), /Bonn/);
      assert.match(await p.locator('main').innerText(), /Deine Fahrt.*Berlin Hbf/);
      assert.equal(await p.locator('.stop-history .ln-hist').count(), 2);
      if (runs['ICE 558'].calls[0][0] !== '8011160')
        assert.doesNotMatch(await p.locator('.stop-history').innerText(), /Zug startet hier/);
      cancelled = true;
      await p.reload();
      await open();
      assert.match(await output(), /fällt aus/);
      await check();
    }
    if (extra) {
      const [type, num, , , , from, to, slug] = extra;
      await p.goto(base + (de ? '/de/' : '/') + '?q=' + encodeURIComponent(type+' '+num));
      await p.waitForURL('**/'+slug+'/');
      await p.locator('h1').filter({ hasText:type+' '+num }).waitFor();
      const text = await p.locator('main').innerText();
      assert.ok(text.includes(from) && text.includes(to), 'missing schedule endpoints for '+slug);
      assert.ok(!text.includes('NaN'));
      await check();
      if (process.env.SHOTS) await p.screenshot({path:process.env.SHOTS+'/new-'+width+'.png'});
    }
    await p.close();
    console.log(width, 'arrival target, overnight margins, no forecast and timetable page OK');
  }
} finally { await browser.close(); }
