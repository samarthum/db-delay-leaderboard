export type Direction = "out" | "back";
export type Commute = { slug: string; time: string; walk: number; days: number[] };
export type Plans = Partial<Record<Direction, Commute>>;
export type Service = {
  train: string; pt: string; ct: string | null; pa: string | null; ca: string | null;
  plat: string | null; platChanged: boolean; trip?: { on: string; off: string };
};

export function validPlan(p: Commute | undefined): p is Commute {
  return !!p && typeof p.slug === "string" && /^[a-z0-9-]{1,140}$/.test(p.slug)
    && typeof p.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)
    && Number.isInteger(p.walk) && p.walk >= 0 && p.walk <= 120
    && Array.isArray(p.days) && p.days.length > 0 && p.days.length <= 7
    && p.days.every(d => Number.isInteger(d) && d >= 0 && d < 7);
}

// Local dates and times as wall-clock minutes, matching DB's YYMMDDhhmm.
// Use UTC accessors on these coordinates, independent of the visitor's time zone.
const berlin = new Intl.DateTimeFormat("sv-SE", { timeZone:"Europe/Berlin", year:"numeric", month:"2-digit",
  day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23" });
export function berlinMinute(ms = Date.now()) {
  const part = Object.fromEntries(berlin.formatToParts(ms).map(p => [p.type, Number(p.value)]));
  return Date.UTC(part.year,part.month-1,part.day,part.hour,part.minute) / 60000;
}

export const dayStart = (m: number) => m - m % 1440;
export const weekday = (m: number) => (new Date(m * 60000).getUTCDay()+6)%7;
// DB's local stamps don't distinguish the two occurrences of 02:xx in autumn.
// Require a unique, constant German UTC offset over this short planning window.
export function steadyClock(start: number, end: number) {
  const offsets = (minute: number) => [60,120].filter(offset =>
    berlinMinute((minute-offset)*60000) === minute);
  const a = offsets(start), b = offsets(end);
  return a.length === 1 && b.length === 1 && a[0] === b[0];
}
export function nextDeadline(p: Commute, now: number) {
  const [h,m] = p.time.split(":").map(Number);
  let target = dayStart(now) + h*60 + m;
  while (target <= now || !p.days.includes(weekday(target))) target += 1440;
  return target;
}

export function dbMinute(s: string) {
  if (!/^\d{10}$/.test(s)) return NaN;
  const n = Date.UTC(2000 + Number(s.slice(0,2)),Number(s.slice(2,4))-1,Number(s.slice(4,6)),
    Number(s.slice(6,8)),Number(s.slice(8))) / 60000;
  return new Date(n*60000).toISOString().replace(/\D/g,"").slice(2,12) === s ? n : NaN;
}

// Use a later departure as a backup only if it can still meet the deadline.
// A delayed train without a destination estimate cannot promise a scheduled arrival.
export function optionsFor(services: Service[], now: number, target: number, walk: number) {
  const possible = services.flatMap(s => {
    const planned = dbMinute(s.pt), dep = s.ct ? dbMinute(s.ct) : planned;
    const leave = Math.min(planned, dep) - walk;
    if (!Number.isFinite(leave) || leave < now || dep <= now || dep > now+120) return [];
    const arrival = s.ca ? dbMinute(s.ca) : s.pa && dep <= planned ? dbMinute(s.pa) : NaN;
    if (!(arrival > dep) || !steadyClock(leave,arrival)) return [];
    return [{ ...s, planned, dep, arrival, leave, spare: target-arrival }];
  }).sort((a,b) => a.arrival-b.arrival || b.leave-a.leave);
  const first = possible[0];
  const backup = possible.find(s => s.spare >= 0 && s.leave > first.leave && s.dep > first.dep);
  return { first, backup };
}
