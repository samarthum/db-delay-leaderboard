import type { ALERTS_EN } from "./alerts-en";

export const ALERTS_DE: Record<keyof typeof ALERTS_EN, string> = {
  "alert.lead": "E-Mail, wenn dein Zug Verspätung hat, mit Link zum Entschädigungsantrag.",
  "alert.lead.train": "E-Mail, wenn {name} Verspätung hat, mit Link zum Entschädigungsantrag.",
  "alert.lead.route": "E-Mail bei Verspätungen von {from} nach {to}, mit Link zum Entschädigungsantrag.",
  "alert.lead.claim": "E-Mail, wenn dein Zug das nächste Mal mindestens 60\u00a0Min. Verspätung hat.",
  "alert.label": "E-Mail-Adresse",
  "alert.button": "Eintragen",
  "alert.consent": "Warteliste: Wir schreiben dir zum Start. Bestätige deine Anmeldung danach per E-Mail.",
  "alert.privacy": "Datenschutz",
  "alert.jump": "Benachrichtigungen bei Verspätung",
};
