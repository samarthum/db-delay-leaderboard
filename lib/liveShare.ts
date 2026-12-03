import { useSyncExternalStore } from "react";
import { clockAfter, clockOf, type LiveRun } from "@/components/LiveNow";
import type { T } from "./t";

/** Today's run of a train as the live block on its page last showed it. */
export type LiveNowAnswer = { run: LiveRun; from: string; to: string };

// The live block (LiveNow) publishes what it shows; the share icon in the title row reads it, so the page makes one
// live request a minute, not two.
const shown = new Map<string, LiveNowAnswer>();
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

/** Called by LiveNow with its current answer (null when it shows no live run). */
export function publishLive(train: string, a: LiveNowAnswer | null) {
  if ((shown.get(train) ?? null) === a) return;
  if (a) shown.set(train, a);
  else shown.delete(train);
  subs.forEach((f) => f());
}

/** The live run the page shows for `train`, or null. */
export function useShownLive(train: string | undefined): LiveNowAnswer | null {
  return useSyncExternalStore(
    subscribe,
    () => (train ? (shown.get(train) ?? null) : null),
    () => null,
  );
}

/**
 * The message for someone who is not on the site: train, today's delay or cancellation and when it is expected at its
 * last station, worded like the live block ("no delay reported", never "on time"; no arrival time DB has not given).
 * null when there is nothing honest to say (the run is only known abroad so far).
 */
export function liveShareText({ run, from, to }: LiveNowAnswer, train: string, t: T): string | null {
  if (run.borderUnknown) return null;
  if (run.canc) return t("lshare.canc", { train, from, to, planned: clockOf(run.pd) });
  if (run.arrCanc) return t("lshare.arrCanc", { train, to });
  if (run.pa && run.arrLive !== false) {
    const n = run.lateArr ?? 0;
    const v = { train, to, n, planned: clockOf(run.pa), time: clockAfter(run.pa, n) };
    return t(n > 0 ? "lshare.late" : "lshare.onTime", v);
  }
  const n = run.late ?? 0;
  const v = { train, from, n, planned: clockOf(run.pd), time: clockAfter(run.pd, n) };
  return `${t(n > 0 ? "lshare.depLate" : "lshare.depOn", v)} ${t("lshare.noArr")}`;
}
