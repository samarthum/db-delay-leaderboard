import type { ALERTS_EN } from "./alerts-en";

// Waitlist form strings (components/AlertSignup.tsx only). Kept out of the shared dictionary so pages without
// the form (every page while the waitlist is off) do not ship them. Parity: scripts/check-dict.mjs.
export const ALERTS_DE: Record<keyof typeof ALERTS_EN, string> = {
  "alert.lead": "E-Mail-Benachrichtigungen bei Verspätung gibt es noch nicht. Trag dich ein, dann schreiben wir dir, sobald sie für den {train} starten.",
  "alert.label": "Deine E-Mail-Adresse",
  "alert.placeholder": "E-Mail-Adresse",
  "alert.button": "Eintragen",
  "alert.done": "Danke. Bitte bestätige mit dem Link, den wir dir gerade geschickt haben.",
  "alert.known": "Du hast dich für diesen Zug eingetragen.",
  "alert.error": "Das hat nicht geklappt. Versuch es bitte gleich noch einmal.",
  "alert.invalid": "Bitte prüf die E-Mail-Adresse.",
  "alert.consent": "Wir nutzen deine E-Mail-Adresse nur für diese Benachrichtigungen. Zuerst bekommst du eine E-Mail zur Bestätigung. Deine Einwilligung kannst du jederzeit widerrufen.",
  "alert.privacy": "Datenschutz",
};
