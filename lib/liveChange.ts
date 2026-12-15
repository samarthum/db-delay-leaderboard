"use client";

import { useEffect, useState } from "react";
import { useLiveFeed } from "@/components/useLiveFeed";
import { localMinutes } from "./upcomingWindow";
import STATIONS from "../data/live-stations.json";
import { shortStation } from "./routeSlug";

export interface LiveSide {
  pt: string;
  ct: string | null;
  late: number | null;
  canc: boolean;
  plat: string | null;
  platChanged: boolean;
}
export interface LiveChange {
  a: LiveSide | null;
  b: (LiveSide & { stops?: string[] }) | null;
  spare: number | null;
  asOf: string;
}

const NO_LONG = new Set(["Düsseldorf Flughafen", "Köln Messe/Deutz", "Stendal Hbf", "Wolfsburg Hbf"]);
const LIVE = STATIONS as Record<string, unknown>;

export function liveStation(name: string): string | null {
  const s = shortStation(name);
  return LIVE[s] && !NO_LONG.has(s) ? s : null;
}

export const isSoon = (t: number, now = localMinutes()) => {
  const d = (t - now + 1440) % 1440;
  return d <= 240 || d >= 1380;
};

export function useLiveChange(
  at: string | null,
  a: string | null,
  ta: number | null,
  b: string | null,
  tb: number | null,
  watch = false,
) {
  // A tab may stay open past the four-hour window in either direction.
  const [now, setNow] = useState(localMinutes);
  useEffect(() => {
    const update = () => setNow(localMinutes());
    const timer = setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const key =
    at && a && ta !== null && isSoon(ta, now)
      ? new URLSearchParams({
          at,
          a,
          ta: String(ta),
          ...(b && tb !== null ? { b, tb: String(tb) } : {}),
        }).toString()
      : null;
  const answer = useLiveFeed<{ ok: true; run: LiveChange | null } | { ok: false; error: string }>(
    key ? `/api/live/?${key}` : null, watch,
  );
  return {
    run: answer?.ok ? answer.run : null,
    loading: !!key && !answer,
    unavailable: !!answer && (answer.ok ? !answer.run?.a && !answer.run?.b : answer.error !== "disabled"),
  };
}

export const LATE_BINS = [5, 10, 15, 20, 30, 60];
export const LIKE_MIN_DAYS = 8;

export function daysLike(
  bins: number[] | undefined,
  late: number,
  slow: boolean,
): { lo: number; hi: number | null; n: number; ok: number } | null {
  const nb = LATE_BINS.length + 1;
  if (!bins || bins.length !== 3 * nb) return null;
  let i = LATE_BINS.findIndex((u) => late <= u);
  if (i < 0) i = nb - 1;
  let lo = i,
    hi = i;
  const sum = (k: number) => {
    let s = 0;
    for (let j = lo; j <= hi; j++) s += bins[3 * j + k];
    return s;
  };
  while (sum(0) < LIKE_MIN_DAYS && hi - lo < 2) {
    const up = hi + 1 < nb ? bins[3 * (hi + 1)] : -1,
      down = lo - 1 >= 0 ? bins[3 * (lo - 1)] : -1;
    if (up < 0 && down < 0) break;
    if (up >= down) hi++;
    else lo--;
  }
  const n = sum(0);
  return n < LIKE_MIN_DAYS
    ? null
    : {
        lo: lo === 0 ? 0 : LATE_BINS[lo - 1] + 1,
        hi: hi === nb - 1 ? null : LATE_BINS[hi],
        n,
        ok: sum(slow ? 2 : 1),
      };
}
