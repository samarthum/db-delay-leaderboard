import type { PRIVACY_EN } from "./privacy-en";

// Privacy page strings (server components only: PrivacyPage, privacyMetadata, the footer link). Kept out of the
// shared client dictionary so no page ships the privacy notice in its JS. Never import from a "use client" file
// (scripts/check-dict.mjs fails the check). Parity: scripts/check-dict.mjs.
export const PRIVACY_DE: Record<keyof typeof PRIVACY_EN, string> = {
  "nav.privacy": "Datenschutz",
  "seo.privacy.title": "Datenschutzerklärung",
  "seo.privacy.desc": "Was Zugmonitor speichert, warum, wie lange und welche Rechte du hast.",
  "privacy.h1": "Datenschutzerklärung",
  "privacy.version": "Stand: {version}.",
  "privacy.who": "Verantwortlich für die Datenverarbeitung auf dieser Website im Sinne der DSGVO: {name}, {address}. E-Mail: {email}.",
  "privacy.hosting.h": "Hosting und Server-Logs",
  "privacy.hosting.p1": "Die Website wird bei Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA, gehostet. Vercel verarbeitet die Daten dabei für uns als Auftragsverarbeiter. Wenn du eine Seite aufrufst, verarbeiten Vercels Server deine IP-Adresse, die Adresse der Seite, die Uhrzeit und Angaben zu deinem Browser, um die Seite auszuliefern und die Website vor Missbrauch zu schützen. Die Seiten kommen aus Vercels weltweitem Netz; unsere Server-Funktionen laufen in Frankfurt am Main.",
  "privacy.hosting.p2": "Wir können diese Logs eine Stunde lang einsehen. Vercel kann solche Daten auch für eigene Zwecke verwenden, etwa um die eigenen Dienste zu betreiben und abzusichern, und ist dafür selbst verantwortlich; wie lange Vercel sie speichert, legt Vercel selbst fest und nennt dafür keine feste Frist (siehe vercel.com/legal/privacy-notice). Rechtsgrundlage: unser berechtigtes Interesse an einer funktionierenden, sicheren Website (Art.\u00a06 Abs.\u00a01 lit.\u00a0f DSGVO).",
  "privacy.hosting.p3": "Vercel Inc. hat ihren Sitz in den USA. Die Übermittlung dorthin stützt sich auf das EU-US Data Privacy Framework, nach dem Vercel Inc. zertifiziert ist (Angemessenheitsbeschluss der EU-Kommission, Art.\u00a045 DSGVO).",
  "privacy.stats.h": "Besucherstatistik",
  "privacy.stats.p": "Wir zählen Seitenaufrufe mit Vercel Web Analytics. Der Dienst setzt keine Cookies und speichert keine IP-Adresse. Erfasst werden der Zeitpunkt, die Adresse der Seite, die Seite, von der du kommst, dein ungefährer Standort (Land, Region und Stadt) sowie Browser, Betriebssystem und Gerätetyp; ein Besuch wird über einen Hash gezählt, der nach 24 Stunden verworfen wird, sodass wir dich an einem anderen Tag nicht wiedererkennen können. Wir sehen nur Summen. Einige Klicks, etwa auf Links zu bahn.de, zählen wir auf dieselbe Weise. Rechtsgrundlage: unser berechtigtes Interesse daran, zu wissen, welche Seiten genutzt werden, um die Website zu verbessern (Art.\u00a06 Abs.\u00a01 lit.\u00a0f DSGVO).",
  "privacy.live.h": "Live-Zeiten",
  "privacy.live.p": "Für Live-Zeiten fragt dein Browser unsere Server-Funktion in Frankfurt nach dem Zug oder Bahnhof auf der Seite; Vercel verarbeitet diese Anfrage wie jede andere (siehe Hosting). Unser Server ruft dann bei der Fahrplan-Schnittstelle der Deutschen Bahn und bei Transitous Daten zum Zug oder Bahnhof ab und übermittelt ihnen dabei nichts über dich.",
  "privacy.device.h": "Auf deinem Gerät",
  "privacy.device.p": "Gespeicherte Züge, zuletzt angesehene Seiten und deine Einstellungen auf der Seite „Umsteigen“ bleiben im lokalen Speicher deines Browsers. Sie werden nicht an uns übermittelt.",
  "privacy.device.pAlerts": "Gespeicherte Züge, zuletzt angesehene Seiten, deine Einstellungen auf der Seite „Umsteigen“ und die Züge, für die du dich auf die Warteliste gesetzt hast, bleiben im lokalen Speicher deines Browsers. Sie werden nicht an uns übermittelt.",
  "privacy.alerts.h": "Warteliste für Benachrichtigungen bei Verspätung",
  "privacy.alerts.p1": "E-Mail-Benachrichtigungen bei Verspätung gibt es noch nicht. Wenn du dich auf einer Zugseite einträgst, speichern wir deine E-Mail-Adresse, den Zug, die gewählten Halte (falls vorhanden), die Sprache der Seite, den Zeitpunkt der Anmeldung und die Fassung dieses Textes. Deine IP-Adresse und Angaben zu deinem Browser speichern wir dabei nicht. Die Angabe deiner E-Mail-Adresse ist freiwillig; ohne sie kannst du dich nicht eintragen.",
  "privacy.alerts.p2": "Wozu: Wir schreiben dir, wenn die Benachrichtigungen für deinen Zug starten. Direkt nach dem Eintragen schicken wir dir eine E-Mail, in der wir dich bitten, deine Adresse zu bestätigen; bis du bestätigst, schicken wir dir nichts weiter. Wo: in einem nicht öffentlichen Vercel-Blob-Speicher in Frankfurt am Main; Zugriff darauf haben nur wir und Vercel als unser Auftragsverarbeiter.",
  "privacy.alerts.p3": "Rechtsgrundlage: deine Einwilligung (Art.\u00a06 Abs.\u00a01 lit.\u00a0a DSGVO). Bestätigst du deine Adresse nicht innerhalb von {days} Tagen, löschen wir deinen Eintrag. Starten die Benachrichtigungen nicht innerhalb von {months} Monaten nach deiner Anmeldung, löschen wir ihn ebenfalls. Laufen die Benachrichtigungen, behalten wir einen bestätigten Eintrag, bis du dich abmeldest. Du kannst deine Einwilligung jederzeit per E-Mail an {email} widerrufen und den Eintrag löschen lassen; die Rechtmäßigkeit der bis dahin erfolgten Verarbeitung bleibt davon unberührt.",
  "privacy.contact.h": "E-Mails an uns",
  "privacy.contact.p": "Schreibst du uns eine E-Mail, nutzen wir deine Adresse und deine Nachricht nur, um dir zu antworten, und löschen sie, wenn die Sache erledigt ist, sofern wir sie nicht von Gesetzes wegen aufbewahren müssen. Rechtsgrundlage: unser berechtigtes Interesse, Anfragen zu beantworten (Art.\u00a06 Abs.\u00a01 lit.\u00a0f DSGVO).",
  "privacy.rights.h": "Deine Rechte",
  "privacy.rights.p1": "Du hast das Recht auf Auskunft (Art.\u00a015 DSGVO), Berichtigung (Art.\u00a016), Löschung (Art.\u00a017), Einschränkung der Verarbeitung (Art.\u00a018) und Datenübertragbarkeit (Art.\u00a020). Schreib an {email}. Automatisierte Entscheidungen oder Profiling gibt es bei uns nicht.",
  "privacy.rights.p2": "Widerspruchsrecht: Soweit wir uns auf unser berechtigtes Interesse stützen (Hosting, Besucherstatistik, E-Mails an uns), kannst du der Verarbeitung aus Gründen, die sich aus deiner besonderen Situation ergeben, jederzeit widersprechen (Art.\u00a021 DSGVO). Schreib an {email}.",
  "privacy.rights.p3": "Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren (Art.\u00a077 DSGVO), zum Beispiel bei der Aufsichtsbehörde an deinem Wohnort.",
};
