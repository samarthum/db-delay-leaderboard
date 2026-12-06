// Unit tests for lib/claimForm.ts: DB's passenger rights form filled from the claim page's inputs.
//
//   node tests/unit/claim-form.mjs
//
// Compiles the file with the project's own tsc into a temp folder (CommonJS), like the other unit tests, fills both
// blank forms in public/forms/ and reads every field back with pdf-lib.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// Inside node_modules so the compiled file resolves pdf-lib.
fs.mkdirSync(path.join(ROOT, "node_modules/.cache"), { recursive: true });
const OUT = fs.mkdtempSync(path.join(ROOT, "node_modules/.cache/gp-unit-"));
execFileSync(process.execPath, [path.join(ROOT, "node_modules/typescript/bin/tsc"), "--outDir", OUT, "--module", "commonjs", "--target", "es2022", "--moduleResolution", "node", "--skipLibCheck", path.join(ROOT, "lib/claimForm.ts")], { stdio: "inherit" });
const require = createRequire(import.meta.url);
const cf = require(path.join(OUT, "claimForm.js"));
const { PDFDocument, PDFCheckBox, PDFRadioGroup, PDFTextField } = require("pdf-lib");

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log("FAIL", name);
  }
};
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), `${name}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);

// The blank forms are DB's files, unchanged (docs/notes/compensation.md).
const SHA = {
  de: "4a30f9c7f00593bf5bda1b6eaa2d1b6e293357faa48631a1d7e2ade3b77a39a9",
  en: "3a7e887830fc88a1f51b2173d75752ec49d28f2bdb85453f4e85161a3e1bc012",
};
const blank = (lang) => fs.readFileSync(path.join(ROOT, `public/forms/fahrgastrechte-formular-${lang}.pdf`));
for (const lang of ["de", "en"]) eq(crypto.createHash("sha256").update(blank(lang)).digest("hex"), SHA[lang], `${lang} form is DB's file`);

const BASE = {
  happened: "late",
  stopAt: "",
  date: "2026-12-06",
  returnTrip: false,
  from: "Leipzig Hbf",
  dep: "09:14",
  to: "München Hbf",
  arr: "12:30",
  actDate: "",
  act: "14:15",
  extraTicket: false,
  extraTransport: true,
  extraHotel: false,
  extraOther: false,
  noSeat: true,
  noBike: false,
  ticket: "digital",
  ticketNo: "ABC 123 456",
  birth: "",
  pay: "money",
  holder: "",
  iban: "de89 3704 0044 0532 0130 00",
  bic: "",
  first: "Paweł",
  last: "Kowalski-Øster",
  street: "Musterstraße",
  house: "12a",
  postcode: "1012 AB",
  city: "Amsterdam",
  country: "nl",
  phone: "",
  email: "pawel@example.org",
  englishReply: true,
  signed: "2026-12-07",
};

// Pure helpers.
eq(cf.delayMinutes(BASE), 105, "delay 09:14-12:30, arrived 14:15");
eq(cf.delayMinutes({ ...BASE, dep: "22:40", arr: "01:10", act: "02:20" }), 70, "planned arrival after midnight");
eq(cf.plannedArrivalDate({ date: "2026-12-31", dep: "23:00", arr: "00:30" }), "2027-01-01", "arrival date rolls over the year");
eq(cf.delayMinutes({ ...BASE, act: "" }), null, "no actual time, no delay");
eq(cf.delayMinutes({ ...BASE, actDate: "2026-12-07", act: "00:10" }), 700, "actual arrival on the next day");
eq([59, 60, 119, 120, null].map(cf.shareFor), [0, 0.25, 0.25, 0.5, 0], "Art. 19 shares");
ok(cf.ibanOk("DE89 3704 0044 0532 0130 00"), "valid IBAN");
ok(!cf.ibanOk("DE89 3704 0044 0532 0130 01"), "IBAN typo caught");
ok(!cf.ibanOk(""), "empty IBAN is not valid");
eq(cf.printableText("Paweł Şahin Ærø  Straße"), "Pawel Sahin Ærø Straße", "printable text");
eq(cf.printableText("東京"), "??", "unprintable script");

async function read(bytes) {
  const doc = await PDFDocument.load(bytes),
    out = {};
  for (const f of doc.getForm().getFields()) {
    const n = f.getName();
    if (f instanceof PDFTextField) out[n] = f.getText() ?? "";
    else if (f instanceof PDFCheckBox) out[n] = f.isChecked();
    else if (f instanceof PDFRadioGroup) out[n] = f.getSelected() ? f.getOptions().indexOf(f.getSelected()) : -1;
  }
  return out;
}

for (const lang of ["de", "en"]) {
  const f = await read(await cf.fillClaimForm(blank(lang), BASE, lang));
  eq(f.journey, 0, `${lang} journey: arrived late`);
  eq([f.planned_day, f.planned_month, f.planned_year], ["06", "12", "26"], `${lang} planned date`);
  eq(f.planned_direction, 0, `${lang} outward`);
  eq([f.planned_departure_station, f.planned_departure_hours, f.planned_departure_minutes], ["Leipzig Hbf", "09", "14"], `${lang} departure`);
  eq([f.planned_destination_station, f.planned_destination_hours, f.planned_destination_minutes], ["München Hbf", "12", "30"], `${lang} destination`);
  eq([f.arrived_day, f.arrived_month, f.arrived_year, f.arrived_hours, f.arrived_minutes], ["06", "12", "26", "14", "15"], `${lang} actual arrival`);
  eq([f.additional_transport, f.additional_ticket, f.further_noseat, f.further_nobicycle], [true, false, true, false], `${lang} extras`);
  eq([f.ticket_digital, f.ticket_digital_number, f.ticket_other], [true, "ABC123456", false], `${lang} digital ticket`);
  eq(f.compensation, 1, `${lang} money`);
  eq([f.compensation_accountholder, f.compensation_iban, f.compensation_bic], ["Kowalski-Øster, Pawel", "DE89370400440532013000", ""], `${lang} bank`);
  eq([f.personal_firstname, f.personal_lastname], ["Pawel", "Kowalski-Øster"], `${lang} name`);
  eq([f.personal_postcode, f.personal_city, f.personal_country], ["", "1012 AB Amsterdam", "NL"], `${lang} long postcode goes before the town`);
  eq([f.personal_email, f.personal_emailaddress], [true, "pawel@example.org"], `${lang} email`);
  eq(f.personal_englishreply, lang === "en", `${lang} English reply only on the English form`);
  eq(f.date, "07.12.2026", `${lang} signing date`);
  eq(f.personal, -1, `${lang} salutation left empty`);
}

// Other paths: did not travel, voucher, BahnCard 100, paper ticket, long station names, cut short.
{
  const f = await read(await cf.fillClaimForm(blank("de"), { ...BASE, happened: "notTravelled", pay: "voucher", ticket: "bc100", ticketNo: "7081 4110 0000 0000", birth: "1990-03-09", returnTrip: true }, "de"));
  eq(f.journey, 1, "did not travel");
  eq([f.arrived_hours, f.arrived_day], ["", ""], "no actual arrival when the rider did not travel");
  eq([f.compensation, f.compensation_iban, f.compensation_accountholder], [0, "", ""], "voucher leaves the bank fields empty");
  eq([f.ticket_bahncard100, f.ticket_bahncard100_number, f.ticket_bahncard100_day, f.ticket_bahncard100_month, f.ticket_bahncard100_year], [true, "7081411000000000", "09", "03", "1990"], "BahnCard 100 with date of birth");
  eq(f.planned_direction, 1, "return trip");
}
{
  const long = "Frankfurt (Main) Flughafen Fernbahnhof";
  const f = await read(await cf.fillClaimForm(blank("de"), { ...BASE, happened: "cutShort", stopAt: long, to: long, ticket: "paper", postcode: "10115", city: "Berlin", country: "" }, "de"));
  eq(f.journey, 3, "cut short");
  eq(f.journey_cutshort_station, long.slice(0, 23).trim(), "station clipped to the field");
  eq(f.planned_destination_station, long.slice(0, 26).trim(), "destination clipped to the field");
  eq([f.ticket_other, f.ticket_digital], [true, false], "paper ticket");
  eq([f.personal_postcode, f.personal_city, f.personal_country], ["10115", "Berlin", ""], "German address");
  eq(f.arrived_hours, "14", "cut short keeps the actual arrival");
}
{
  // Everything empty but the trip: the rider fills the rest by hand.
  const f = await read(await cf.fillClaimForm(blank("en"), { ...BASE, first: "", last: "", street: "", house: "", postcode: "", city: "", country: "", email: "", iban: "", ticketNo: "" }, "en"));
  eq([f.personal_firstname, f.compensation_accountholder, f.compensation_iban, f.personal_email, f.ticket_digital_number], ["", "", "", false, ""], "blank personal fields stay blank");
}

fs.rmSync(OUT, { recursive: true, force: true });
console.log(`claim-form: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
