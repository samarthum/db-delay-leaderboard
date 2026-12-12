// In-process checks of api/live.js ?train= for a train number that runs different routes on different days (ICE 624:
// München -> Düsseldorf, or -> Köln, plus a Frankfurt -> Düsseldorf variant), against a mock DB Timetables server and a
// fixed clock (Fri 6 Nov 2026, 12:30 Berlin = 11:30 UTC). No keys, no network.
//   node tests/unit/live-train-variants.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

const STATIONS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/live-stations.json'), 'utf8'));
const TRAINS = createRequire(import.meta.url)(path.join(ROOT, 'data/live-trains.json'));
const MUC = STATIONS['München Hbf'].eva, DUS = STATIONS['Düsseldorf Hbf'].eva, KOE = STATIONS['Köln Hbf'].eva;
const FRA = STATIONS['Frankfurt Hbf'].eva, OBER = STATIONS['Oberhausen Hbf'].eva;

// The rolling window dropped the Köln variant. Pin both routes in this process only.
const e624 = TRAINS['ICE 624'];
ok(Boolean(e624?.[8]?.length), 'ICE 624 has a live lookup with variants');
TRAINS['ICE 624'] = [MUC, 'München Hbf', '13:45', DUS, 'Düsseldorf Hbf', '18:36', 127, 291,
  [[MUC, 'München Hbf', '13:45', KOE, 'Köln Hbf', '18:06', 127, 261]]];
const variants = [TRAINS['ICE 624'].slice(0, 8), ...TRAINS['ICE 624'][8]];
const toDus = variants.find((v) => v[0] === MUC && v[3] === DUS);
const toKoe = variants.find((v) => v[0] === MUC && v[3] === KOE);
ok(Boolean(toDus && toKoe), 'ICE 624 keeps both München variants (Düsseldorf and Köln)');
const hm = (t) => t.split(':').map(Number).reduce((h, m) => h * 60 + m);
const stampAt = (min) => `261106${String(Math.floor(min / 60) % 24).padStart(2, '0')}${String(min % 60).padStart(2, '0')}`;

let pathOfToday = 'Augsburg Hbf|Stuttgart Hbf|Mannheim Hbf|Köln Hbf|Düsseldorf Hbf'; // which stations the trip passes
let chgLate = 8;
let emptyPlan = false;
let transitousLive = true;
let boardDep = '2026-11-06T12:45:00Z';
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/tr/')) {
    res.setHeader('content-type', 'application/json');
    if (u.pathname === '/tr/v1/geocode')
      return res.end(JSON.stringify([{ id: 'muc', name: u.searchParams.get('text') }]));
    if (u.pathname === '/tr/v6/stoptimes') {
      return res.end(JSON.stringify({
        stopTimes: [
          { tripShortName: 'ICE 624', tripId: '20261106_13:45_de-DELFI_xyz', place: { scheduledDeparture: boardDep } },
          {
            tripShortName: 'ICE 220',
            realTime: transitousLive,
            tripId: '20261130_07:34_ice220',
            place: { scheduledDeparture: '2026-11-30T08:33:00Z', departure: transitousLive ? '2026-11-30T09:16:00Z' : '2026-11-30T08:33:00Z' },
          },
        ],
      }));
    }
    if (u.pathname === '/tr/v6/trip' && u.searchParams.get('tripId') === '20261106_13:45_de-DELFI_xyz')
      return res.end(JSON.stringify({ legs: [{
        tripShortName: 'ICE 624', realTime: true,
        from: { stopId: 'muc', name: 'München Hbf', scheduledDeparture: boardDep },
        intermediateStops: [{ name: 'Köln Hbf', scheduledArrival: '2026-11-06T16:30:00Z',
          arrival: '2026-11-06T16:35:00Z', arrivalTimestampReason: 'PREDICTED',
          scheduledDeparture: '2026-11-06T16:32:00Z', departure: '2026-11-06T16:37:00Z', departureTimestampReason: 'PROPAGATED' }],
        to: { name: 'Düsseldorf Hbf', scheduledArrival: '2026-11-06T17:36:00Z',
          arrival: '2026-11-06T17:41:00Z', arrivalTimestampReason: 'PROPAGATED' },
      }] }));
    if (u.pathname === '/tr/v6/trip') {
      return res.end(JSON.stringify({
        legs: [
          {
            realTime: transitousLive,
            cancelled: false,
            from: { name: 'Frankfurt (Main) Hbf', scheduledDeparture: '2026-11-30T06:34:00Z', departure: '2026-11-30T06:34:00Z' },
            intermediateStops: [],
            to: {
              name: 'Amsterdam Centraal',
              scheduledArrival: '2026-11-30T10:29:00Z',
              arrival: transitousLive ? '2026-11-30T11:18:00Z' : '2026-11-30T10:29:00Z',
            },
          },
        ],
      }));
    }
    return res.end('{}');
  }
  res.setHeader('content-type', 'application/xml');
  if (emptyPlan) return res.end('<timetable/>');
  if (u.pathname === `/db/plan/${FRA}/261130/07`)
    return res.end('<timetable><s id="220-2611300734-1"><tl c="ICE" n="220"/><dp pt="2611300734" pp="19" ppth="Köln Hbf|Düsseldorf Hbf|Oberhausen Hbf"/></s></timetable>');
  if (u.pathname === `/db/fchg/${FRA}`) return res.end('<timetable><s id="220-2611300734-1"><dp ct="2611300735"/></s></timetable>');
  if (u.pathname === `/db/plan/${OBER}/261130/09`)
    return res.end('<timetable><s id="220-2611300734-8"><tl c="ICE" n="220"/><ar pt="2611300932"/></s></timetable>');
  if (u.pathname === `/db/fchg/${OBER}`) return res.end('<timetable><s id="220-2611300734-8"><ar ct="2611300948"/></s></timetable>');
  const depMin = hm(toDus[2]);
  const arrDus = depMin + toDus[7];
  const arrKoe = depMin + toKoe[7];
  if (u.pathname === `/db/plan/${MUC}/261106/13`)
    return res.end(`<timetable><s id="624-2611061345-1"><tl c="ICE" n="624"/><dp pt="${stampAt(depMin)}" pp="21" ppth="${pathOfToday}"/></s></timetable>`);
  if (u.pathname === `/db/fchg/${MUC}`) return res.end(`<timetable><s id="624-2611061345-1"><dp ct="${stampAt(depMin + 3)}"/></s></timetable>`);
  if (u.pathname === `/db/plan/${DUS}/261106/${String(Math.floor(arrDus / 60)).padStart(2, '0')}`)
    return res.end(`<timetable><s id="624-2611061345-9"><tl c="ICE" n="624"/><ar pt="${stampAt(arrDus)}"/></s></timetable>`);
  if (u.pathname === `/db/plan/${KOE}/261106/${String(Math.floor(arrKoe / 60)).padStart(2, '0')}`)
    return res.end(`<timetable><s id="624-2611061345-7"><tl c="ICE" n="624"/><ar pt="${stampAt(arrKoe)}"/></s></timetable>`);
  if (u.pathname === `/db/fchg/${DUS}`) return res.end(`<timetable><s id="624-2611061345-9"><ar ct="${stampAt(arrDus + chgLate)}"/></s></timetable>`);
  if (u.pathname === `/db/fchg/${KOE}`) return res.end(`<timetable><s id="624-2611061345-7"><ar ct="${stampAt(arrKoe + 2)}"/></s></timetable>`);
  res.end('<timetable/>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
Object.assign(process.env, { LIVE_ENABLED: '1', DB_CLIENT_ID: 'x', DB_API_KEY: 'x', LIVE_UPSTREAM: `http://127.0.0.1:${port}/db`, TRANSITOUS_UPSTREAM: `http://127.0.0.1:${port}/tr` });
let NOW = Date.parse('2026-11-06T11:30:00Z');
Date.now = () => NOW;
const handler = createRequire(import.meta.url)(path.join(ROOT, 'api/live.js'));
const call = (q) => new Promise((resolve) => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { resolve(JSON.parse(b)); } };
  handler({ method: 'GET', url: `/api/live/?${q}` }, res);
});

// 1. The trip passes Düsseldorf: the answer ends there, with its own delay.
let r = await call('train=ICE%20624');
ok(r.ok && r.run && r.run.found, 'found today (Düsseldorf day)');
ok(r.to === 'Düsseldorf Hbf', `ends in Düsseldorf (got ${r.to})`);
ok(r.from === 'München Hbf', `starts in München (got ${r.from})`);
ok(r.run.late === 3 && r.run.lateArr === chgLate, `delays 3 and ${chgLate} (got ${r.run.late}, ${r.run.lateArr})`);
ok(r.run.state === 'soon', `state soon (got ${r.run.state})`);

ok(r.run.supportsCalls, 'offers a timetable for domestic runs');
const board = (await call('train=ICE%20624&calls=1')).board;
ok(board?.calls.length === 3 && board.pd === r.run.pd, 'matches the train and date at the origin');
ok(board?.calls[1].arrival.estimate === '2611061735', 'direct prediction shown in Berlin time');
ok(board?.calls[0].departure.estimate === '2611061348' && board?.calls[2].arrival.estimate === '2611061844', 'DB times agree with the summary');
ok(board?.calls[1].departure.estimate === null, 'propagated delay never shown as a local prediction');
NOW += 60000;
boardDep = '2026-11-06T12:55:00Z';
ok((await call('train=ICE%20624&calls=1')).board === null, 'reject a different departure of the same number');

// 2. A day the trip stops at Köln: the same number ends there instead.
pathOfToday = 'Augsburg Hbf|Stuttgart Hbf|Mannheim Hbf|Köln Hbf';
NOW += 25 * 60000; // past the 20 min plan cache
r = await call('train=ICE%20624&x=2');
ok(r.ok && r.run && r.run.found && r.to === 'Köln Hbf', `ends in Köln (got ${r.to})`);
ok(r.run.lateArr === 2, `Köln arrival delay 2 (got ${r.run.lateArr})`);

// 3. Before the window opens (3 h before 13:45): next run, from the stations of the nearest variant.
NOW = Date.parse('2026-11-06T08:00:00Z'); // 09:00 Berlin
r = await call('train=ICE%20624&x=3');
ok(r.ok && r.run === null && r.next && r.next.pd === '2611061345' && r.next.liveFrom === '2611061045', `next 13:45, live from 10:45 (got ${JSON.stringify(r.next)})`);
ok(r.from === 'München Hbf', `next run named from München (got ${r.from})`);

// 4. An irregular number with no lookup stays a quiet 200.
r = await call('train=ICE%2099999');
ok(r.ok === false && r.error === 'unknown', 'unknown number is a quiet unknown');

// 5. A train whose trip is in none of its candidate origins' timetables reports found:false, not a crash.
NOW = Date.parse('2026-11-06T12:30:00Z'); // 13:30 Berlin, München run about to leave
emptyPlan = true;
r = await call('train=ICE%20624&x=5');
ok(r.ok && (r.run === null || r.run.found === false), `no trip in DB: found false or none (got ${JSON.stringify(r.run)})`);
ok(r.ok && r.run && r.run.found === false && r.run.pd === '2611061345', 'found:false carries the planned departure');

// 6. nextStart() prefers the primary timetable variant over earlier historical diversion variants (ICE 220 07:34 vs 06:39).
emptyPlan = false;
NOW = Date.parse('2026-11-30T13:21:00Z'); // Mon 14:21 Berlin (past 11:29 + 90m)
r = await call('train=ICE%20220');
ok(r.ok && r.run === null && r.next && r.next.pd === '2612010734' && r.next.liveFrom === '2612010434', `ICE 220 next is 07:34 not 06:39 (got ${JSON.stringify(r.next)})`);
r = await call('train=ICE%20222');
ok(r.ok && r.run === null && r.next && r.next.pd === '2612010534' && r.next.liveFrom === '2612010234', `ICE 222 next is 05:34 not 04:38 (got ${JSON.stringify(r.next)})`);

// 7. Cross-border train running abroad: stays live through Amsterdam arrival and reports Amsterdam Centraal, not Oberhausen.
NOW = Date.parse('2026-11-30T10:45:00Z'); // Mon 11:45 Berlin (after Oberhausen 09:32+90m, still running to Amsterdam 11:29+49m!)
transitousLive = true;
r = await call('train=ICE%20220&x=live-ams');
ok(r.ok && r.run && r.run.found, `ICE 220 stays live past border (got ${JSON.stringify(r)})`);
ok(r.to === 'Amsterdam Centraal', `ICE 220 live destination is Amsterdam Centraal (got ${r.to})`);
ok(r.run.pa === '2611301129' && r.run.lateArr === 49 && r.run.abroadDest === true && r.run.arrLive === true, `ICE 220 live arrival 11:29 +49 at Amsterdam (got ${JSON.stringify(r.run)})`);

// 8. When Transitous has only scheduled times (realTime: false), arrLive is false and lateArr is null (never falsely 0).
NOW += 60 * 1000; // past 45 s Transitous cache
transitousLive = false;
r = await call('train=ICE%20220&x=sched-ams');
ok(r.ok && r.run && r.to === 'Amsterdam Centraal' && r.run.arrLive === false && r.run.lateArr === null, `scheduled-only abroad sets arrLive:false (got ${JSON.stringify(r.run)})`);

server.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
