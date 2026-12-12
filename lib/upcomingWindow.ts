export const UPCOMING_GRACE_MIN = 15;
const RAIL_DAY_START_MIN = 240; // 04:00, matching routeSearch.ts and scripts/routes.py

export function railDayOrder(min: number): number {
  return (((min - RAIL_DAY_START_MIN) % 1440) + 1440) % 1440;
}

export function localMinutes(now: Date = new Date()): number {
  const [hour, minute] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(now).split(":");
  return Number(hour) * 60 + Number(minute);
}

export interface UpcomingSlice {
  /** Index of the first upcoming train before any "Earlier" clicks. */
  baseStart: number;
  /** First visible train index (inclusive) after `earlierClicks` expansions. */
  start: number;
  /** Number of earlier trains currently hidden before `start`. */
  hiddenEarlier: number;
  /** Number of earlier trains the next click will reveal. */
  nextStep: number;
  /** True when all trains for the rail day have passed and we fell back to the last trains. */
  allPassed: boolean;
}

/**
 * Compute the visible slice start for a rail-day-ordered list of departure times
 * (minutes since midnight). Trains that departed more than `UPCOMING_GRACE_MIN`
 * minutes ago are hidden initially and revealed in chunks of `step` per click.
 * Late at night after the last departure, falls back to showing the last `step`
 * trains so the list is never empty.
 */
export function upcomingWindow(
  deps: readonly number[],
  nowMin: number,
  step: number,
  earlierClicks: number,
): UpcomingSlice {
  const n = deps.length;
  if (n === 0 || step <= 0) {
    return { baseStart: 0, start: 0, hiddenEarlier: 0, nextStep: 0, allPassed: false };
  }
  const cutoff = railDayOrder(nowMin) - UPCOMING_GRACE_MIN;
  let baseStart = deps.findIndex((d) => railDayOrder(d) >= cutoff);
  let allPassed = false;
  if (baseStart === -1) {
    allPassed = true;
    baseStart = Math.max(0, n - step);
  }
  const clicks = Math.max(0, Math.floor(earlierClicks));
  const start = Math.max(0, baseStart - clicks * step);
  const hiddenEarlier = start;
  const nextStep = Math.min(step, hiddenEarlier);
  return { baseStart, start, hiddenEarlier, nextStep, allPassed };
}

export interface PartitionedUpcoming<T> {
  /** Revealed earlier trains (rail-day chronological) followed by upcoming trains (original order). */
  visible: T[];
  /** Remaining upcoming trains beyond `pageSize` (when `showAllLater` is false). */
  hiddenLater: number;
  /** Earlier trains still hidden above `visible`. */
  hiddenEarlier: number;
  /** True when every train had already departed and we fell back to the last `step` trains. */
  allPassed: boolean;
}

/**
 * Partition an arbitrary train list (including multi-group search results where
 * direct abroad trains precede German-border fallback trains) into already-departed
 * trains (`< nowMin - GRACE`) and upcoming trains (`>= nowMin - GRACE`).
 * Prevents departed fallback trains from leaking into the upcoming list, while
 * revealing earlier trains in chunks of `step` per click (most recent first).
 */
export function partitionUpcoming<T>(
  items: readonly T[],
  getDep: (item: T) => number,
  nowMin: number,
  step: number,
  earlierClicks: number,
  pageSize: number,
  showAllLater: boolean,
): PartitionedUpcoming<T> {
  const n = items.length;
  if (n === 0 || step <= 0) {
    return { visible: [], hiddenLater: 0, hiddenEarlier: 0, allPassed: false };
  }
  const cutoff = railDayOrder(nowMin) - UPCOMING_GRACE_MIN;
  const earlier: T[] = [];
  const upcoming: T[] = [];
  for (const item of items) {
    if (railDayOrder(getDep(item)) >= cutoff) upcoming.push(item);
    else earlier.push(item);
  }
  earlier.sort((a, b) => railDayOrder(getDep(a)) - railDayOrder(getDep(b)));

  let allPassed = false;
  let baseUpcoming = upcoming;
  let baseEarlier = earlier;
  if (baseUpcoming.length === 0) {
    allPassed = true;
    const take = Math.min(step, baseEarlier.length);
    baseUpcoming = baseEarlier.slice(baseEarlier.length - take);
    baseEarlier = baseEarlier.slice(0, baseEarlier.length - take);
  }

  const clicks = Math.max(0, Math.floor(earlierClicks));
  const revealEarlier = Math.min(baseEarlier.length, clicks * step);
  const shownEarlier = revealEarlier > 0 ? baseEarlier.slice(baseEarlier.length - revealEarlier) : [];
  const hiddenEarlier = baseEarlier.length - revealEarlier;

  const shownUpcoming = showAllLater ? baseUpcoming : baseUpcoming.slice(0, pageSize);
  const hiddenLater = baseUpcoming.length - shownUpcoming.length;

  return {
    visible: [...shownEarlier, ...shownUpcoming],
    hiddenLater,
    hiddenEarlier,
    allPassed,
  };
}
