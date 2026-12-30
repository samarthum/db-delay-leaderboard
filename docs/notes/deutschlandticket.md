# Deutschlandticket pages

Pages: `/deutschlandticket/` (hub) and `/deutschlandticket/ice-ic/`, both also under `/de/`, plus `DtNote` on train
pages. Everything that can go stale lives in `lib/dticket.ts`.

## 2027 sections (checked 30 Dec 2026)
- V17 of the tariff terms (as of 8 Dec 2026, recognition until 31 Dec 2027) lists the same DB Fernverkehr sections as V16.
- Rostock–Hamburg: V17 still names only ICE 1520/1521 until 12 Dec 2026; DB's Nahverkehrsfreigabe page now names ICE
  1031/1030, without a date. So the section says "in the current timetable" (`timetable: true`) and drops on 12 Dec 2027.
  DB's bike page still names 1521/1520.
- Erfurt–Gera: still in V17, not on DB's page, and no IC calls at Gera in `data/service-plans.json` (29 Dec 2026). Moved
  to `DT_ENDED` as "still listed, but the IC no longer runs", like Dortmund–Dillenburg.
- Westerland–Niebüll: some press lists (Dec 2026) name IC 2075 on workdays. Neither V17 nor DB's page has it, and the
  train ran as ICE 2075 in our data on 29 Dec 2026. Shown neither as valid nor as ended until NAH.SH or DB confirms it.
- Lines abroad (3.2) and the price are unchanged.

## Sources (read 5 Dec 2026, sections and price re-read 30 Dec 2026)
- Tarifbestimmungen Deutschland-Ticket (V17, deutschlandticket.de/legal/tariff, valid to 31 Dec 2027): section 3.1 for the
  IC/ICE sections, 3.2 for lines abroad. The PDF table in 3.1 garbles in text extraction; DB's own pages are clearer.
- bahn.de "Nahverkehrsfreigabe" (which IC sections, 1st-class add-on only on the Gäubahn) and "Fahrradmitnahme
  Nahverkehrsfreigabe" (bike-space reservation always; Fahrradkarte Fernverkehr only Dresden–Chemnitz; Gäubahn bike
  ticket only Mon–Fri 6–9; no dog tickets Dresden–Chemnitz).
- regional.bahn.de Niedersachsen "IC/EC-Anerkennung": every IC/EC Bremen – Oldenburg – Leer – Emden – Norddeich Mole,
  so the Emsland ICs that only touch Leer–Emden–Norddeich count too.
- bahn.de FAQ: cancellation (by the 10th, with the seller), mid-month start (DB only), 2027 price consent (subscriptions
  ordered before 15 Oct 2026, consent by 30 Nov, DB cancels on 31 Dec, reactivation until then).
- bundesregierung.de: €63 in 2026, €66.80 from 1 Jan 2027.

## How a train is matched to a section
`data/stops.json` keeps one stop list per train number that merges every run under it over 12 months, sorted by
time. It is not split into patterns: missing times also appear at reversals (IC 2270 at Dresden), and two runs can
interleave (IC 2579: Rostock–Dresden and a few Gäubahn runs). So a section matches when the train calls at 2+ of its
stations with at least 5 calls each in the year (`MIN_RUNS`), and at one of `must` where a section sets it; the
stretch is the outermost two of those, in line order, read in the direction the train runs. A section's `stations`
list every intermediate stop in the data, so a stretch is never cut short. On a train page the line shows only when
the stretch sits inside the route the page shows: by position in the list, with call counts at the section of the same
order as at the route's ends, and no route end on the section that the train is never seen at. Otherwise
(`otherRuns`: IC 2604, 2260 on its Hamburg–Rostock page, 2572, 2579 …) the page shows no line, and the ICE/IC page
still lists the train. Two more guards: neither route end in the list (IC 2845), or a stretch that stops at the edge of the list where the route goes on in Germany (IC 2863, data lost past Norden), also mean no line. `branchEnds` adds Emden Außenhafen, which DB names as an end of Bremen–Norddeich but stops.json lacks. Unit tests pin IC 2270/2271, ICE 1036, IC 1734, 2385 and the otherRuns
cases. The tariff terms and DB's Nahverkehrsfreigabe page can differ; re-check both each time. Types follow DB's pages
(IC only, except IC+ICE on Rostock–Stralsund and ICE 1030/1031 on Rostock–Hamburg).

## Dates
- `ends: true` = an announced end. `timetable: true` = trains DB names without a date. Otherwise `until` is only the end of the tariff
  terms that confirm the section, shown as "confirmed until".
- Sections drop out at the first build after `until` (the daily last7 push rebuilds the site every day). After all
  are gone the pages say no exception is confirmed for the new year yet and the train lines disappear.
- `DT_TODAY=YYYY-MM-DD npm run build` previews any date.

## Re-check routine (before the December timetable change, 12 Dec 2027, and before 31 Dec each year, and when DB announces changes)
1. Look for the new Tarifbestimmungen on deutschlandticket.de/legal/tariff or deutschlandtarifverbund.de and DB's Nahverkehrsfreigabe page.
2. Update `DT_SECTIONS` (stations as spelled in `data/stops.json`, `until`, `ends`), `DT_ENDED`, `DT_ABROAD`,
   `DT_PRICE`, `DT_CHECKED` and the source links in `DticketPage.tsx`.
3. `node tests/unit/dticket.mjs` (fails if a station name is not in the data or a section without named trains matches no train).
4. Have the facts reviewed again (review process below) before publishing.

## Review rounds (5 Dec 2026)
Tariff/rights reviewer (fixed: bike and 1st-class rules, "confirmed until", lines abroad wording, Krzewina
Zgorzelecka, the "every train" overstatement); UX cut pass (fixed: reused train numbers mixing two runs, the line moved
under the timetable, number grid, shorter titles and descriptions, fewer repeated links); two German copy rounds.
Not done: browser runs (the container cannot download a browser); the Saarbahn to Sarreguemines is mentioned only
generically ("some local trams and buses") until confirmed with saarVV.

## Revenue
No meaningful affiliate: DB's Awin programme (14964) excludes the Deutschlandticket; TicketPlus+ pays about €1 per new
customer with unclear terms. Sellers earn €2.72 per ticket sold (likely €2.99 from 2027), so a direct deal is the
only route; that is the owner's call.
