"use client";

import { useEffect, useState } from "react";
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
  b: LiveSide | null;
  spare: number | null;
  asOf: string;
}

const NO_LONG = new Set(["Düsseldorf Flughafen", "Köln Messe/Deutz", "Stendal Hbf", "Wolfsburg Hbf"]);
const LIVE = STATIONS as Record<string, unknown>;

export function liveStation(name: string): string | null {
  const s = shortStation(name);
  return LIVE[s] && !NO_LONG.has(s) ? s : null;
}

export function berlinNow(): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Berlin",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return Number(p.hour) * 60 + Number(p.minute);
}

export const isSoon = (t: number, now = berlinNow()) => {
  const d = (t - now + 1440) % 1440;
  return d <= 240 || d >= 1380;
};

export function useLiveChange(
  at: string | null,
  a: string | null,
  ta: number | null,
  b: string | null,
  tb: number | null,
): LiveChange | null {
  const [v, setV] = useState<LiveChange | null>(null);
  const key =
    at && a && ta !== null && isSoon(ta)
      ? new URLSearchParams({
          at,
          a,
          ta: String(ta),
          ...(b && tb !== null ? { b, tb: String(tb) } : {}),
        }).toString()
      : null;
  useEffect(() => {
    setV(null);
    if (!key) return;
    let alive = true,
      timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const j = await (await fetch(`/api/live/?${key}`)).json();
        if (alive && j?.ok) setV(j.run ?? null);
      } catch {}
      clearTimeout(timer);
      if (alive && document.visibilityState === "visible") timer = setTimeout(load, 60_000);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void load();
      }
    };
    void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key]);
  return v;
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
