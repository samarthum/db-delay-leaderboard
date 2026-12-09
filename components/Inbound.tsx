import { liveColor } from "@/lib/colors";
import type { makeT } from "@/lib/t";

// The train this one usually comes in as at its first stop (api/live.js `inboundNow`, data/inbound.json), live.
export interface InboundRun {
  train: string;
  from: string;
  at: string;
  pa: string;
  late: number | null;
  live: boolean;
  canc: boolean;
  turn: number;
}

const minOf = (s: string) =>
  Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(6, 8), +s.slice(8, 10)) / 60000;
const clock = (m: number) => {
  const d = (((m % 1440) + 1440) % 1440) | 0;
  return `${String(Math.floor(d / 60)).padStart(2, "0")}:${String(d % 60).padStart(2, "0")}`;
};

// `dep` / `depLate`: this train's planned departure from that stop and the delay already reported for it.
export function Inbound({
  ib,
  dep,
  depLate,
  t,
}: {
  ib: InboundRun;
  dep: string;
  depLate: number | null | undefined;
  t: ReturnType<typeof makeT>;
}) {
  const vars = { train: ib.train, from: ib.from, time: clock(minOf(ib.pa)), n: ib.late ?? 0 };
  const n = ib.late ?? 0;
  const text = ib.canc
    ? t("live.inbound.canc", vars)
    : !ib.live || ib.late === null
      ? t("live.inbound.none", vars)
      : n > 0
        ? t("live.inbound.late", { ...vars, time: clock(minOf(ib.pa) + n) })
        : t("live.inbound.on", vars);
  // Knock-on: the set can leave no earlier than its live arrival plus its usual turnaround. Said only when that is
  // later than what is already reported for this train.
  const ready = minOf(ib.pa) + n + ib.turn,
    leaves = minOf(dep) + Math.max(0, depLate ?? 0),
    knock = !ib.canc && ib.live && n > 0 && ready > leaves + 2 ? ready - minOf(dep) : 0;
  return (
    <div className="ln-inbound">
      <p>{text}</p>
      {knock > 0 ? (
        <p className="ln-knock" style={{ ["--c" as string]: liveColor(knock) }}>
          {t("live.inbound.knock", { turn: ib.turn, time: clock(ready) })}
        </p>
      ) : null}
    </div>
  );
}
