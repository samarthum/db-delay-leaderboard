import { useSyncExternalStore } from "react";
import type { LiveRun } from "@/components/LiveNow";
import { clockAfter, clockOf } from "./liveClock";
import type { T } from "./t";

export type LiveNowAnswer = { run: LiveRun; from: string; to: string; query?: string };
const shown = new Map<string, LiveNowAnswer>(),
  subs = new Set<() => void>();
const subscribe = (f: () => void) => (subs.add(f), () => subs.delete(f));

export function publishLive(train: string, a: LiveNowAnswer | null) {
  if ((shown.get(train) ?? null) === a) return;
  if (a) shown.set(train, a);
  else shown.delete(train);
  subs.forEach((f) => f());
}

export const useShownLive = (train: string | undefined): LiveNowAnswer | null =>
  useSyncExternalStore(
    subscribe,
    () => (train ? (shown.get(train) ?? null) : null),
    () => null,
  );

export function liveShareText({ run, from, to }: LiveNowAnswer, train: string, t: T): string | null {
  if (run.borderUnknown) return null;
  if (run.canc) return t("lshare.canc", { train, from, to, planned: clockOf(run.pd) });
  if (run.arrCanc) return t("lshare.arrCanc", { train, to });
  if (run.pa && run.arrLive !== false) {
    const n = run.lateArr ?? 0;
    return t(n > 0 ? "lshare.late" : "lshare.onTime", {
      train,
      to,
      n,
      planned: clockOf(run.pa),
      time: clockAfter(run.pa, n),
    });
  }
  const n = run.late ?? 0;
  return `${t(n > 0 ? "lshare.depLate" : "lshare.depOn", { train, from, n, planned: clockOf(run.pd), time: clockAfter(run.pd, n) })} ${t("lshare.noArr")}`;
}
