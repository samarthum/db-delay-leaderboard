// Fixed time and mock DB events. Timetables and transfer pairs come from the deployed site.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.BASE || 'http://127.0.0.1:4599';
const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
const pair = '/de/umsteigen/?t=ICE+787&at=Hannover+Hbf&n=ICE+545';
const station = '/de/bahnhof/hannover-hbf/';
const train = '/de/zug/ice-787/';
const a = { pt:'2612131123', ct:'2612131129', late:6, canc:false, plat:'3', platChanged:false };
const b = { pt:'2612131131', ct:'2612131132', late:1, canc:false, plat:'9', platChanged:true };
const plan = { a, b, spare:3, asOf:'2612131112' };
const tidy = text => text.replace(/\s+/g,' ').trim();
const check = async p => {
  await p.evaluate(() => document.fonts.ready);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= visualViewport.width + 0.5),p.url());
  assert.doesNotMatch(await p.innerText('main'), /NaN|undefined/);
};
const shot = async (p,name) => {
  if (process.env.SHOTS) await p.screenshot({path:process.env.SHOTS+'/'+name+'.png'});
};
try {
  for (const width of [320,390,1280]) {
    const p = await browser.newPage({ viewport:{width,height:width===320 ? 640 : 844},
      isMobile:width<600,hasTouch:width<600,timezoneId:'America/New_York' });
    p.setDefaultTimeout(9000);
    const errors = [], downloads = [], requests = [];
    let run = plan;
    p.on('pageerror', e => errors.push(e.message));
    p.on('request', r => { if (/pairs.*json/.test(r.url())) downloads.push(r.url()); });
    await p.clock.setFixedTime(new Date('2026-12-13T10:12:00Z'));
    await p.route('**/api/live/**', r => {
      const q = new URL(r.request().url()).searchParams;
      if (q.has('from')) return r.fulfill({ json:{ ok:true, asOf:'2612131112', trains:[
        {cat:'ICE',n:'987',pd:'2612131116',late:45,canc:false},
        {cat:'ICE',n:'123',pd:'2612131140',late:3,canc:false},
      ] } });
      if (q.has('at')) requests.push(q);
      return r.fulfill({ json:q.has('at') && run ? {ok:true,run} : {ok:false,error:'busy'} });
    });
    const go = path => p.goto(base+path,{waitUntil:'networkidle',timeout:25000});
    const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('gp-saved-v1')).de);
    await go(pair);
    const star = p.locator('.cx-pair .savebtn');
    await p.locator('[aria-labelledby="ct-pace"] button').last().click();
    await star.click();
    assert.equal(await star.getAttribute('aria-pressed'),'true');
    assert.match(await star.innerText(),/Startseite/);
    const stored = await saved();
    assert.equal(stored[0].href,pair);
    assert.deepEqual(Object.keys(stored[0]).sort(),['href','kind','sub','title']);
    await check(p);
    await shot(p,'save-'+width);
    requests.length = 0;
    await go('/de/');
    const home = p.locator('.yt a[href*="ICE+545"]');
    await home.locator('strong').waitFor();
    assert.match(tidy(await home.innerText()),/Hannover Hbf.*11:23.*11:31.*Nur 3 Min/);
    assert.equal(requests.length,1);
    assert.equal(requests[0].get('a'),'ICE 787');
    assert.equal(requests[0].get('b'),'ICE 545');
    assert.equal(requests[0].get('at'),'Hannover Hbf');
    await check(p);
    await shot(p,'home-'+width);
    const refresh = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    run = { ...plan, b:{...b,canc:true} };
    await refresh();
    await home.getByText(/fällt heute aus/).waitFor();
    run = null;
    await refresh();
    await home.getByText(/Keine Live-Daten/).waitFor();
    assert.doesNotMatch(await home.innerText(),/fällt heute aus|Prognose/);
    run = plan;
    await home.click();
    await p.waitForSelector('.cx-pair .savebtn[aria-pressed="true"]');
    assert.equal(p.url(),base+pair);
    assert.match(tidy(await p.innerText('.cx-today-l')),/^Nur 3 Min/);
    assert.equal(downloads.some(x=>x.endsWith('/connection-pairs.json')),false);
    if (width===390) {
      await go('/de/umsteigen/');
      await p.evaluate(() => window.dispatchEvent(new Event('gp:search')));
      const shortcut = p.locator('[role=dialog] a[href*="ICE+545"]');
      await shortcut.waitFor();
      assert.equal(await shortcut.locator('em').count(),0);
      await shortcut.click();
      await p.waitForSelector('.cx-pair .savebtn[aria-pressed="true"]');
      assert.equal(p.url(),base+pair);
    }
    await go('/de/');
    await p.locator('#yt-h button').click();
    await p.locator('.yt-edit button').click();
    assert.deepEqual(await saved(),[]);
    if (width===390) {
      await p.evaluate(()=>localStorage.setItem('gp-saved-v1', JSON.stringify({de:[{
        title:'Köln Hbf → Berlin Hbf', sub:'11:40', kind:'route', avg:10,
        href:'/de/strecke/koeln-hbf-berlin-hbf/?t=11:40',
      }]})));
      await go('/de/');
      const route = tidy(await p.innerText('.yt a'));
      assert.match(route,/ICE 123.*11:40.*3 Min/);
      assert.doesNotMatch(route,/ICE 987|45 Min/);
    }
    if (width===320) {
      const full = Array.from({length:8},(_,i)=>({...stored[0],href:pair+i}));
      await p.evaluate(de=>localStorage.setItem('gp-saved-v1',JSON.stringify({de})),full);
      await go(pair);
      await star.click();
      await star.getByRole('alert').waitFor();
      assert.equal(await star.getAttribute('aria-pressed'),'false');
      assert.deepEqual(await saved(),full);
      await check(p);
      await p.evaluate(()=>{localStorage.clear(); Storage.prototype.setItem=()=>{throw new Error('blocked')};});
      await star.click();
      await star.getByText(/diesem Browser/).waitFor();
      assert.equal(await star.getAttribute('aria-pressed'),'false');
    }
    await go(train);
    const times = p.locator('.usual-stops');
    await times.locator('summary').click();
    const row = times.getByRole('row').filter({hasText:'Hannover Hbf'});
    assert.match(await row.innerText(),/11:23.*11:27/);
    await check(p);
    await times.scrollIntoViewIfNeeded();
    await shot(p,'times-'+width);
    await row.locator('a').click();
    await p.waitForURL(base+station);
    await p.locator('.station-numbers summary').click();
    await p.locator('.station-numbers li a').first().waitFor();
    const back = p.locator('section[aria-labelledby=station-trains] a[href="'+train+'"]');
    assert.equal(await back.count(),1);
    const input = p.locator('.station-filter');
    await input.fill('ICE787');
    await p.locator('section[aria-labelledby=station-trains] table a[href="'+train+'"]').waitFor();
    await check(p);
    await input.fill('999999999');
    await p.locator('section[aria-labelledby=station-trains] [role=status]').waitFor();
    await input.fill('787');
    await back.waitFor();
    await input.evaluate(el=>el.scrollIntoView({block:'center'}));
    await shot(p,'filter-'+width);
    await input.fill('');
    await p.locator('.station-numbers summary').waitFor();
    await check(p);
    assert.deepEqual(errors,[]);
    await p.close();
    console.log('Return trips, home management and station links passed at',width);
  }
  const p = await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:700}});
  await p.goto(base+'/train/ice-550/');
  await p.locator('.usual-stops summary').click();
  assert.match(tidy(await p.locator('.usual-stops tr').filter({hasText:'Dortmund Hbf'}).innerText()),/00:32 Next day.*00:35 Next day/);
  await p.goto(base+'/train/ec-40/');
  assert.equal(await p.locator('.usual-stops table').count(),0);
  assert.ok(await p.locator('.usual-stops li').count()>1);
  console.log('Static HTML includes overnight times and separate runs stay separate');
} finally { await browser.close(); }
