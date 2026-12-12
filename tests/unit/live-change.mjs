// Fixed Berlin time, mock DB. No production credentials or network calls.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import http from 'node:http';

let now = Date.parse('2026-12-12T22:42:00Z');
Date.now = () => now;
const calls = [];
const db = http.createServer((req, res) => {
  calls.push(req.url);
  const event = (id, number, info) => `<s id="${id}-1"><tl c="ICE" n="${number}"/>${info}</s>`;
  let body = '';
  if (req.url.endsWith('/261212/23')) {
    body += event('old', '100', '<ar pt="2612122308"/>');
    body += event('a', '100', '<ar pt="2612122357" pp="3"/>');
    body += event('tie1', '101', '<ar pt="2612122356"/>');
    body += event('tie2', '101', '<ar pt="2612122358"/>');
  }
  if (req.url.endsWith('/261213/00')) {
    body += event('b', '200', '<dp pt="2612130004" pp="5"/>');
    body += event('c', '201', '<dp pt="2612130004" pp="5"/>');
    body += event('wrongday', '202', '<dp pt="2612120004"/>');
  }
  if (req.url.startsWith('/fchg/')) {
    body += event('a', '100', '<ar ct="2612130002"/>');
    body += event('b', '200', '<dp ct="2612130005" cp="9"/>');
    body += event('c', '201', '<dp cs="c"/>');
  }
  res.end('<timetable>' + body + '</timetable>');
});
await new Promise(r => db.listen(0, '127.0.0.1', r));
Object.assign(process.env, { LIVE_ENABLED:'1', DB_CLIENT_ID:'test', DB_API_KEY:'test',
  LIVE_UPSTREAM:'http://127.0.0.1:' + db.address().port });
const handler = createRequire(import.meta.url)('../../api/live.js');
const read = (a = '100', b = '200', ta = 1437) => new Promise(resolve => {
  const q = new URLSearchParams({ at: 'Hannover Hbf', a: 'ICE ' + a, ta, b: 'ICE ' + b, tb: 4 });
  handler({ method:'GET', url:'/api/live/?' + q }, { setHeader() {}, end(s) { resolve(JSON.parse(s)); } });
});
try {
  const { run } = await read();
  assert.equal(run.a.pt, '2612122357');
  assert.equal(run.b.pt, '2612130004');
  assert.equal(run.spare, 3);
  assert.equal(run.b.plat, '9');
  assert.ok(run.b.platChanged);
  assert.equal(calls.length, 3, 'two timetable hours and one changes request');
  assert.equal((await read('101')).run.a, null, 'ambiguous arrivals are withheld');
  assert.equal((await read('100','202')).run.b, null, 'discard a different day');
  const gone = (await read('100','201')).run;
  assert.ok(gone.b.canc);
  assert.equal(gone.spare, null);
  assert.equal((await read('100','200',720)).run, null, 'outside live window');
  assert.equal((await read('100','200','')).error, 'change');
  assert.equal(calls.length, 3);
  console.log('Live connections passed, including midnight, changed tracks, ambiguity and request sharing');
} finally { db.close(); }
