import LIVE_STATIONS from "../data/live-stations.json";

const STATIONS = LIVE_STATIONS as Record<string, { eva: string; name: string }>;

/** bahn.de journey search with both stations filled in (needs their EVA ids), or null when one is unknown. */
export function bookingUrl(from: string, to: string): string | null {
  const a = STATIONS[from];
  const b = STATIONS[to];
  if (!a || !b) return null;
  const id = (s: { eva: string; name: string }) => encodeURIComponent(`A=1@O=${s.name}@L=${s.eva}@`);
  return `https://www.bahn.de/buchung/fahrplan/suche#sts=true&so=${encodeURIComponent(a.name)}&zo=${encodeURIComponent(b.name)}&soid=${id(a)}&zoid=${id(b)}&kl=2`;
}
