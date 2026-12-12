import assert from "node:assert/strict";
import {
  localMinutes,
  partitionUpcoming,
  railDayOrder,
  UPCOMING_GRACE_MIN,
  upcomingWindow,
} from "../../lib/upcomingWindow.ts";

// Düsseldorf -> Amsterdam style schedule (06:17 to 20:17 plus a post-midnight 00:25 train)
const dusseldorfAms = [
  6 * 60 + 17, // 0: 06:17
  8 * 60 + 17, // 1: 08:17
  10 * 60 + 17, // 2: 10:17
  12 * 60 + 17, // 3: 12:17
  14 * 60 + 17, // 4: 14:17
  15 * 60 + 11, // 5: 15:11
  16 * 60 + 17, // 6: 16:17
  17 * 60 + 11, // 7: 17:11
  18 * 60 + 17, // 8: 18:17
  20 * 60 + 17, // 9: 20:17
];

// 1. Early morning (05:30): nothing hidden
{
  const s = upcomingWindow(dusseldorfAms, 5 * 60 + 30, 4, 0);
  assert.deepEqual(s, { baseStart: 0, start: 0, hiddenEarlier: 0, nextStep: 0, allPassed: false });
}

// 2. Afternoon at 16:50: hides 06:17..16:17, starts at 17:11 (index 7), reveals 4 at a time
{
  const s0 = upcomingWindow(dusseldorfAms, 16 * 60 + 50, 4, 0);
  assert.deepEqual(s0, { baseStart: 7, start: 7, hiddenEarlier: 7, nextStep: 4, allPassed: false });

  const s1 = upcomingWindow(dusseldorfAms, 16 * 60 + 50, 4, 1);
  assert.deepEqual(s1, { baseStart: 7, start: 3, hiddenEarlier: 3, nextStep: 3, allPassed: false });

  const s2 = upcomingWindow(dusseldorfAms, 16 * 60 + 50, 4, 2);
  assert.deepEqual(s2, { baseStart: 7, start: 0, hiddenEarlier: 0, nextStep: 0, allPassed: false });

  // Extra clicks clamp cleanly at 0
  const s3 = upcomingWindow(dusseldorfAms, 16 * 60 + 50, 4, 5);
  assert.deepEqual(s3, { baseStart: 7, start: 0, hiddenEarlier: 0, nextStep: 0, allPassed: false });
}

// 3. Grace window: at 17:26 (exactly 15 min after 17:11), 17:11 stays visible; at 17:27 it hides
{
  assert.equal(UPCOMING_GRACE_MIN, 15);
  const keep = upcomingWindow(dusseldorfAms, 17 * 60 + 26, 4, 0);
  assert.equal(keep.start, 7);
  const drop = upcomingWindow(dusseldorfAms, 17 * 60 + 27, 4, 0);
  assert.equal(drop.start, 8);
}

// 4. Late night (23:50): all trains passed -> fall back to last `step` trains, never empty
{
  const late = upcomingWindow(dusseldorfAms, 23 * 60 + 50, 4, 0);
  assert.deepEqual(late, { baseStart: 6, start: 6, hiddenEarlier: 6, nextStep: 4, allPassed: true });
  const lateClick1 = upcomingWindow(dusseldorfAms, 23 * 60 + 50, 4, 1);
  assert.deepEqual(lateClick1, { baseStart: 6, start: 2, hiddenEarlier: 2, nextStep: 2, allPassed: true });
  const lateClick2 = upcomingWindow(dusseldorfAms, 23 * 60 + 50, 4, 2);
  assert.deepEqual(lateClick2, { baseStart: 6, start: 0, hiddenEarlier: 0, nextStep: 0, allPassed: true });
}

// 5. Post-midnight train (rail day starts at 04:00): 00:25 sorts after 23:40
{
  const nightSchedule = [8 * 60, 18 * 60, 23 * 60 + 40, 25];
  assert.ok(railDayOrder(25) > railDayOrder(23 * 60 + 40));
  const at2350 = upcomingWindow(nightSchedule, 23 * 60 + 50, 4, 0);
  assert.equal(at2350.start, 2); // 23:40 is within 15 min grace of 23:50
  const at0010 = upcomingWindow(nightSchedule, 10, 4, 0);
  assert.equal(at0010.start, 3); // 00:25 is upcoming at 00:10
  const at0405 = upcomingWindow(nightSchedule, 4 * 60 + 5, 4, 0);
  assert.equal(at0405.start, 0); // new rail day at 04:05 shows from 08:00
}

// 6. Short list (<= step) late at night shows all trains, 0 hidden
{
  const short = [9 * 60, 13 * 60, 17 * 60];
  const late = upcomingWindow(short, 23 * 60, 4, 0);
  assert.deepEqual(late, { baseStart: 0, start: 0, hiddenEarlier: 0, nextStep: 0, allPassed: true });
}

// 7. Empty list & localMinutes helper
{
  assert.deepEqual(upcomingWindow([], 12 * 60, 4, 0), {
    baseStart: 0,
    start: 0,
    hiddenEarlier: 0,
    nextStep: 0,
    allPassed: false,
  });
  assert.equal(localMinutes(new Date("2026-07-04T22:05:00Z")), 5);
  assert.equal(localMinutes(new Date("2026-12-05T16:11:00Z")), 17 * 60 + 11);
}

// 8. partitionUpcoming: multi-group results (direct + border fallback) never leak departed fallback trains
{
  const hits = [
    { id: "d1", dep: 9 * 60 + 43 },
    { id: "d2", dep: 15 * 60 + 43 },
    { id: "d3", dep: 17 * 60 + 43 },
    { id: "d4", dep: 19 * 60 + 43 },
    { id: "v1", dep: 10 * 60 + 40 }, // departed via-border fallback
    { id: "v2", dep: 18 * 60 + 40 }, // upcoming via-border fallback
  ];
  const p0 = partitionUpcoming(hits, (h) => h.dep, 17 * 60, 4, 0, 8, false);
  assert.deepEqual(
    p0.visible.map((h) => h.id),
    ["d3", "d4", "v2"],
  );
  assert.equal(p0.hiddenEarlier, 3);
  const p1 = partitionUpcoming(hits, (h) => h.dep, 17 * 60, 2, 1, 8, false);
  assert.deepEqual(
    p1.visible.map((h) => h.id),
    ["v1", "d2", "d3", "d4", "v2"],
  );
  assert.equal(p1.hiddenEarlier, 1);
}

console.log("ok: upcomingWindow unit tests passed (8/8)");
