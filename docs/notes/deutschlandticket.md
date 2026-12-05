# Deutschlandticket pages

Pages: `/deutschlandticket/` (hub) and `/deutschlandticket/ice-ic/`, both also under `/de/`, plus `DtNote` on train
pages. Everything that can go stale lives in `lib/dticket.ts`.

## Sources (read 5 Dec 2026)
- Tarifbestimmungen Deutschland-Ticket V16 (deutschlandtarifverbund.de, valid to 31 Dec 2026): section 3.1 for the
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
`data/stops.json` keeps every run pattern of a train number one after another, so a number can carry two unrelated
routes (IC 2604: Dresden–Magdeburg, and Tuttlingen–Stuttgart on a few days). `getTrainSegments` splits them; a
section matches when one pattern calls at 2+ of its stations with at least 5 calls each in the year (`MIN_RUNS`), and,
for Erfurt–Gera, at Jena West or Gera Hbf. On a train page the line is plain when the stretch lies inside the route the
page shows, and says "When it runs from A to B, …" otherwise. Types follow DB's pages (IC only, except IC+ICE on
Rostock–Stralsund and ICE 1520/1521 on Rostock–Hamburg until 12 Dec 2026).

## Dates
- `ends: true` = an announced end (Rostock–Hamburg, 12 Dec 2026). Otherwise `until` is only the end of the tariff
  terms that confirm the section, shown as "confirmed until".
- Sections drop out at the first build after `until` (the daily last7 push rebuilds the site every day). After all
  are gone the pages say no exception is confirmed for the new year yet and the train lines disappear.
- `DT_TODAY=YYYY-MM-DD npm run build` previews any date.

## Re-check routine (before 31 Dec each year, and when DB announces changes)
1. Look for the new Tarifbestimmungen on deutschlandtarifverbund.de and DB's Nahverkehrsfreigabe page.
2. Update `DT_SECTIONS` (stations as spelled in `data/stops.json`, `until`, `ends`), `DT_ENDED`, `DT_ABROAD`,
   `DT_PRICE`, `DT_CHECKED` and the source links in `DticketPage.tsx`.
3. `node tests/unit/dticket.mjs` (fails if a station name is not in the data or a section matches no train).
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
