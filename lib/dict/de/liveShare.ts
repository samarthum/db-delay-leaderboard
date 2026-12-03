import type { liveShare } from "../en/liveShare";

export const liveShareDe: Record<keyof typeof liveShare, string> = {
  "lshare.btn": "Aktuellen Stand teilen",
  "lshare.copied": "Nachricht kopiert.",
  "lshare.copyThis": "Kopiere diesen Text: {msg}",
  "lshare.late": "{train} heute: aktuell {n}\u00a0Min. Verspätung, Ankunft in {to} voraussichtlich um {time}\u00a0Uhr statt {planned}\u00a0Uhr.",
  "lshare.onTime": "{train} heute: keine Verspätung gemeldet, Ankunft in {to} um {planned} Uhr.",
  "lshare.canc": "{train} von {from} nach {to} fällt heute aus (planmäßige Abfahrt {planned} Uhr).",
  "lshare.arrCanc": "{train} heute: Halt in {to} entfällt laut Deutscher Bahn.",
  "lshare.depLate": "{train} heute: {n}\u00a0Min. Verspätung, Abfahrt in {from} um {time}\u00a0Uhr statt {planned}\u00a0Uhr.",
  "lshare.depOn": "{train} heute: Abfahrt in {from} um {planned} Uhr, keine Verspätung gemeldet.",
  "lshare.noArr": "Noch keine Prognose für die Ankunft.",
};
