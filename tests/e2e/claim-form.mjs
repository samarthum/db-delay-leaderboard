// End-to-end checks for the claim form page (/compensation/claim-form/, /de/entschaedigung/fahrgastrechte-formular/):
// prefill from a train page link, the last-7-days actual arrival, the estimate, the downloaded PDF's fields, the
// missing-trip message, layouts at 320/390/1280, and the links to the page.
//   node tests/tools/serve.mjs &   then   node tests/e2e/claim-form.mjs
import fs from 'node:fs';
import { chromium } from 'playwright';
import { PDFDocument, PDFCheckBox, PDFRadioGroup, PDFTextField } from 'pdf-lib';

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
  // Any ICE with a measured arrival delay of 60+ min at its own last stop.
  let pick = null;
  for (const sh of idx.shards) {
    const w = await (await fetch(`${BASE}/last7/${sh}.json`)).json();
    for (const [k, v] of Object.entries(w)) {
      const i = v.c.findIndex((c) => Array.isArray(c) && typeof c[1] === 'number' && c[1] >= 60 && c[1] < 120 && !(c.length > 2 && c[3] != null));
      if (/^ICE \d+$/.test(k) && i >= 0 && v.o && v.d) { pick = { train: k, day: idx.days[i], late: v.c[i][1], o: v.o, d: v.d }; break; }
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

// 5. Links to the page: Compensation page, a train page's compensation fold, language switch, sitemap, llms.
{
  const p = await makePage(390);
  await p.goto(`${BASE}/compensation/`, { waitUntil: 'domcontentloaded' });
  ok((await p.locator(`main a[href="${EN}"]`).count()) === 1, 'Compensation page links the form');
  await p.goto(`${BASE}/de/entschaedigung/`, { waitUntil: 'domcontentloaded' });
  ok((await p.locator(`main a[href="${DE}"]`).count()) === 1, 'German Compensation page links the form');
  await p.goto(`${BASE}/train/ice-1541/`, { waitUntil: 'domcontentloaded' });
  ok((await p.locator(`[data-testid="train-rights"] a[href^="${EN}?train=ICE"]`).count()) === 1, 'train page fold links the form with the train');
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
