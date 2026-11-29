// Unit test for /api/live/?station=<name> against a local mock DB Timetables upstream.
import http from "node:http";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  year: "2-digit",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function stamp(ms) {
  const p = {};
  for (const x of FMT.formatToParts(new Date(ms))) p[x.type] = x.value;
  return `${p.year}${p.month}${p.day}${p.hour}${p.minute}`;
}

const now = Date.now();
const s5 = stamp(now + 5 * 60000);
const s5Late = stamp(now + 45 * 60000); // planned earliest (t0), delayed past t1/t2: must still sort first by planned time
const s15 = stamp(now + 15 * 60000);
const s15Late = stamp(now + 27 * 60000);
const s30 = stamp(now + 30 * 60000);
const s50 = stamp(now + 50 * 60000);
const sOld = stamp(now - 20 * 60000);
const sFar = stamp(now + 180 * 60000);
const extra = Array.from({ length: 8 }, (_, i) => ({
  id: `ex${i}-1`,
  n: String(500 + i),
  pt: stamp(now + (55 + i * 5) * 60000),
}));

const planXml = `<timetable station="München Hbf">
  <s id="t0-1"><tl c="ICE" n="520"/><dp pt="${s5}" pp="16" ppth="Augsburg Hbf|Stuttgart Hbf"/></s>
  <s id="t1-1"><tl c="ICE" n="624"/><dp pt="${s15}" pp="19" ppth="Ingolstadt Hbf|Nürnberg Hbf|Frankfurt(Main)Hbf"/></s>
  <s id="t2-1"><tl c="RE" n="1"/><dp pt="${s15}" pp="24" ppth="Augsburg Hbf"/></s>
  <s id="t3-1"><tl c="ICE" n="708"/><dp pt="${s30}" pp="20" ppth="Augsburg Hbf|Stuttgart Hbf|Berlin Hbf"/></s>
  <s id="t4-1"><tl c="EC" n="114"/><dp pt="${s50}" pp="11" ppth="Ulm Hbf|Dortmund Hbf"/></s>
  <s id="t5-1"><tl c="ICE" n="999"/><dp pt="${sOld}" pp="18" ppth="Hamburg Hbf"/></s>
  <s id="t6-1"><tl c="ICE" n="888"/><dp pt="${sFar}" pp="18" ppth="Hamburg Hbf"/></s>
  ${extra.map((e) => `<s id="${e.id}"><tl c="ICE" n="${e.n}"/><dp pt="${e.pt}" pp="14" ppth="Nürnberg Hbf|Berlin Hbf"/></s>`).join("\n  ")}
</timetable>`;

// Duplicate t1-1 in a second hour to prove cross-hour deduplication works.
const dupHourXml = `<timetable station="München Hbf">
  <s id="t1-1"><tl c="ICE" n="624"/><dp pt="${s15}" pp="19" ppth="Ingolstadt Hbf|Nürnberg Hbf|Frankfurt(Main)Hbf"/></s>
</timetable>`;

const fchgXml = `<timetable station="München Hbf">
  <s id="t0-1"><dp ct="${s5Late}"/></s>
  <s id="t1-1"><dp ct="${s15Late}" cp="21"/></s>
  <s id="t3-1"><dp cs="c"/></s>
  <s id="t4-1"><dp cpth="Ulm Hbf|Köln Hbf"/></s>
</timetable>`;

const mock = http.createServer((req, res) => {
  res.setHeader("Content-Type", "application/xml");
  const h1 = `/plan/8000261/${s15.slice(0, 6)}/${s15.slice(6, 8)}`;
  const h2 = `/plan/8000261/${stamp(now + 75 * 60000).slice(0, 6)}/${stamp(now + 75 * 60000).slice(6, 8)}`;
  if (req.url === h1) {
    res.end(planXml);
  } else if (req.url === h2) {
    res.end(dupHourXml);
  } else if (req.url.startsWith("/plan/8000261/")) {
    res.end("<timetable/>");
  } else if (req.url === "/fchg/8000261") {
    res.end(fchgXml);
  } else {
    res.statusCode = 404;
    res.end("");
  }
});

await new Promise((r) => mock.listen(0, "127.0.0.1", r));
const port = mock.address().port;

process.env.LIVE_UPSTREAM = `http://127.0.0.1:${port}`;
process.env.LIVE_ENABLED = "1";
process.env.DB_CLIENT_ID = "test";
process.env.DB_API_KEY = "test";

const require = createRequire(import.meta.url);
const handler = require("../../api/live.js");

function call(url) {
  return new Promise((resolve) => {
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(k, v) {
        headers[k.toLowerCase()] = v;
      },
      end(body) {
        resolve({ status: res.statusCode, headers, body: JSON.parse(body) });
      },
    };
    handler({ method: "GET", url }, res);
  });
}

try {
  // 1. Valid station: deduplicated across hours, capped at 10 rows, sorted by planned departure time, cpth/delay/cancel applied
  const ok = await call("/api/live/?station=M%C3%BCnchen%20Hbf");
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);
  assert.equal(ok.body.station, "München Hbf");
  assert.equal(ok.body.trains.length, 10, `expected 10-row cap, got ${ok.body.trains.length}`);
  assert.equal(ok.body.trains[0].n, "520"); // planned earliest despite 40-min delay
  assert.equal(ok.body.trains[0].late, 40);

  assert.equal(ok.body.trains[1].cat, "ICE");
  assert.equal(ok.body.trains[1].n, "624");
  assert.equal(ok.body.trains[1].late, 12);
  assert.equal(ok.body.trains[1].plat, "21");
  assert.equal(ok.body.trains[1].platChanged, true);
  assert.equal(ok.body.trains[1].dest, "Frankfurt(Main)Hbf");

  assert.equal(ok.body.trains[2].n, "708");
  assert.equal(ok.body.trains[2].canc, true);
  assert.equal(ok.body.trains[2].late, null);
  assert.equal(ok.body.trains[2].dest, "Berlin Hbf");

  assert.equal(ok.body.trains[3].n, "114");
  assert.equal(ok.body.trains[3].late, 0);
  assert.equal(ok.body.trains[3].plat, "11");
  assert.equal(ok.body.trains[3].platChanged, false);
  assert.equal(ok.body.trains[3].dest, "Köln Hbf"); // changed path cpth overrides ppth

  // 2. Unknown station, prototype keys, and NO_LONG stations all return 400
  for (const q of ["Nowhere%20Hbf", "constructor", "__proto__", "toString", "Wolfsburg%20Hbf"]) {
    const bad = await call(`/api/live/?station=${q}`);
    assert.equal(bad.status, 400, `expected 400 for station=${q}, got ${bad.status}`);
    assert.equal(bad.body.error, "station");
  }

  // 3. Disabled mode returns quiet 200
  process.env.LIVE_ENABLED = "0";
  const off = await call("/api/live/?station=M%C3%BCnchen%20Hbf");
  assert.equal(off.status, 200);
  assert.equal(off.body.ok, false);
  assert.equal(off.body.error, "disabled");

  console.log("live-station: ok (dedup, cap, sort, prototype & NO_LONG guards passed)");
} finally {
  mock.close();
}
