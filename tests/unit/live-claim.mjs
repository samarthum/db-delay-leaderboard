// In-process checks of api/live.js ?claim= (the claim form's actual-arrival lookup) against a mock Transitous, on a
// fixed clock (Sun 6 Dec 2026, 19:15 Berlin = 18:15 UTC). No keys, no network.
//   node tests/unit/live-claim.mjs
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

const NOW = Date.parse('2026-12-06T18:15:00Z');
const utc = (hhmm) => `2026-12-06T${hhmm}:00Z`; // UTC = Berlin - 1 h in December
let realTime = true, seen = [];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  seen.push(u.pathname + u.search);
  res.setHeader('content-type', 'application/json');
  if (u.pathname === '/t/v1/geocode') {
    const text = u.searchParams.get('text');
    if (text === 'Hamburg Hbf') return res.end(JSON.stringify([{ name: 'Hamburg Hbf', id: 'T_HH' }]));
    return res.end(JSON.stringify([{ name: 'Somewhere Else', id: 'T_X' }]));
  }
  if (u.pathname === '/t/v6/stoptimes') {
    ok(u.searchParams.get('stopId') === 'T_HH', 'board read at the boarding station');
    return res.end(JSON.stringify({ stopTimes: [
      { tripId: 'trip-ice-1090', tripShortName: 'ICE 1090', displayName: 'ICE 1090', realTime: true, place: { scheduledDeparture: utc('09:45') } },
      { tripId: 'trip-ice-109', tripShortName: 'ICE 109', displayName: 'ICE 109', realTime: true, place: { scheduledDeparture: utc('09:45') } },
    ] }));
  }
  if (u.pathname === '/t/v6/trip') {
    ok(u.searchParams.get('tripId') === 'trip-ice-109', 'the matching trip is read, not ICE 1090');
    return res.end(JSON.stringify({ legs: [{ realTime,
      from: { name: 'Hamburg-Altona', scheduledDeparture: utc('09:26'), departure: utc('09:26') },
      intermediateStops: [
        { name: 'Hamburg Hbf', scheduledArrival: utc('09:38'), arrival: utc('09:38'), scheduledDeparture: utc('09:45'), departure: utc('09:45') },
        { name: 'Köln Hbf', scheduledArrival: utc('13:48'), arrival: utc('15:02'), scheduledDeparture: utc('13:54'), departure: utc('15:09') },
        { name: 'Frankfurt (Main) Flughafen Fernbahnhof', scheduledArrival: utc('14:49'), arrival: utc('16:01'), scheduledDeparture: utc('14:51'), departure: utc('16:04') },
        { name: 'Mannheim, Hauptbahnhof', scheduledArrival: utc('15:26'), arrival: utc('15:34'), cancelled: true },
      ],
      to: { name: 'Zürich HB', scheduledArrival: utc('22:59'), arrival: utc('23:30') } }] }));
  }
  res.statusCode = 404;
  res.end('{}');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
Object.assign(process.env, { LIVE_ENABLED: '1', DB_CLIENT_ID: 'x', DB_API_KEY: 'x', LIVE_UPSTREAM: `http://127.0.0.1:${port}/db`, TRANSITOUS_UPSTREAM: `http://127.0.0.1:${port}/t` });
Date.now = () => NOW;
const handler = createRequire(import.meta.url)(path.join(ROOT, 'api/live.js'));
const call = (q) => new Promise((resolve) => {
  const res = { headers: {}, statusCode: 0, setHeader(k, v) { this.headers[k] = v; }, end(b) { resolve({ status: this.statusCode, cache: this.headers['Cache-Control'], body: JSON.parse(b) }); } };
  handler({ method: 'GET', url: `/api/live/?${new URLSearchParams(q).toString()}` }, res);
});
const base = { claim: 'ICE 109', from: 'Hamburg Hbf', to: 'Köln Hbf', date: '2026-12-06', dep: '10:45', arr: '14:48' };

let r = await call(base);
ok(r.status === 200 && r.body.ok && r.body.pa === '2612061448' && r.body.aa === '2612061602' && r.body.live && !r.body.canc, 'Köln: planned 14:48, arrived 16:02 ' + JSON.stringify(r.body));
ok(r.cache === 'public, s-maxage=300', 'a found arrival is cached for 5 min');

r = await call({ ...base, to: 'Frankfurt am Main Flughafen Fernbahnhof', arr: '15:49' });
ok(r.body.ok && r.body.aa === '2612061701', 'Frankfurt airport found by planned time though spelt differently ' + JSON.stringify(r.body));

r = await call({ ...base, to: 'Mannheim Hbf', arr: '16:26' });
ok(r.body.ok && r.body.canc && r.body.aa === null, 'a cancelled stop gives no arrival ' + JSON.stringify(r.body));

r = await call({ ...base, to: 'Köln Hbf', arr: '14:50' });
ok(!r.body.ok && r.body.error === 'stop', 'wrong planned time: no guess ' + JSON.stringify(r.body));

r = await call({ ...base, to: 'Zürich HB', arr: '23:59' });
ok(!r.body.ok && r.body.error === 'early', 'not arrived yet ' + JSON.stringify(r.body));

r = await call({ ...base, date: '2026-12-04' });
ok(!r.body.ok && r.body.error === 'range', 'two days back: Transitous has no realtime any more');

r = await call({ ...base, from: 'Nowhere Hbf' });
ok(!r.body.ok && r.body.error === 'station', 'unknown station: no lookup');

r = await call({ ...base, dep: '10:30' });
ok(!r.body.ok && r.body.error === 'trip', 'departure time off by 15 min: no match');

realTime = false;
seen = [];
r = await call({ ...base, dep: '10:45', arr: '14:48', to: 'Köln Hbf', from: 'Hamburg Hbf', date: '2026-12-06' });
ok(r.body.ok, 'cached trip answer reused');
ok(!seen.some((x) => x.startsWith('/t/v6/trip')), 'trip read from cache within 2 min');

for (const bad of [{ claim: 'RE 1' }, { from: '' }, { date: '06.12.2026' }, { dep: '25:00' }, { arr: '' }, { to: 'x'.repeat(81) }])
  ok((await call({ ...base, ...bad })).status === 400, `rejects ${JSON.stringify(bad).slice(0, 40)}`);

server.close();
console.log(`live-claim: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
