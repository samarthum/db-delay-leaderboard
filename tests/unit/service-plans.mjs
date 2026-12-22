import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

// Pin a plan in this process only. Neither changing snapshots nor real DB keys are required.
const require = createRequire(import.meta.url);
const doc = require('../../data/service-plans.json');
const from = '8010255', upper = '8011160', lower = '8098160', to = '8000044';
const name = 'ICE 99558', ride = '-77-2612221127';
Object.assign(doc, { asOf: '2026-12-21', stations: {
  [from]: 'Berlin Ostbahnhof', [upper]: 'Berlin Hbf', [to]: 'Bonn Hbf',
}, trains: { [name]: {
  date: '2026-12-21',
  calls: [[from, null, 687], [upper, null, 701], [to, 1058, null]],
  variants: [[from, 687, to, 1058, 1]],
} } });
Object.assign(process.env, { LIVE_ENABLED:'1', DB_CLIENT_ID:'test', DB_API_KEY:'test', LIVE_UPSTREAM:'https://mock.local' });
let clock = Date.parse('2026-12-22T10:20Z');
Date.now = () => clock;
const api = require('../../api/live.js');
const { dbEvent, departureStation, minutesOf } = api.connectionFeed;
const seen = [];
const xml = (id, body) => `<s id="${id}"><tl c="ICE" n="99558" t="p"/>${body}</s>`;
let route = 'Berlin Hbf|Bonn Hbf', arrivalRide = ride, hidden = false, fail = false;
globalThis.fetch = async path => {
  const [, type, id, , hour] = new URL(path).pathname.split('/');
  seen.push(new URL(path).pathname);
  let body = '';
  if (type === 'plan' && id === from && hour === '11')
    body = xml(ride+'-1', `<dp pt="2612221127" ppth="${route}"/>`);
  if (type === 'plan' && id === upper && hour === '11')
    body = xml(ride+'-2', '<ar pt="2612221137" hi="1"/><dp pt="2612221141" pp="13" ppth="Bonn Hbf"/>');
  if (type === 'plan' && id === to && hour === '17')
    body = xml(arrivalRide+'-3', '<ar pt="2612221738"/>');
  if (type === 'fchg' && id === upper)
    body = xml(ride+'-2', `<dp ct="2612221151" cp="14" ${hidden ? 'hi="1"' : ''}/>`);
  if (type === 'fchg' && id === lower) {
    if (fail) return new Response('unavailable', { status: 503 });
    body = xml(ride+'-2', '<dp cs="c"/>');
  }
  if (type === 'fchg' && id === to)
    body = xml(arrivalRide+'-3', '<ar ct="2612221750"/>');
  return new Response('<timetable>'+body+'</timetable>');
};
async function get(extra = {}) {
  let data;
  await api({method:'GET', url:'/?'+new URLSearchParams({ train:name, ...extra })},
    { setHeader(){}, end(s){ data = JSON.parse(s); } });
  return data;
}

const first = await get();
assert.equal(first.run.state, 'soon'); // Tuesday missing from the archive, confirmed by DB
assert.equal(first.run.lateArr, 12);
assert.equal(first.run.upcoming, 'Berlin Hbf');
const leg = { on: 'Berlin Hbf', off: 'Bonn Hbf' };
const st = departureStation(name, leg.on, leg.off);
assert.ok(st);
assert.equal(departureStation(name, 'Berlin Ostbahnhof', 'Berlin Hbf'), null);
const segment = await get(leg);
assert.equal(segment.run.on.plat, '14');
assert.equal(segment.run.on.canc, true);
assert.equal(segment.run.off.forecast, true);
assert.equal(JSON.stringify(segment).includes(ride), false);
assert.equal(await dbEvent(st, name, 'ar', minutesOf('2612221137')), null);
for (const id of [upper, lower]) {
  assert.equal(seen.filter(x => x === '/plan/'+id+'/261222/11').length, 1);
  assert.equal(seen.filter(x => x === '/fchg/'+id).length, 1);
}
clock += 21 * 60000;
route = 'Berlin Hbf|Bonn Hbf|Koblenz Hbf';
arrivalRide = '-79-2612221127';
assert.equal((await get()).run.found, false);
assert.equal((await get(leg)).run.off, null);
hidden = true;
clock += 60000;
assert.equal(await dbEvent(st, name, 'dp', minutesOf('2612221141')), null);
fail = true;
clock += 60000;
await assert.rejects(() => dbEvent(st, name, 'dp', minutesOf('2612221141')), /503/);
clock += 11 * 3600000;
assert.equal((await get()).next.estimated, true);
console.log('service-plans: whole train, directions, split boards, cancellations, restrictions, failures and estimates passed');
