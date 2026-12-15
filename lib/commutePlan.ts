export type Direction = "out" | "back";
export type Commute = { slug: string; time: string; walk: number; days: number[] };
export type Plans = Partial<Record<Direction, Commute>>;
export type Service = {
  train: string; pt: string; ct: string | null; pa: string | null; ca: string | null;
  plat: string | null; platChanged: boolean; trip?: { on: string; off: string };
};

// The queue worker and browser run the same timetable and reachability rules.
export { validPlan, berlinMinute, dayStart, weekday, steadyClock, nextDeadline,
  dbMinute, optionsFor, commuteSpan } from "./commuteTime.cjs";
