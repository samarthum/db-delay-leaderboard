import type { ConnFile } from "./connections";
import { WALK_FAST, WALK_SLOW } from "./connections";

export const TRANSFER_GAPS = [5, 8, 10, 15, 20];
export const MIN_CONNECTIONS = 500;

// The unit is a scheduled train pair on a given day. Never pool nearby gaps.
export function transferRows(file: ConnFile) {
  const fast = file.params.walk.indexOf(WALK_FAST);
  const slow = file.params.walk.indexOf(WALK_SLOW);
  if (fast < 0 || slow < 0) throw new Error("Missing transfer walk data");
  return file.stations.flatMap(({ name, gaps }) =>
    gaps
      .filter(([gap, n]) => TRANSFER_GAPS.includes(gap) && n >= MIN_CONNECTIONS)
      .map(([gap, n, cancelled, ...ok]) => ({ name, gap, n, cancelled, fast: ok[fast], slow: ok[slow] })),
  );
}

export type TransferRow = ReturnType<typeof transferRows>[number];
