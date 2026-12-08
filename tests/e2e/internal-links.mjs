// Internal links added for search (Dec 2026), checked in the built HTML (no browser):
// every regional line linked from Rankings, FlixTrain hub from Rankings, hotel/taxi guide on night trains only,
// season-ticket guide on commuter pages, route titles with town names.
//   node tests/tools/serve.mjs &   then   node tests/e2e/internal-links.mjs
const BASE = process.env.BASE || 'http://127.0.0.1:4599';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const get = async (p) => (await fetch(BASE + p)).text();
const rights = (html) => (html.split('data-testid="train-rights"')[1] ?? '').slice(0, 6000);

for (const [lang, rank, linePrefix, flix] of [['de', '/de/ranking/', '/de/linie/', '/de/flixtrain/'], ['en', '/ranking/', '/line/', '/flixtrain/']]) {
  const html = await get(rank);
  const lines = new Set([...html.matchAll(new RegExp(`href="(${linePrefix}[^"]+)"`, 'g'))].map((m) => m[1]));
  ok(lines.size >= 40, `${lang} Rankings links every regional line: ${lines.size}`);
  ok(html.includes(`href="${flix}"`), `${lang} Rankings links the FlixTrain hub`);
}
// EC 1210 arrives at night, EC 114 by day (planned arrival at the last stop).
ok(rights(await get('/de/zug/ec-1210/')).includes('/de/entschaedigung/hotel-taxi-letzter-zug/'), 'night train links the hotel/taxi guide');
ok(!rights(await get('/de/zug/ec-114/')).includes('hotel-taxi-letzter-zug'), 'day train does not');
ok((await get('/de/pendlerpauschale/bruehl-koeln/')).includes('/de/entschaedigung/bahncard-100-zeitkarte/'), 'commuter page links the season-ticket guide');
const title = (h) => (/<title>(.*?)<\/title>/.exec(h) ?? [])[1] ?? '';
ok(/^Zug Hannover → Berlin: Verspätung/.test(title(await get('/de/strecke/hannover-hbf-berlin-hbf/'))), 'DE route title names towns');
ok(/^Hannover → Berlin train delays/.test(title(await get('/route/hannover-hbf-berlin-hbf/'))), 'EN route title names towns');
console.log(`internal-links: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
