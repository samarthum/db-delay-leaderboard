// End-to-end checks for the claim form page (/compensation/claim-form/, /de/entschaedigung/fahrgastrechte-formular/):
// prefill from a train page link, the last-7-days actual arrival, the same-day live arrival (MOCKED ?claim= answer),
// "remember my details", the estimate, the downloaded PDF's fields, the missing-trip message, layouts at 320/390/1280,
// and the links to the page (train fold, trip block, last-7-days strip, guides).
//   node tests/tools/serve.mjs &   then   node tests/e2e/claim-form.mjs
import fs from 'node:fs';
import { chromium } from 'playwright';
import { PDFDocument, PDFCheckBox, PDFRadioGroup, PDFTextField } from 'pdf-lib';
import { days, mockLast7 } from '../fixtures/last7.mjs';
import { mockLive } from '../fixtures/live.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4599';
const LAUNCH = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const SHOTS = process.env.SHOTS || '';
const b = await chromium.launch({ ...LAUNCH, args: ['--font-render-hinting=none'] });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const EN = '/compensation/claim-form/', DE = '/de/entschaedigung/fahrgastrechte-formular/';

async function makePage(w, h = 900) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, acceptDownloads: true, timezoneId: 'Europe/Berlin' });
  const p = await ctx.newPage();
  // The same-day arrival lookup (api/live.js ?claim=): "no data" unless a test sets p.claimAnswer.
  p.claimAsked = [];
  await ctx.route('**/api/live/**', (r) => {
    const u = new URL(r.request().url());
    if (!u.searchParams.has('claim')) return r.continue();
    p.claimAsked.push(u.searchParams);
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(p.claimAnswer ?? { ok: false, error: 'range' }) });
  });
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') p.errors.push(m.text()); });
  return p;
}
async function readPdf(path) {
  const doc = await PDFDocument.load(fs.readFileSync(path)), out = {};
  for (const f of doc.getForm().getFields()) {
    const n = f.getName();
    if (f instanceof PDFTextField) out[n] = f.getText() ?? '';
    else if (f instanceof PDFCheckBox) out[n] = f.isChecked();
    else if (f instanceof PDFRadioGroup) out[n] = f.getSelected() ? f.getOptions().indexOf(f.getSelected()) : -1;
  }
  return out;
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

// 1. Prefill as from a train page's "What now?" link (today, live forecast), then download.
{
  const p = await makePage(390);
  const q = new URLSearchParams({ train: 'ICE 1541', on: 'Köln Hbf', off: 'Berlin Hbf', date: '2026-12-06', act: '20:05', asof: '19:40' });
  await p.goto(`${BASE}${EN}?${q}`, { waitUntil: 'networkidle' });
  ok((await p.locator('h1').innerText()) === "Fill in DB's claim form", 'EN h1');
  const sel = p.locator('select');
  await p.waitForFunction(() => document.querySelectorAll('select').length === 2 && document.querySelector('select').value !== '');
  ok((await sel.nth(0).inputValue()) === 'Köln Hbf', 'from prefilled');
  ok((await sel.nth(1).inputValue()) === 'Berlin Hauptbahnhof', 'to prefilled (Berlin Hbf matches the stop index name)');
  const times = p.locator('input[type="time"]');
  ok((await times.nth(0).inputValue()) === '23:27', 'planned departure from the stop index');
  ok((await times.nth(1).inputValue()) === '05:48', 'planned arrival from the stop index');
  ok((await times.nth(2).inputValue()) === '20:05', 'actual arrival from the link');
  ok(await p.getByText("DB's forecast as of 19:40").isVisible(), 'live source hint');
  // 05:48 planned (next day), 20:05 the same next day: 857 min late.
  ok(await p.getByText('857 min late').isVisible(), 'delay line');
  await times.nth(2).fill('07:30');
  ok(await p.getByText('102 min late').isVisible(), 'delay follows the edited time');
  await p.getByLabel('Fare paid').fill('80');
  ok(await p.getByText('€20.00').isVisible(), 'estimate 25% of 80');
  await p.getByLabel('Return ticket sold at one price').check();
  ok(await p.getByText('€10.00').isVisible(), 'estimate on half the fare');
  await p.getByLabel('IBAN').fill('DE89 3704 0044 0532 0130 01');
  ok(await p.getByText("This IBAN doesn't add up").isVisible(), 'IBAN typo flagged');
  await p.getByLabel('IBAN').fill('DE89 3704 0044 0532 0130 00');
  ok(!(await p.getByText("This IBAN doesn't add up").isVisible()), 'valid IBAN not flagged');
  await p.getByLabel('Order number').fill('ABC123');
  await p.getByLabel('First name').fill('Erika');
  await p.getByLabel('Last name').fill('Mustermann');
  await p.getByLabel('Street').fill('Heidestraße');
  await p.getByLabel('No.').fill('17');
  await p.getByLabel('Postcode').fill('51147');
  await p.getByLabel('Town').fill('Köln');
  ok(!(await overflow(p)), 'no horizontal overflow at 390');
  const scriptsBefore = await p.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.initiatorType === 'script').length);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download the filled form (PDF)' }).click()]);
  ok(dl.suggestedFilename() === 'DB-claim-form-2026-12-06.pdf', 'file name');
  const scriptsAfter = await p.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.initiatorType === 'script').length);
  ok(scriptsAfter > scriptsBefore, 'PDF library loads only on click');
  const file = await dl.path();
  const f = await readPdf(file);
  ok(f.journey === 0, 'pdf: arrived late');
  ok([f.planned_day, f.planned_month, f.planned_year].join('.') === '06.12.26', 'pdf: date');
  ok(f.planned_departure_station === 'Köln Hbf' && f.planned_departure_hours === '23' && f.planned_departure_minutes === '27', 'pdf: departure');
  ok(f.planned_destination_station === 'Berlin Hauptbahnhof' && f.planned_destination_hours === '05', 'pdf: destination');
  ok([f.arrived_day, f.arrived_month, f.arrived_hours, f.arrived_minutes].join() === '07,12,07,30', 'pdf: actual arrival on the next day');
  ok(f.ticket_digital && f.ticket_digital_number === 'ABC123', 'pdf: digital ticket');
  ok(f.compensation === 1 && f.compensation_iban === 'DE89370400440532013000' && f.compensation_accountholder === 'Mustermann, Erika', 'pdf: bank transfer');
  ok(f.personal_street === 'Heidestraße' && f.personal_postcode === '51147' && f.personal_city === 'Köln', 'pdf: address');
  ok(f.personal_englishreply === true, 'pdf: English reply ticked on the English page');
  ok(p.errors.length === 0, `no console errors: ${p.errors.join(' | ')}`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/en-390-filled.png`, fullPage: true });
  await p.context().close();
}

// 2. A past day from the last-7-days file: the actual arrival at the train's last stop.
{
  const p = await makePage(390);
  const idx = await (await fetch(`${BASE}/last7/index.json`)).json();
  // The weekly file can end at a German stop even when the exported
  // timetable includes a further destination abroad. Only a true last stop
  // qualifies for automatic arrival time in the claim form.
  const {stations,trains} = await (await fetch(`${BASE}/search/stops.json`)).json();
  const endpoints = new Map(trains.filter(([type])=>type==="ICE")
    .sort((a,b)=>a[2].length-b[2].length)
    .map(([,number,stops])=>["ICE "+number,[stations[stops[0][0]],stations[stops.at(-1)[0]]]]));
  let pick = null, intermediate = null;
  for (const sh of idx.shards) {
    const w = await (await fetch(`${BASE}/last7/${sh}.json`)).json();
    for (const [k, v] of Object.entries(w)) {
      const i = v.c.findIndex((c) => Array.isArray(c) && typeof c[1] === 'number' && c[1] >= 60 && c[1] < 120 && !(c.length > 2 && c[3] != null));
      if (i<0 || !v.o || !v.d || !endpoints.has(k)) continue;
      const [origin,dest] = endpoints.get(k);
      if (v.o !== origin) continue;
      if (v.d !== dest) {
        if (trains.some(([type,n,s])=>type+" "+n===k && s.slice(1,-1).some(([st])=>stations[st]===v.d)))
          intermediate ??= {train:k,on:v.o,off:v.d,date:idx.days[i]};
        continue;
      }
      pick = { train: k, day: idx.days[i], late: v.c[i][1], o: v.o, d: v.d };
      break;
    }
    if (pick) break;
  }
  ok(pick, 'a last-7-days train to test with');
  if (pick) {
    await p.goto(`${BASE}${EN}?${new URLSearchParams({ train: pick.train, on: pick.o, off: pick.d, date: pick.day })}`, { waitUntil: 'networkidle' });
    await p.waitForFunction(() => document.querySelectorAll('input[type="time"]')[2]?.value);
    const shown = await p.locator('[role="status"] p').first().innerText().catch(() => '');
    ok(shown === `${pick.late} min late`, `last-7-days delay ${pick.train} ${pick.day}: "${shown}" vs ${pick.late}`);
    ok(await p.getByText("DB's arrival time for that day").isVisible(), 'last-7-days source hint');
  }
  if (intermediate) {
    await p.goto(`${BASE}${EN}?${new URLSearchParams(intermediate)}`, {waitUntil:'networkidle'});
    const times=p.locator('input[type="time"]');
    ok(!!await times.nth(1).inputValue() && !await times.nth(2).inputValue(),
      'weekly data stopping at an intermediate station does not prefill actual arrival');
  }
  await p.context().close();
}

// 3. Empty form: the download asks for the trip first. Unknown train: free-text stations.
{
  const p = await makePage(320);
  await p.goto(`${BASE}${EN}`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Download the filled form (PDF)' }).click();
  ok(await p.getByRole('alert').filter({ hasText: 'Fill in the date, both stations and the times first.' }).isVisible(), 'missing trip message');
  // A destination off this train (the rider changed trains): free text.
  await p.getByLabel('Train', { exact: true }).fill('ICE 1541');
  await p.waitForFunction(() => document.querySelectorAll('select').length === 2);
  await p.locator('select').nth(1).selectOption({ label: 'Another station (I changed trains)' });
  ok((await p.locator('select').count()) === 1, 'another station: destination becomes free text');
  await p.getByLabel('To', { exact: true }).fill('Leipzig Hbf');
  ok((await p.getByLabel('To', { exact: true }).inputValue()) === 'Leipzig Hbf', 'free-text destination typed');
  await p.getByLabel('Train', { exact: true }).fill('ICE 99999');
  await p.waitForTimeout(400);
  ok(await p.getByText("We don't know this train.").isVisible(), 'unknown train message');
  ok((await p.locator('select').count()) === 0, 'free-text stations for an unknown train');
  await p.getByLabel('Train', { exact: true }).fill('FLX 1807');
  ok(await p.getByRole('link', { name: 'FlixTrain ticket? Claim with Flix, not DB.' }).isVisible(), 'FlixTrain note');
  ok(!(await overflow(p)), 'no horizontal overflow at 320');
  ok(p.errors.length === 0, `no console errors at 320: ${p.errors.join(' | ')}`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/en-320-empty.png`, fullPage: true });
  await p.context().close();
}

// 4. German page: German form, no English-reply box, layout at 320 and 1280.
for (const w of [320, 1280]) {
  const p = await makePage(w);
  await p.goto(`${BASE}${DE}?${new URLSearchParams({ train: 'ICE 1541', on: 'Düsseldorf Hbf', off: 'Hannover Hbf', date: '2026-12-01' })}`, { waitUntil: 'networkidle' });
  ok((await p.locator('h1').innerText()) === 'Fahrgastrechte-Formular ausfüllen', `DE h1 ${w}`);
  await p.waitForFunction(() => document.querySelector('select')?.value === 'Düsseldorf Hbf');
  ok((await p.getByText('Antwort der DB auf Englisch').count()) === 0, 'no English-reply box in German');
  ok(!(await overflow(p)), `no horizontal overflow DE ${w}`);
  if (w === 320) {
    await p.locator('input[type="time"]').nth(2).fill('17:10');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Ausgefülltes Formular speichern (PDF)' }).click()]);
    ok(dl.suggestedFilename() === 'Fahrgastrechte-Formular-2026-12-01.pdf', 'DE file name');
    const f = await readPdf(await dl.path());
    ok(f.planned_departure_station === 'Düsseldorf Hbf' && f.planned_destination_station === 'Hannover Hbf' && f.personal_englishreply === false, 'DE pdf fields');
  }
  ok(p.errors.length === 0, `no console errors DE ${w}: ${p.errors.join(' | ')}`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/de-${w}.png`, fullPage: true });
  await p.context().close();
}

const berlinDay = (offset = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + offset * 86400000));
const yymmdd = (iso) => iso.slice(2).replaceAll('-', '');

// 6. A trip that ran today: the actual arrival from live data replaces the forecast the link carried; a typed time stays.
{
  const p = await makePage(390);
  const today = berlinDay(), next = berlinDay(1);
  p.claimAnswer = { ok: true, pa: `${yymmdd(next)}0548`, aa: `${yymmdd(next)}0702`, live: true, canc: false };
  await p.goto(`${BASE}${EN}?${new URLSearchParams({ train: 'ICE 1541', on: 'Köln Hbf', off: 'Berlin Hbf', date: today, act: '06:30', asof: '05:00' })}`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.querySelectorAll('input[type="time"]')[2]?.value === '07:02');
  ok(await p.getByText("Arrival time at Berlin Hauptbahnhof from Transitous live data").isVisible(), 'same-day source hint');
  ok(await p.getByText('74 min late').isVisible(), 'same-day delay line');
  const q = p.claimAsked[0];
  ok(q && [...q.keys()].sort().join() === 'arr,claim,date,dep,from,to', 'lookup sends only the trip ' + (q && [...q.keys()].join()));
  ok(q && q.get('claim') === 'ICE 1541' && q.get('from') === 'Köln Hbf' && q.get('dep') === '23:27' && q.get('arr') === '05:48' && q.get('date') === today, 'lookup asks for this trip');
  await p.locator('input[type="time"]').nth(2).fill('07:40');
  await p.waitForTimeout(500);
  ok((await p.locator('input[type="time"]').nth(2).inputValue()) === '07:40', 'a typed time is not overwritten');
  ok((await p.getByText('from Transitous live data').count()) === 0, 'source hint gone after editing');
  // An older day: no lookup.
  p.claimAsked.length = 0;
  await p.goto(`${BASE}${EN}?${new URLSearchParams({ train: 'ICE 1541', on: 'Köln Hbf', off: 'Berlin Hbf', date: berlinDay(-3) })}`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.querySelector('select')?.value === 'Köln Hbf');
  await p.waitForTimeout(300);
  ok(p.claimAsked.length === 0, 'no live lookup for a trip three days back');
  ok(p.errors.length === 0, `no console errors (same day): ${p.errors.join(' | ')}`);
  await p.context().close();
}

// 7. "Remember my details": kept in this browser only, restored on the next visit, deleted when unticked.
{
  const p = await makePage(390);
  await p.goto(`${BASE}${EN}`, { waitUntil: 'networkidle' });
  await p.getByLabel('First name').fill('Erika');
  await p.getByLabel('IBAN').fill('DE89 3704 0044 0532 0130 00');
  await p.getByLabel('Train', { exact: true }).fill('ICE 1541');
  await p.getByRole('radio', { name: 'BahnCard 100' }).check();
  await p.getByLabel('BahnCard number').fill('7081 4110');
  const keep = p.getByRole('checkbox', { name: /Remember my details in this browser/ });
  ok(!(await keep.isChecked()), 'remember is off by default');
  ok((await p.evaluate(() => localStorage.getItem('zm-claim-details'))) === null, 'nothing stored before opting in');
  await keep.check();
  const stored = JSON.parse(await p.evaluate(() => localStorage.getItem('zm-claim-details')));
  ok(stored && stored.first === 'Erika' && stored.iban.startsWith('DE89') && stored.ticketNo === '7081 4110' && !('date' in stored) && !('from' in stored) && !('act' in stored), 'stores details, not the trip ' + JSON.stringify(stored));
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.querySelector('input[autocomplete="given-name"]')?.value === 'Erika');
  ok(await keep.isChecked(), 'remember still ticked on the next visit');
  ok((await p.getByLabel('BahnCard number').inputValue()) === '7081 4110', 'BahnCard number restored');
  ok((await p.getByLabel('Train', { exact: true }).inputValue()) === '', 'trip not restored');
  await keep.uncheck();
  ok((await p.evaluate(() => localStorage.getItem('zm-claim-details'))) === null, 'unticking deletes them');
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(300);
  ok((await p.getByLabel('First name').inputValue()) === '' && !(await keep.isChecked()), 'gone after reload');
  ok(p.errors.length === 0, `no console errors (remember): ${p.errors.join(' | ')}`);
  await p.context().close();
}

// 8. From the last-7-days strip: only the destination and the date.
{
  const p = await makePage(390);
  await p.goto(`${BASE}${EN}?${new URLSearchParams({ train: 'ICE 1541', off: 'Berlin Hbf', date: '2026-12-01' })}`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.querySelectorAll('select')[1]?.value === 'Berlin Hauptbahnhof');
  ok((await p.locator('select').nth(0).inputValue()) === '', 'from left to the rider');
  ok((await p.locator('input[type="time"]').nth(1).inputValue()) === '05:48', 'planned arrival filled');
  await p.context().close();
}

// 9. Train page: the trip block (live, 75 min late at the rider's stop) and the last-7-days strip link the form.
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: 'Europe/Berlin' });
  await mockLive(ctx, 'late', { trip: 'veryLate' });
  await mockLast7(ctx, 'big');
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`${BASE}/train/ice-1541/?${new URLSearchParams({ on: 'Köln Hbf', off: 'Berlin Hbf' })}`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.tr-claim a', { timeout: 8000 }).catch(() => null);
  const href = await p.locator('.tr-claim a').getAttribute('href').catch(() => null);
  const u = href ? new URL(href, BASE) : null;
  ok(u && u.pathname === EN && u.searchParams.get('train') === 'ICE 1541' && u.searchParams.get('on') === 'Köln Hbf' && /Berlin/.test(u.searchParams.get('off')) && /^\d{2}:\d{2}$/.test(u.searchParams.get('act')) && u.searchParams.get('asof'), 'trip block links the form with the trip ' + href);
  ok(await p.locator('.wk-claim').count() === 0, 'selected Berlin Hbf trip does not inherit Berlin Südkreuz claims');
  await p.goto(`${BASE}/train/ice-1541/`, {waitUntil:'networkidle'});
  const wk = p.locator('.wk-claim a');
  ok((await wk.count()) === 2, 'last-7-days strip: one link per day 60+ late at the last stop, none for a day that ended elsewhere: ' + (await wk.count()));
  const w1 = new URL(await wk.first().getAttribute('href'), BASE);
  ok(w1.searchParams.get('date') === days()[1] && w1.searchParams.get('off') === 'Berlin Südkreuz' && !w1.searchParams.has('on'), 'week link carries the day and the last stop ' + w1.search);
  ok(!(await overflow(p)) && errs.length === 0, 'train page: no overflow, no errors ' + errs.join('|'));
  await ctx.close();
}
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: 'Europe/Berlin' });
  await mockLive(ctx, 'late', { trip: 'late' });
  await mockLast7(ctx, 'full');
  const p = await ctx.newPage();
  await p.goto(`${BASE}/train/ice-1541/?${new URLSearchParams({ on: 'Köln Hbf', off: 'Berlin Hbf' })}`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.trip', { timeout: 8000 }).catch(() => null);
  await p.waitForTimeout(400);
  ok((await p.locator('.tr-claim').count()) === 0 && (await p.locator('.wk-claim').count()) === 0, 'no claim links for a 12-min delay and a week without 60+ days');
  await ctx.close();
}

// 5. Links to the page: Compensation page, a train page's compensation fold, language switch, sitemap, llms.
{
  const p = await makePage(390);
  await p.goto(`${BASE}/compensation/`, { waitUntil: 'domcontentloaded' });
  ok((await p.locator(`main a[href="${EN}"]`).count()) === 1, 'Compensation page links the form');
  await p.goto(`${BASE}/de/entschaedigung/`, { waitUntil: 'domcontentloaded' });
  ok((await p.locator(`main a[href="${DE}"]`).count()) === 1, 'German Compensation page links the form');
  await p.goto(`${BASE}/train/ice-1541/`, { waitUntil: 'domcontentloaded' });
  ok((await p.locator(`[data-testid="train-rights"] a[href^="${EN}?train=ICE"]`).count()) === 1, 'train page fold links the form with the train');
  for (const g of ['/compensation/train-cancelled/', '/de/entschaedigung/hotel-taxi-letzter-zug/']) {
    await p.goto(`${BASE}${g}`, { waitUntil: 'domcontentloaded' });
    ok((await p.locator(`main a[href="${g.startsWith('/de/') ? DE : EN}"]`).count()) === 1, `guide ${g} links the form`);
  }
  await p.goto(`${BASE}${EN}`, { waitUntil: 'domcontentloaded' });
  ok((await p.locator(`a[hreflang="de"][href="${DE}"], link[hreflang="de"][href$="${DE}"]`).count()) >= 1, 'hreflang to the German page');
  const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
  ok(sm.includes(`zugmonitor.de${EN}`) && sm.includes(`zugmonitor.de${DE}`), 'both pages in the sitemap');
  const llms = await (await fetch(`${BASE}/llms.txt`)).text();
  ok(llms.includes(EN), 'llms.txt lists the page');
  await p.context().close();
}

await b.close();
console.log(`claim-form: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
