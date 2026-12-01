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
  "rank.answer": "Von {span} war der [{train}]({trainUrl}) von {from} nach {to} der unpünktlichste Fernzug Deutschlands: im Schnitt {avg}\u00a0Min. Verspätung am letzten Halt. Die unpünktlichste Strecke war [{rfrom} – {rto}]({routeUrl}) mit {ravg}\u00a0Min. Unter den Regionallinien hatte die Linie [{line}]({lineUrl}) mit {lavg}\u00a0Min. die meiste Verspätung.",
  "rank.faq.title": "Fragen und Antworten",
  "rank.faq.q1": "Welcher ist der unpünktlichste Zug Deutschlands?",
  "rank.faq.a1": "Der {train} von {from} nach {to}: im Schnitt {avg}\u00a0Min. Verspätung am letzten Halt, {span}. Dahinter folgen der {t2} mit {a2}\u00a0Min. und der {t3} mit {a3}\u00a0Min.",
  "rank.faq.q2": "Welche Bahnstrecke in Deutschland hat die meiste Verspätung?",
  "rank.faq.a2": "Von {from} nach {to}: im Schnitt {avg}\u00a0Min. Verspätung, {span}. {late} der Fahrten kamen mindestens 15\u00a0Min. zu spät an.",
  "rank.faq.q3": "Welche Regionallinie ist die unpünktlichste?",
  "rank.faq.a3": "Die Linie {line} ({from} – {to}): im Schnitt {avg}\u00a0Min. Verspätung am letzten Halt, {span}.",
  "rank.faq.q4": "Wie entsteht dieses Ranking?",
  "rank.faq.a4": "Sortiert wird nach der durchschnittlichen Verspätung am letzten Halt über {n} volle Monate, {span}. Ein Fernzug braucht mindestens {runs} gemessene Fahrten, eine Regionallinie {lineRuns} und eine Strecke {trips}. Ausgefallene Züge haben keine Ankunft und sind deshalb nicht im Durchschnitt eingerechnet.",
};
