import type { Commute, Service } from "./commutePlan";
export function validPlan(p: Commute | undefined): p is Commute;
export function berlinMinute(ms?: number): number;
export function dayStart(m: number): number;
export function weekday(m: number): number;
export function steadyClock(start: number, end: number): boolean;
export function nextDeadline(p: Commute, now: number): number;
export function dbMinute(s: string): number;
type Option = Service & { planned:number; dep:number; arrival:number; leave:number; spare:number };
export function optionsFor(services: Service[], now: number, target: number, walk: number, margin?: number): {
  first?: Option; backup?: Option;
};
export function commuteSpan(time: string, usual: string): number;
