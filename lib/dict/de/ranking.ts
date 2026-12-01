import type { ranking } from "../en/ranking";

export const rankingDe: Record<keyof typeof ranking, string> = {
  "ranking.title": "Die Unpünktlichsten",
  "ranking.sub": "Fernzüge und Regionallinien, die schlechtesten zuerst. {span}.",
  "ranking.toggleCat": "Züge oder Linien",
  "ranking.toggleMode": "Sortiert nach",
  "ranking.rank": "Platz",
  "ranking.show": "{n} weitere zeigen",
  "ranking.hide": "{n} weitere ausblenden",
  "ranking.panel": "{cat}, {mode}",
  "rank.answer": "Unpünktlichster Zug: [{train}]({trainUrl}) von {from} nach {to}, im Schnitt {avg}\u00a0Min. Strecke: [{rfrom} – {rto}]({routeUrl}), {ravg}\u00a0Min. Regionallinie: [{line}]({lineUrl}), {lavg}\u00a0Min. {span}.",
};
