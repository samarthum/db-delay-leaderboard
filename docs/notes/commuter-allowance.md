# Commuter allowance (Pendlerpauschale) pages

Live paths: `/commuter-allowance/` and `/commuter-allowance/<home>-<work>/` (DE `/de/pendlerpauschale/...`), 125 town pairs.
Built 6 Dec 2026 from a morning-brief suggestion the owner added ("commuter-tax pages by route").

## Why these pages
- Head terms ("pendlerpauschale 2026", "pendlerpauschale rechner") belong to finanztip, finanzfluss, Lexware, Stiftung
  Warentest and the like. Town-pair searches ("pendlerpauschale köln düsseldorf") have almost no volume but also no
  competition; mid-tail "pendlerpauschale bahn", "pendlerpauschale deutschlandticket", "ab wieviel km lohnt sich die
  pendlerpauschale" fit what the site can answer. Volumes are ESTIMATES (one third-party keyword file, unit unclear,
  Mar 2026: "wie hoch ist die pendlerpauschale 2025" ~36k, "ab 2026" ~25k). Exact numbers need Google Keyword Planner
  (the owner's Google Ads account). Destatis: 13.7 million claimants (2018), average 26 km.
- The unique angle: train commuters (Deutschlandticket vs allowance, the delay at both stations from our own data).

## Rules (checked 6 Dec 2026 against primary sources; re-check every December and when a tax law passes)
- § 9 Abs. 1 Satz 3 Nr. 4 EStG as amended by the Steueränderungsgesetz 2025 (22 Dec 2025, BGBl. 2025 I Nr. 363):
  0.38 € per FULL km of the one-way distance, per day the first workplace is visited, from km 1, from 2026, no end date.
  Not for flights or tax-free employer shuttles (§ 3 Nr. 32). Cap 4,500 € a year except the part by own or provided car.
- 2025: 0.30 € km 1-20, 0.38 € from km 21 (shown in the "Filing for 2025?" fold).
- Shortest road connection, whatever the means of transport (rail length never counts). A longer road only if obviously
  more convenient and used regularly; for public transport only a line that runs on that road (a bus), BMF 18.11.2021
  Rz. 12.
- § 9 Abs. 2 Satz 2: public-transport costs count where they exceed the yearly allowance (so: the higher of the two).
  No source requires splitting a Deutschlandticket for private use; copy says "what you paid yourself".
- Tax-free employer tickets or subsidies (§ 3 Nr. 15) reduce the allowance (Lohnsteuerbescheinigung line 17); 25 % flat
  tax (§ 40 Abs. 2 Satz 2 Nr. 2) does not.
- Arbeitnehmer-Pauschbetrag 1,230 € (§ 9a). A 2027 bill (BT-Drs. 21/8235) would raise it to 1,430 €: NOT law on
  6 Dec 2026. If it passes, the pages still describe tax year 2026; add a 2027 line then. Union dues count on top from 2026.
- Home office 6 €/day, max 1,260 € (§ 4 Abs. 5 Satz 1 Nr. 6c). Mobilitätsprämie (§§ 101-104): 14 % of the allowance
  for km 21+, only for the part of income below the Grundfreibetrag (12,348 € in 2026), only if work costs exceed the
  lump sum, on application.
- § 32a tariff 2026 in `lib/commuteTax.ts` (unit-tested at every zone edge). No legal number of working days; 220 default.
- Deutschlandticket year: `DT_PRICE.now` × 12 from `lib/dticket.ts` (63 € in 2026). When the pages move to tax year
  2027, switch `CT_YEAR`, the price and the lump sum together.

## Distances (data/commute-routes.json)
- Station to station (the town's main station), shortest road on OpenStreetMap: the lower of the OSRM public demo's
  fastest route (router.project-osrm.org) and Valhalla's `motor_scooter` route (valhalla1.openstreetmap.de, avoids
  motorways and so follows short roads). Both read 6 Dec 2026 through a fetch tool, one decimal. Either can overstate the
  true shortest road a little; pages say "about" and tell readers to measure door to door with the shortest-route setting.
- Pairs: chosen from busy commuter flows in third-party commuter-flow data (about 2020, licence unclear), used only to
  pick pairs; no flow numbers are shipped or shown. Pairs with no station in data/stations.json were dropped.
- Credit: OpenStreetMap (ODbL) on every page's sources list.

## Pages and code
- `lib/commuteTax.ts` (rules, tariff, money format; client-safe), `lib/commute.ts` (pairs, groups, related routes, station
  delay facts from data/stations.json, long-distance route pages either way), `components/CommuteCalc.tsx` (distance,
  days, ticket costs, taxable income: allowance or tickets, against 1,230 €, income tax saved for a single person),
  `components/pages/CommutePage.tsx`, `components/Commute.module.css`, dictionary keys `ct.*`.
- In the phone Menu and footer, not in the desktop header (no room in German).

## Revenue
- Nothing signed up. Fits: WISO Steuer (Buhl Data, Awin programme 17387: about €15 per subscription, €5 single
  purchase, 60-day cookie, Buhl shop only) and smartsteuer (Awin 15043 / financeAds / Adcell: about €20 per new
  customer). Taxfix runs through Impact (no public rates). Steuertipps (Awin 13746, 15 %). The owner applies; then add a
  plain "File it with ..." line under the calculator with `rel="sponsored"`.
- Open question for the owner: STATUS says Transitous may only be used while the site is open source and
  NON-COMMERCIAL. Affiliate links make the site commercial; check before adding any.

## Reviews (6 Dec 2026)
- Tax rules: independent reviewer against gesetze-im-internet.de, BGBl., BMF letters: no must-fix; four wording fixes
  applied (bus-only longer road, Mobilitätsprämie details, Deutschlandticket line says it saves no tax alone, ticket
  subsidies).
- German copy: independent reviewer; doubled "km km" bug and ~40 wording fixes applied ("erste Tätigkeitsstätte",
  "das Finanzamt ohne Nachweis ansetzt").
- QA and adversarial review of the branch, round 1: rules and § 32a tariff confirmed. Fixed: routes of 54 km and more
  now give the per-day figure in the title and the car figure plus the €4,500 cap everywhere (they used to state
  "€4,500 a year" next to "€45.98 a day"); station delays merged by short name like `lib/stations.ts` (Berlin and
  München pairs disagreed with their station pages); delay block retitled and described as station-wide, all
  directions, no S-Bahn, hidden below 5,000 arrivals; ticket field reads "2.000", "1,200" and "1.200,50" right
  (`parseAmount`); days capped at 366 in the field; small results keep cents; tax line says income tax, single
  person; hints tied to fields with `aria-describedby`, only the big figure is announced; descriptions kept to 160
  characters; Deutschlandticket line for 756-1,230 € says it still saves no tax alone; German fold wording.
- Left open: doorway-page risk of 125 similar pages (decide after first Search Console data); share image reuses the
  home picture; `dateModified` is the stats date.
- Round 2: round-1 fixes confirmed in the built pages. Fixed: delay note says long-distance and regional (RB is not an
  express), German "nicht eingerechnet"; station names shown short like the station pages; station and route links
  stay on pages without the delay block; whole input box focuses the field; distances parse decimal-only and "0,756"
  reads as a decimal; delay figures one column below 360 px; stronger station-match test. Note: Bremen-area RS
  (Regio-S-Bahn) trains are counted although the note says S-Bahn isn't.
