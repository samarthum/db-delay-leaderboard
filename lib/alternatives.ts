import type { LiveChange, LiveSide } from "@/lib/liveChange";
import { type TripParams } from "@/lib/trip";
import { localMinutes } from "@/lib/upcomingWindow";
import { useLiveFeed } from "@/components/useLiveFeed";

type Departure = Pick<LiveSide, "pt" | "ct" | "plat" | "platChanged"> & { train: string; trip?: TripParams };
type Board = { ok: true; asOf: string; alternatives: Departure[] } | { ok: false; error: string };

// DB timestamps are Berlin wall times including the service date. Keep the date
// when comparing late evening arrivals with departures after midnight.
export function minutes(s: string) {
  return Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(6, 8), +s.slice(8)) / 60000;
}

export function useAlternatives(run: LiveChange | null, from: string, to: string | undefined,
  train: string, next: string, walk: number, watch = false) {
  const { a, b, spare } = run ?? {};
  const needed = a && !a.canc && b && (b.canc || (spare != null && spare < walk));
  const arrival = a ? minutes(a.ct || a.pt) : 0;
  const later = !!run && arrival > minutes(run.asOf) + 120;
  const query = needed && to && !later ? new URLSearchParams({ from, to, alternatives: "1" }) : null;
  const board = useLiveFeed<Board>(query ? `/api/live/?${query}` : null, watch);
  if (!needed || !run) return null;
  const asOf = board?.ok && board.asOf > run.asOf ? board.asOf : run.asOf;
  // Two cached DB readings can both predate the current minute. Account for
  // that gap, including midnight, without trusting a badly set device clock.
  const reported = minutes(asOf);
  const elapsed = (localMinutes() - reported % 1440 + 1440) % 1440;
  const now = reported + (elapsed <= 3 ? elapsed : 0);
  const options = board?.ok ? board.alternatives?.filter(d => {
    const departure = minutes(d.ct || d.pt);
    return d.train !== train && d.train !== next && departure > now && departure >= arrival + walk;
  }).slice(0, 3) : null;
  return { now, options, board, later };
}
