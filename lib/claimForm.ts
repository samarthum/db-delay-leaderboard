// DB's passenger rights claim form (Fahrgastrechte-Formular, edition "Formular 2025 (ME/08/25)"), filled in the
// rider's browser. The blank forms are DB's own files, copied unchanged to public/forms/ (source URLs and hashes in
// docs/notes/compensation.md). Both language editions have the same 60 field names; radio options differ by
// language, so they are picked by position. Nothing here touches the network.

export type Happened = "late" | "notTravelled" | "brokeOff" | "cutShort";
export type TicketKind = "digital" | "paper" | "bc100" | "season";
export type PayKind = "money" | "voucher";

export interface ClaimInput {
  happened: Happened;
  /** Station where the trip was broken off (brokeOff) or cut short (cutShort). */
  stopAt: string;
  /** Planned travel date, YYYY-MM-DD. */
  date: string;
  returnTrip: boolean;
  from: string;
  /** Planned departure and arrival, HH:MM. */
  dep: string;
  to: string;
  arr: string;
  /** Actual arrival, YYYY-MM-DD and HH:MM (left out when the rider did not travel). */
  actDate: string;
  act: string;
  extraTicket: boolean;
  extraTransport: boolean;
  extraHotel: boolean;
  extraOther: boolean;
  noSeat: boolean;
  noBike: boolean;
  ticket: TicketKind;
  ticketNo: string;
  /** BahnCard 100 holder's date of birth, YYYY-MM-DD. */
  birth: string;
  pay: PayKind;
  holder: string;
  iban: string;
  bic: string;
  first: string;
  last: string;
  street: string;
  house: string;
  postcode: string;
  city: string;
  /** Country code, only when not Germany. */
  country: string;
  phone: string;
  email: string;
  englishReply: boolean;
  /** Date written next to the signature, YYYY-MM-DD. */
  signed: string;
}

/** Field lengths of DB's form (the PDF refuses longer text). */
export const MAX = {
  station: 23,
  planStation: 26,
  ticketNo: 18,
  holder: 41,
  iban: 34,
  bic: 11,
  name: 20,
  street: 33,
  house: 7,
  country: 3,
  postcode: 5,
  city: 28,
  phone: 20,
  email: 41,
} as const;

const HAPPENED: Happened[] = ["late", "notTravelled", "brokeOff", "cutShort"];

// Characters the form's Helvetica (WinAnsi) can print: Latin-1 plus the CP1252 extras.
const CP1252 = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const printable = (c: string) => {
  const n = c.codePointAt(0)!;
  return (n >= 0x20 && n <= 0x7e) || (n >= 0xa0 && n <= 0xff) || CP1252.has(c);
};
const SPECIAL: Record<string, string> = { ł: "l", Ł: "L", đ: "d", Đ: "D", ı: "i", ø: "ø", Ø: "Ø" };
/** Text the form's font can print: other letters lose their accents (ł -> l, ş -> s); anything else becomes "?". */
export function printableText(s: string): string {
  let out = "";
  for (const c of s.replace(/\s+/g, " ").trim()) {
    if (printable(c)) out += c;
    else if (SPECIAL[c]) out += SPECIAL[c];
    else {
      const bare = c.normalize("NFD").replace(/\p{M}/gu, "");
      out += [...bare].every(printable) && bare ? bare : "?";
    }
  }
  return out;
}
const fit = (s: string, n: number) => printableText(s).slice(0, n).trim();

export const normIban = (s: string) => s.replace(/\s+/g, "").toUpperCase();
/** ISO 13616 check (mod 97). Empty is not "bad": the rider may write it by hand. */
export function ibanOk(raw: string): boolean {
  const s = normIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let r = 0;
  for (const ch of moved) {
    const v = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of v) r = (r * 10 + Number(d)) % 97;
  }
  return r === 1;
}

const ymd = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? { y: m[1], m: m[2], d: m[3] } : null;
};
const hm = (s: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? { h: m[1].padStart(2, "0"), m: m[2] } : null;
};
const minOf = (date: string, time: string) => {
  const d = ymd(date),
    t = hm(time);
  return d && t ? Date.UTC(+d.y, +d.m - 1, +d.d, +t.h, +t.m) / 60000 : null;
};

/** Planned arrival date: the travel date, or the next day when the arrival time is before the departure time. */
export function plannedArrivalDate(input: Pick<ClaimInput, "date" | "dep" | "arr">): string {
  const d = ymd(input.date),
    a = hm(input.arr),
    b = hm(input.dep);
  if (!d || !a || !b) return input.date;
  if (a.h + a.m >= b.h + b.m) return input.date;
  const next = new Date(Date.UTC(+d.y, +d.m - 1, +d.d + 1));
  return next.toISOString().slice(0, 10);
}

/** Minutes late at the destination (actual against planned arrival), or null when a time is missing. */
export function delayMinutes(input: Pick<ClaimInput, "date" | "dep" | "arr" | "actDate" | "act">): number | null {
  const planned = minOf(plannedArrivalDate(input), input.arr),
    actual = minOf(input.actDate || plannedArrivalDate(input), input.act);
  return planned === null || actual === null ? null : Math.round(actual - planned);
}

/** Share of the fare under Art. 19 of Regulation (EU) 2021/782: 25% from 60 minutes, 50% from 120. */
export const shareFor = (late: number | null) => (late === null ? 0 : late >= 120 ? 0.5 : late >= 60 ? 0.25 : 0);
/** DB pays nothing under EUR 4. */
export const MIN_PAYOUT = 4;

/** Every value the PDF gets, by field name: strings for text fields, booleans for check boxes, an index for radios. */
export function fieldValues(input: ClaimInput, lang: "en" | "de"): Record<string, string | boolean | number> {
  const v: Record<string, string | boolean | number> = {};
  const day = (prefix: string, date: string, longYear = false) => {
    const d = ymd(date);
    if (!d) return;
    v[`${prefix}_day`] = d.d;
    v[`${prefix}_month`] = d.m;
    v[`${prefix}_year`] = longYear ? d.y : d.y.slice(2);
  };
  const clock = (prefix: string, time: string) => {
    const t = hm(time);
    if (!t) return;
    v[`${prefix}_hours`] = t.h;
    v[`${prefix}_minutes`] = t.m;
  };
  v.journey = HAPPENED.indexOf(input.happened);
  if (input.happened === "brokeOff") v.journey_brokenoff_station = fit(input.stopAt, MAX.station);
  if (input.happened === "cutShort") v.journey_cutshort_station = fit(input.stopAt, MAX.station);
  day("planned", input.date);
  v.planned_direction = input.returnTrip ? 1 : 0;
  v.planned_departure_station = fit(input.from, MAX.planStation);
  clock("planned_departure", input.dep);
  v.planned_destination_station = fit(input.to, MAX.planStation);
  clock("planned_destination", input.arr);
  // DB: not filled in when the rider did not travel or broke off at the departure station.
  if (input.happened === "late" || input.happened === "cutShort") {
    day("arrived", input.actDate || plannedArrivalDate(input));
    clock("arrived", input.act);
  }
  v.additional_ticket = input.extraTicket;
  v.additional_transport = input.extraTransport;
  v.additional_overnight = input.extraHotel;
  v.additional_other = input.extraOther;
  v.further_noseat = input.noSeat;
  v.further_nobicycle = input.noBike;
  const no = fit(input.ticketNo.replace(/\s+/g, ""), MAX.ticketNo);
  if (input.ticket === "digital") {
    v.ticket_digital = true;
    if (no) v.ticket_digital_number = no;
  } else if (input.ticket === "bc100") {
    v.ticket_bahncard100 = true;
    if (no) v.ticket_bahncard100_number = no;
    day("ticket_bahncard100", input.birth, true);
  } else if (input.ticket === "season") {
    v.ticket_season = true;
    if (no) v.ticket_season_number = no;
  } else v.ticket_other = true;
  v.compensation = input.pay === "voucher" ? 0 : 1;
  if (input.pay === "money") {
    const holder = input.holder.trim() || [input.last, input.first].filter((x) => x.trim()).join(", ");
    if (holder) v.compensation_accountholder = fit(holder, MAX.holder);
    if (input.iban.trim()) v.compensation_iban = fit(normIban(input.iban), MAX.iban);
    if (input.bic.trim()) v.compensation_bic = fit(input.bic.replace(/\s+/g, "").toUpperCase(), MAX.bic);
  }
  const put = (field: string, value: string, n: number) => {
    const x = fit(value, n);
    if (x) v[field] = x;
  };
  put("personal_firstname", input.first, MAX.name);
  put("personal_lastname", input.last, MAX.name);
  put("personal_street", input.street, MAX.street);
  put("personal_housenumber", input.house, MAX.house);
  put("personal_country", input.country.toUpperCase(), MAX.country);
  // Postcodes longer than the form's five boxes (e.g. "1012 AB") go in front of the town instead.
  const pc = printableText(input.postcode);
  if (pc.length <= MAX.postcode) {
    put("personal_postcode", pc, MAX.postcode);
    put("personal_city", input.city, MAX.city);
  } else put("personal_city", `${pc} ${input.city}`, MAX.city);
  put("personal_telephone", input.phone, MAX.phone);
  if (input.email.trim()) {
    put("personal_emailaddress", input.email.trim(), MAX.email);
    v.personal_email = true;
  }
  v.personal_englishreply = lang === "en" ? input.englishReply : false;
  const s = ymd(input.signed);
  if (s) v.date = `${s.d}.${s.m}.${s.y}`;
  return v;
}

/** Fills DB's blank form (bytes of public/forms/fahrgastrechte-formular-<lang>.pdf). Fields stay editable. */
export async function fillClaimForm(blank: ArrayBuffer | Uint8Array, input: ClaimInput, lang: "en" | "de") {
  const { PDFDocument, PDFCheckBox, PDFRadioGroup, PDFTextField } = await import("pdf-lib");
  const doc = await PDFDocument.load(blank),
    form = doc.getForm();
  for (const [name, value] of Object.entries(fieldValues(input, lang))) {
    const f = form.getField(name);
    if (f instanceof PDFTextField && typeof value === "string") f.setText(value);
    else if (f instanceof PDFCheckBox && typeof value === "boolean") {
      if (value) f.check();
      else f.uncheck();
    } else if (f instanceof PDFRadioGroup && typeof value === "number") {
      const opts = f.getOptions();
      if (opts[value] !== undefined) f.select(opts[value]);
    } else throw new Error(`claim form: field ${name} has an unexpected type`);
  }
  return doc.save();
}
