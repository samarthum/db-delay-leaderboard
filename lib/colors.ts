export const SAFE = "#1d7a49",
  FAIR = "#7f9a1c",
  WARN = "#d46a00",
  LATE = "#c42b1c",
  NO_REPORT = "#a3a9b1";
export interface DelayBucket {
  from: number;
  color: string;
  on: string;
  label: string;
}

export const DELAY_SCALE: readonly DelayBucket[] = [
  { from: -Infinity, color: SAFE, on: "#ffffff", label: "under 5 min" },
  { from: 5, color: FAIR, on: "#ffffff", label: "5 to 15" },
  { from: 15, color: WARN, on: "#ffffff", label: "15 to 30" },
  { from: 30, color: LATE, on: "#ffffff", label: "30+ min" },
] as const;

export const STATION_SCALE: readonly { from: number; color: string; label: string }[] = [
  { from: -Infinity, color: "#a3a9b1", label: "under 4" },
  { from: 4, color: "#e39b16", label: "4 to 6" },
  { from: 6, color: LATE, label: "6+ min" },
] as const;

export const stationBucket = (avg: number) =>
  STATION_SCALE.reduce((hit, b, i) => (avg >= b.from ? i : hit), 0);
export const delayBucket = (avg: number): DelayBucket =>
  DELAY_SCALE.reduce((hit, b) => (avg >= b.from ? b : hit), DELAY_SCALE[0]);
export const delayColor = (avg: number) => delayBucket(avg).color;
export const liveColor = (min: number | null | undefined) => {
  const n = min ?? 0;
  return n <= 0 ? NO_REPORT : n < 6 ? FAIR : n < 15 ? WARN : LATE;
};
export const lateShareColor = (pct: number) => (pct < 20 ? SAFE : pct < 35 ? FAIR : pct < 50 ? WARN : LATE);
export const successColor = (pct: number) => (pct >= 80 ? SAFE : pct >= 65 ? FAIR : pct >= 50 ? WARN : LATE);
