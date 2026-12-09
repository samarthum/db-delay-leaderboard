// In-process checks of the incoming-train line (api/live.js `inboundNow`, data/inbound.json) against mock DB Timetables
// and Transitous servers on a fixed clock (Wed 9 Dec 2026, Berlin = UTC + 1). Uses the committed pairs
// ICE 1095 <- ICE 1094 at Frankfurt Hbf and ICE 127 <- ICE 128 at Amsterdam Centraal. No keys, no network.
//   node tests/unit/live-inbound.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

const INBOUND = read('data/inbound.json'), STATIONS = read('data/live-stations.json'), FOREIGN = read('data/foreign-stops.json');
const FRA = STATIONS['Frankfurt Hbf'].eva, EMM = STATIONS['Emmerich'].eva;
const f1095 = INBOUND['ICE 1095']?.find((e) => e[0] === 'Frankfurt Hbf');
const f127 = INBOUND['ICE 127']?.find((e) => e[0] === 'Amsterdam Centraal');
ok(f1095 && f1095[1] === 'ICE 1094', `ICE 1095 comes in as ICE 1094 at Frankfurt (got ${JSON.stringify(f1095)})`);
ok(f127 && f127[1] === 'ICE 128', `ICE 127 comes in as ICE 128 at Amsterdam (got ${JSON.stringify(f127)})`);
const AMS_OFF = FOREIGN.trains['ICE 128'].s.find((x) => x[0] === 'Amsterdam Centraal')[1];
const AID = FOREIGN.trains['ICE 128'].aid;

const pad = (n) => String(n).padStart(2, '0');
const stamp = (min) => `261209${pad(Math.floor(min / 60))}${pad(min % 60)}`; // Berlin wall minutes of 9 Dec
const utc = (min) => `2026-12-09T${pad(Math.floor((min - 60) / 60))}:${pad((min - 60) % 60)}:00Z`;
const hm = (s) => s.split(':').map(Number).reduce((h, m) => h * 60 + m);

// ICE 1095 leaves Frankfurt at 14:11; ICE 1094 is due there `gap` min before.
const DEP = hm('14:11');
let inArr = DEP - f1095[2], inLate = 20, depAr = false;
// ICE 127 leaves Amsterdam at 14:38; ICE 128 is due there 69 min before.
const AMS_DEP = hm('14:38'), AMS_IN = AMS_DEP - f127[2];
let amsLate = 24;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/tr/')) {
    res.setHeader('content-type', 'application/json');
    if (u.pathname === '/tr/v6/stoptimes') {
      const id = u.searchParams.get('stopId');
      if (id === 'de-DELFI_000008400058')
        return res.end(JSON.stringify({ stopTimes: [{ tripId: 't127a', tripShortName: 'ICE 127', realTime: false, place: { scheduledDeparture: utc(AMS_DEP) } }] }));
      if (id === AID)
        return res.end(JSON.stringify({ stopTimes: [
          { tripId: 't128', tripShortName: 'ICE 128', realTime: true, place: { scheduledDeparture: utc(AMS_IN - AMS_OFF) } },
          { tripId: 't127', tripShortName: 'ICE 127', realTime: false, place: { scheduledDeparture: utc(FOREIGN.trains['ICE 127'].t) } },
        ] }));
      return res.end('{"stopTimes":[]}');
    }
    if (u.pathname === '/tr/v6/trip') {
      const id = u.searchParams.get('tripId');
      if (id === 't128')
        return res.end(JSON.stringify({ legs: [{ realTime: true, from: { name: 'Frankfurt (Main) Hbf', scheduledDeparture: utc(hm('09:34')) }, intermediateStops: [],
          to: { name: 'Amsterdam Centraal', scheduledArrival: utc(AMS_IN), arrival: utc(AMS_IN + amsLate) } }] }));
      if (id === 't127')
        return res.end(JSON.stringify({ legs: [{ realTime: true, from: { name: 'Amsterdam Centraal', scheduledDeparture: utc(AMS_DEP), departure: utc(AMS_DEP) }, intermediateStops: [],
          to: { name: 'Frankfurt (Main) Hbf', scheduledArrival: utc(hm('18:27')) } }] }));
    }
    return res.end('{}');
  }
  res.setHeader('content-type', 'application/xml');
  const p = u.pathname;
  if (p === `/db/plan/${FRA}/261209/14`)
    return res.end(`<timetable><s id="1095-2612091411-1"><tl c="ICE" n="1095"/>${depAr ? `<ar pt="${stamp(DEP - 5)}"/>` : ''}<dp pt="${stamp(DEP)}" ppth="Darmstadt Hbf|Mannheim Hbf|Stuttgart Hbf|München Hbf"/></s></timetable>`);
  if (p === `/db/plan/${FRA}/261209/${pad(Math.floor(inArr / 60))}`)
    return res.end(`<timetable><s id="1094-2612090947-9"><tl c="ICE" n="1094"/><ar pt="${stamp(inArr)}"/></s></timetable>`);
  if (p === `/db/fchg/${FRA}`)
    return res.end(`<timetable><s id="1094-2612090947-9"><ar ct="${stamp(inArr + inLate)}"/></s></timetable>`);
  if (p === `/db/plan/${EMM}/261209/15`)
    return res.end(`<timetable><s id="127-2612091438-4"><tl c="ICE" n="127"/><ar pt="${stamp(hm('15:51'))}"/><dp pt="${stamp(hm('15:53'))}" ppth="Oberhausen Hbf|Düsseldorf Hbf|Köln Hbf|Frankfurt(Main)Hbf"/></s></timetable>`);
  res.end('<timetable/>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
Object.assign(process.env, { LIVE_ENABLED: '1', DB_CLIENT_ID: 'x', DB_API_KEY: 'x', LIVE_UPSTREAM: `http://127.0.0.1:${port}/db`, TRANSITOUS_UPSTREAM: `http://127.0.0.1:${port}/tr` });
let NOW = Date.parse(utc(hm('13:30')));
Date.now = () => NOW;
const handler = createRequire(import.meta.url)(path.join(ROOT, 'api/live.js'));
const call = (q) => new Promise((resolve) => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { resolve(JSON.parse(b)); } };
  handler({ method: 'GET', url: `/api/live/?${q}` }, res);
});
const later = (min) => { NOW += min * 60000; }; // past the plan (20 min) and changes (45 s) caches

// 1. German first stop: ICE 1094's live arrival at Frankfurt, with the usual turnaround.
let r = await call('train=ICE%201095');
let ib = r.run?.inbound;
ok(ib && ib.train === 'ICE 1094' && ib.at === 'Frankfurt Hbf', `inbound ICE 1094 at Frankfurt (got ${JSON.stringify(ib)})`);
ok(ib && ib.pa === stamp(inArr) && ib.late === inLate && ib.live && !ib.canc, `planned ${stamp(inArr)}, ${inLate} late (got ${JSON.stringify(ib)})`);
ok(ib && ib.turn === f1095[3] && typeof ib.from === 'string' && ib.from.length > 0, `turn ${f1095[3]} and an origin name (got ${JSON.stringify(ib)})`);

// 2. Today's arrival is not where the history puts it (new timetable): no line.
inArr -= 30;
later(21);
r = await call('train=ICE%201095&x=2');
ok(r.run?.found && r.run.inbound === null, `30 min off the usual time -> no inbound (got ${JSON.stringify(r.run?.inbound)})`);
inArr += 30;

// 3. The train already runs when it reaches Frankfurt today (an arrival there): it does not start there, no line.
depAr = true;
later(21);
r = await call('train=ICE%201095&x=3');
ok(r.run?.found && r.run.inbound === null, `not the first stop today -> no inbound (got ${JSON.stringify(r.run?.inbound)})`);
depAr = false;

// 4. After the train has left: no line.
NOW = Date.parse(utc(DEP + 3));
r = await call('train=ICE%201095&x=4');
ok(r.run?.found && !r.run.inbound, `after departure -> no inbound (got ${JSON.stringify(r.run?.inbound)})`);

// 5. Train from abroad: ICE 128's arrival at Amsterdam from Transitous, on the ICE 127 page before it leaves Amsterdam.
NOW = Date.parse(utc(hm('13:00')));
r = await call('train=ICE%20127');
ib = r.run?.inbound;
ok(r.run?.abroad?.from === 'Amsterdam Centraal', `ICE 127 starts abroad (got ${JSON.stringify(r.run?.abroad)})`);
ok(ib && ib.train === 'ICE 128' && ib.at === 'Amsterdam Centraal' && ib.pa === stamp(AMS_IN) && ib.late === amsLate && ib.live, `inbound ICE 128 at Amsterdam, ${amsLate} late (got ${JSON.stringify(ib)})`);

// 6. The same from "Your trip" (Amsterdam -> Düsseldorf).
later(2);
r = await call('train=ICE%20127&on=Amsterdam%20Centraal&off=D%C3%BCsseldorf%20Hbf');
ib = r.run?.inbound;
ok(r.ok && ib && ib.train === 'ICE 128' && ib.late === amsLate, `trip view has the inbound (got ${JSON.stringify(r)})`);

// 7. Boarding mid-route (Düsseldorf -> Frankfurt): no line.
r = await call('train=ICE%20127&on=D%C3%BCsseldorf%20Hbf&off=K%C3%B6ln%20Hbf');
ok(r.ok && (!r.run || !r.run.inbound), `mid-route boarding -> no inbound (got ${JSON.stringify(r)})`);

server.close();
console.log(`live-inbound: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
