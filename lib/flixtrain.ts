/** FlixTrain (train type FLX): the hub page at /flixtrain/ and /de/flixtrain/, and how train pages name the brand.
 *  No server imports: the search box and the live box use this in the browser. */

export const FLX_RE = /^FLX\s/i;
export const isFlixTrain = (train: string) => FLX_RE.test(train);
/** The name used in a FLX train page's title and heading ("FlixTrain FLX 1237"); other trains keep their own name. */
export const brandedTrainName = (train: string) => (isFlixTrain(train) ? `FlixTrain ${train}` : train);
/** The compensation fold on the hub (its id), where FLX pages send riders instead of DB's claim pages. */
export const FLIX_RIGHTS_ID = "compensation";

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
const HUB_WORDS = ["flixtrain", "flix", "flx"];
// Words people add to a brand search ("flixtrain verspätung", "wie pünktlich ist flixtrain", "flix delay") that do not
// change the page they want. Folded like the query: lower case, no accents ("pünktlich" -> "punktlich").
const HUB_EXTRA = new Set([
  // delays and punctuality
  "delay",
  "delays",
  "delayed",
  "late",
  "punctual",
  "punctuality",
  "verspatung",
  "verspaetung",
  "verspatungen",
  "verspaetungen",
  "verspatet",
  "verspaetet",
  "spat",
  "spaet",
  "punktlich",
  "puenktlich",
  "punktlichkeit",
  "puenktlichkeit",
  "ausfall",
  "ausfalle",
  "ausfaelle",
  "ausgefallen",
  "zugausfall",
  "zugausfalle",
  "zugausfaelle",
  "cancelled",
  "canceled",
  "cancellation",
  "cancellations",
  "streik",
  "streiks",
  "strike",
  "statistik",
  "statistics",
  "stats",
  // rights
  "compensation",
  "refund",
  "rights",
  "passenger",
  "claim",
  "entschadigung",
  "entschaedigung",
  "entschadigungen",
  "entschaedigungen",
  "erstattung",
  "erstattungen",
  "fahrgastrecht",
  "fahrgastrechte",
  "antrag",
  "beantragen",
  // live, today
  "live",
  "jetzt",
  "aktuell",
  "heute",
  "today",
  // the rest of a phrase
  "zug",
  "zuge",
  "zuege",
  "train",
  "trains",
  "how",
  "is",
  "wie",
  "ist",
  "zu",
  // "entschädigung bei flixtrain", "verspätung von flixtrain", "die flixtrain verspätung": these never name a train
  // or a station on their own, and a query still needs the brand and nothing else left over to open the hub.
  "bei",
  "von",
  "der",
  "die",
]);
const EXTRA_LIST = [...HUB_EXTRA];
// A year ("flixtrain pünktlichkeit 2026") next to another such word; alone ("flixtrain 2026") it could be a train number.
const YEAR_RE = /^20[1-3]\d$/;

/** True when the query asks for FlixTrain itself rather than one train: "flixtrain", "Flix", "FLX", "flixtrain
 *  verspätung", "wie pünktlich ist flixtrain", "Flixtrain Pünktlichkeit 2026". With `prefix`, also while it is still
 *  being typed: the brand from three letters ("fli", "flixt"), or a whole brand word and a word being typed after
 *  it ("flixtrain v", "flixtrain verspä"). A query with a train number ("FLX 1237") is a train, never the hub. */
export function asksForFlixTrain(input: string, prefix = false): boolean {
  let words = fold(input);
  let partial = false;
  if (prefix && words.length > 1) {
    const last = words[words.length - 1];
    if (!HUB_EXTRA.has(last) && !HUB_WORDS.includes(last) && EXTRA_LIST.some((x) => x.startsWith(last))) {
      words = words.slice(0, -1);
      partial = true;
    }
  }
  const extra = words.some((w) => HUB_EXTRA.has(w));
  const rest = words.filter((w) => !HUB_EXTRA.has(w) && !(extra && YEAR_RE.test(w)));
  if (rest.length !== 1 || /\d/.test(rest[0])) return false;
  const w = rest[0];
  if (HUB_WORDS.includes(w)) return true;
  // The brand itself still being typed ("flixt", "wie pünktlich ist fli"); not with a half-typed word after it ("fli v").
  return prefix && !partial && w.length >= 3 && HUB_WORDS.some((h) => h.startsWith(w));
}
