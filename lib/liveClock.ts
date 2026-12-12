export const clockOf = (stamp: string) => `${stamp.slice(6, 8)}:${stamp.slice(8, 10)}`;
export function clockAfter(stamp: string, n: number): string {
  const m = (Number(stamp.slice(6, 8)) * 60 + Number(stamp.slice(8, 10)) + n) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
