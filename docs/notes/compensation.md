<!-- Working notes carried over from the agent's project notes; paths point into this repo. -->
# Compensation page (/compensation, /de/entschaedigung)

## Redesign for normies (live 4810411, 1 Nov 2026)
- Owner's brief: very easy, lots of diagrams/visuals, no walls of text. The page shows, in order: 3-zone ruler (0/25/50%, colours track/yellow/orange), `CompCalc` (paid + slider + return-ticket toggle, EUR 4 floor, link to #claim), 'Claim in 3 steps' + CTA + 'DB said no?', 'What counts' (trip line + two hairline columns), 'Running late now' ladder 20/60/100, 'Can DB say no?' two columns, '1 in 17' + 100-dot grid, then folds (routes, months, season tickets, 'The fine print' = old reviewed comp.* text). Styles in `components/Compensation.module.css`; strings `comp2.*` (units via `comp2.unit` so DE shows '60 Min.').
- Review that caught real errors: the ladder heading '100 min' must say the clock runs from the planned departure; the 20-min rule only applies to trips within Germany; a missed connection counts only on one ticket or one booking WITH DB (third-party combined tickets do not). UX reviewer: put the claim steps right after the calculator; avoid cards and coloured icon rows.
- Test: mv2.mjs comp block (calculator 80 EUR/75 min = 20 EUR, 130 min = 40, return halves, <60 nothing, <4 EUR rule, claim before what-counts, 4 folds, DE NBSP units). Screenshots: (local probe script, not kept) (BASE=, OUT=).

## Procedure that worked
1. Rules first, from primary sources, by a leaf expert subagent: it writes JSON (rules with URL + short quote + certainty, exceptions, DB-vs-regulation differences, check of my own notes, publishable sentences) to scratch. Page copy is written only from that file. Expect ~11 min and ~40 tool calls. EUR-Lex HTML answers HTTP 202 with an empty body via curl: read the Publications Office copy (`publications.europa.eu/resource/celex/32021R0782`). DB's Beförderungsbedingungen PDF is linked from bahn.de/agb.
2. Data: `scripts/compensation.py --data-dir $GP_PARQUET --memory-limit 1000MB` (~30 s; background + notify) writes `data/compensation.json`: `network`, `monthly`, `types`, `routes{slug: [trips, %60+, %120+]}`. It imports `slugify`/`short` from routes.py and refuses to write unless all route pairs reproduce routes.json (trips and 15-minute share). Sanity check: network `p60` equals `stats.recap.longDistance.late60Pct`.
3. Page: server component `components/pages/CompensationPage.tsx`; RouteKey `compensation` (DE `entschaedigung`), More list, desktop nav, sitemap, strings in `lib/dict/{en,de}/comp.ts`, `ul.plain` list style, and a third facts tile "60+ min late" (linking to the page) on every route page.
4. Expert review in rounds until a round returns no must-fix (the owner does not review copy): round 1 = rights accuracy sentence by sentence against the rules JSON (supported / overstated / understated / misleading / unsupported, exact fix wording) plus the framing of the two figures, and the German, in parallel. Apply fixes by regex-per-key, rerun check-dict, rebuild. Round 2 = fresh readers on the REWRITTEN full copy file (key / EN / DE) with the Regulation text available: it still found three real accuracy gaps (below), so do not skip it. Round 3 = only the changed strings. Each reviewer writes JSON `{ok_to_publish, must_fix[], notes[]}` to a file. Then publish per the standing rule in docs/RULES.md.
5. Test `comp-flow.mjs` (old suite, lost; rebuild in tests/) (figures equal the data file, tiers, five source links, table, chart, DE twin, route tile, More link, sitemap). Count links under `main`: the header nav repeats them.

## What the rules say (re-verify before changing copy; the page prints the date it was read)
- 25% of the price paid for 60-119 min, 50% from 120, measured at the destination on the ticket (doors open) against the published timetable. Return ticket sold at one price: half the fare. DB pays nothing under EUR 4. Same percentages for Sparpreis/Super Sparpreis/Flexpreis.
- No compensation if the rider took the Art. 18 refund, was rerouted and arrived under 60 min late, or the delay was announced before purchase.
- Refusal (Art. 19(10), since June 2023): extreme weather/disasters, public health crisis, passenger fault, unavoidable third-party acts (persons on track, cable theft, police, on-board emergency, sabotage). NOT own-staff strikes, other operators on the track, or infrastructure/station-manager failures. DB says ordinary storms do not count and it pays after strikes. Track works, signal faults and train defects are not on the list (inferred, no case law found).
- Deadline (re-read 1 Dec 2026): DB's FAQ (bahn.de/faq/pk/service/buchung/fahrgastrechte) says claims within 12 months of the incident, no longer "until further notice"; some foreign operators use 3 months. The page says 12 months (DB) + the 3-month note for operators abroad; the old "3 months to be safe" line is gone.
- Season tickets: EUR 5/7.50 per 60+ min case (delays of 20+ min may be added, cap 25%); BahnCard 100 EUR 10/15, cap 25%, no adding. Deutschland-Ticket is not valid on ICE/IC/EC (listed exceptions); a regional+ICE combination is two contracts.
- Claim channels: DB Navigator, bahn.de account/order search, form by post to Servicecenter Fahrgastrechte (60647 Frankfurt), EU form; then Schlichtungsstelle Reise & Verkehr (free), Eisenbahn-Bundesamt.
- Self-booking (Art. 18(3)): needs an expected delay of 60+ min; the 100 minutes run from the scheduled departure of the delayed or cancelled train OR of the missed connection (not of the trip start); cost must be necessary and reasonable; DB does not pay taxi, plane or private pick-up in that case (it does pay up to EUR 120 for other transport at night).
- Assistance (Art. 20): meals, hotel, transport off a stuck train from 60 min delay. The 3-night hotel cap applies when the delay has an Art. 19(10) cause, not whenever DB refuses; assistance is owed even then.
- Delay is measured against the arrival time of the journey booked, at the station on the ticket, even if the rider took another train or route. Never word it as "the planned arrival time" right after "another train": it reads as the replacement train's.
- Through ticket (Art. 12): tickets bought together in one booking from a railway are ONE through ticket unless the rider was told before buying that they are separate contracts. Only truly separate tickets give no right for a missed connection, just DB's goodwill scheme (international trips, enough change time needed).
- Complaint to the Eisenbahn-Bundesamt (Art. 33(1)): within 3 months of the first refusal, or if there is no reply 3 months after the claim. DB must pay within one month of a claim (Art. 19(7)); money instead of a voucher on request.
- Pending: an EU enforcement package (rail: duty to name the specific cause when refusing) passed Parliament, Council approval open; a proposal on multi-operator tickets is not law.

## Framing
- The site measures delay at the train's LAST stop; a claim follows the ticket (destination, price, cancellations, missed connections). The figures are an indicator, never "you are owed"; the page says so under the tiles.
- Do not write refund claims beyond the verified rules file; anything uncertain gets a caveat or is cut.
- Wording that passed review: tile subtitles "of trains, at their last stop"; basis note "... long-distance train runs that reached their last stop this late ... Cancelled trains are not counted."; guide note "These figures count trains, not riders ... they show how often trains ran this late, not how often riders were owed money." The "60+" tile also contains the 120+ trains, so it is not the share paying 25%. The routes subtitle and month copy use the same trains-at-last-stop wording. State the disclaimer "we are not the Deutsche Bahn and cannot claim for you" with the full name.
- Meta description for the page stays near 155-160 characters; the first draft (~230) was cut.
- Old version passed three review rounds but the owner called it "such a mess": long rule blocks on a ~6,200 px phone page.

## Plain-language redesign ("a page for the normies")
Owner brief: DB makes this bureaucratic; explain with diagrams and visuals, not walls of text. Structure that was built (`CompensationPage.tsx`, `Compensation.module.css`, client `CompCalc.tsx`, strings `comp2.*` next to the old `comp.*`):
1. Title + one-line scope, then the rule as ONE ruler: three zones 0% / 25% / 50% at 0-60-120 min (grey track / yellow / orange, the only colours on the page, reused everywhere).
2. Calculator: price paid + slider over the same zoned ruler + 'return ticket at one price' (half fare) -> euro amount; under 60 min and under EUR 4 show their own sentence.
3. 'What counts': a trip drawn as start / change / destination dots + 7 yes/no rows (destination on the ticket, missed connection on one ticket/booking, cancelled train, cheap tickets; no: delay known at purchase, refund taken, < EUR 4).
4. 'Running late right now?': ladder 20 / 60 / 100 min (train binding lifted; refund or reroute or keep going + assistance; self-book after 100 min).
5. 'Can DB say no?': two columns DB pays / DB can refuse, one fine note (assistance still owed, hotel cap 3 nights, 'our reading' for works/faults).
6. 'Claim in 3 steps' + one black CTA to bahn.de + a dashed 'DB said no?' box.
7. 'How often': '1 in N' big + 100-dot grid (60-119 vs 120+) + the trains-not-riders note.
8. Folds: routes, months, season tickets, 'The fine print' (the reviewed old `comp.*` sentences, kept verbatim), then sources + checked date.
- Every simplified sentence gets the same rights-accuracy review as before (expert subagent, against the verified rules here), plus German review and a UX critique of full-page screenshots, run in parallel, each writing JSON to (local probe script, not kept)*.json`. Old `comp.*` keys still used by mv2.mjs/comp tests: update those tests (the `dl.answer`/6-folds checks no longer apply).
- Screenshot recipe: (local probe script, not kept) (EN/DE 390, DE 320, full page into `a local design folder (not in the repo)`), slice into 4 parts with Pillow before vision review: a single 10k-px tall image is unreadable once downscaled.
- Layout pitfalls hit: a grid row with a tall text column stretches a badge cell to full height (`align-self: start`); a generic `.often p` rule overrode the big-number class (scope the rule with `:not()`).

## Situation guides (1 Dec 2026)
- Four EN+DE guides: `/compensation/<slug>/` and `/de/entschaedigung/<slug>/` (train-binding-lifted /
  zugbindung-aufgehoben, deutschlandticket-delay / deutschlandticket-verspaetung, hotel-taxi-missed-last-train /
  hotel-taxi-letzter-zug, bahncard-100-season-ticket / bahncard-100-zeitkarte). Registry `lib/compGuides.ts`, page
  `components/pages/CompGuidePage.tsx`, strings `cg.*` in `lib/dict/{en,de}/compGuides.ts`. Linked from the
  Compensation page ("Specific situations"), the sitemap and all three llms files.
- Review round 1 (rights + German, in parallel) found: season tickets (Deutschland-Ticket included) may ADD UP delays
  of 20+ min toward the EUR 4 payout floor, so never say "you need three 60+ min cases"; DB's conditions (9.4.4) allow
  uploading receipts only up to EUR 120, larger amounts go by post as originals; the night/last-train EUR 120 rule is
  a separate alternative-transport refund, not an exception to the Deutschland-Ticket's ICE ban (copy conflated
  them); "EUR 2.25 with 1st-class upgrade" is not sourced for the Deutschland-Ticket (cut); legal German is
  "außergewöhnliche Umstände", not "Ausnahme"/"Ursachen".
- Verified: EVO §3(4) makes the Deutschland-Ticket "erheblich ermäßigt"; the EUR 120 night rule still applies to it
  (DB FAQ even allows an ICE then); 20 min domestic / 60 min cross-border train-binding trigger; BahnCard 100 no adding.
- EVO links: use `gesetze-im-internet.de/evo_2023/`; the old `/evo/` path returns 404.
- Deadline wording re-checked 1 Dec 2026: the page now says 12 months (see "Deadline" above).
- Cut pass (same day, owner): "every line must fight for its place" and "don't go crazy on legal conditions". The
  guides keep only triggers, amounts and the conditions that decide a claim; niche caveats (cross-border carrier
  limit, 3-night hotel cap, special trains, EVO/Article citations in body text) and FAQ items that repeated the page
  were cut. Counts in `lib/compGuides.ts` (yes/no/steps/faq): zb 4/3/3/2, dt 2/4/3/1, ht 4/2/3/1, bc 4/2/3/1. Do not
  re-add small print; never state anything wrong.

## Live "What now?", per-train line, "Train cancelled" guide (3 Dec 2026)
- Why: Search Console (28 days to 1 Dec) is ~60% "<train> heute/live" searches: riders on or about to board that train.
  When it is late or cancelled they need what they may do now. Owner direction: calm, minimal text; one action line plus
  links visible, every rule in a closed `<details>` fold (the site's `.fold`), "if in doubt, show less".
- `components/WhatNow.tsx` (inside `LiveNow`, train pages only via `whatNow`): tier from DB's forecast at the train's last
  stop, else its departure delay: cancelled / last stop cancelled (tier `stop`: only riders going there are affected, so
  the line asks "Going to {to}?") / 20+ / 60+ / 120+; nothing below 20, nothing for FLX/WB. Visible: `wn.do.<tier>`;
  before departure or when cancelled, "Next trains to {to}" (up to 3 non-cancelled other DB trains, never FLX/WB, from ONE
  `/api/live/?from=&to=` request, the same URL and CDN entry as the route page's board, no refresh); the "Other trains"
  route link only when that list is empty or failed; one guide link (cancelled -> Train cancelled, 20 -> Train binding
  lifted, 60/120 -> Compensation page); the fold "Your rights" with the tier's rules (`wn.r.*`). When the block is on,
  LiveNow's own "Other trains / Claim" links are hidden. Visible lines at 390 px: 4-8 (e2e caps it at 8).
  Clicks: `TrackedLink` logs `/out/whatnow/<name>/<page>` (`alt`, `route`, `comp`, `guide-<id>`, `static-*`).
- `components/TrainRights.tsx` (server, every train page): one closed fold whose summary is the train's own statistic
  ("Compensation: 60+ min late on 6.3% of runs"); body = counts, the rule, three links. Hidden for FLX/WB, under 100
  measured runs, or under two 60+ runs. Data: `data/compensation.json` `trains` (`scripts/compensation.py`, below).
- Rules that decided the copy (research file `~/reports/zugmonitor-whatnow/rules.json`, sources read 3 Dec 2026):
  a cancellation ALONE triggers neither Art. 18 refund/rerouting nor money (both need 60+ min expected/actual at the
  ticket's destination); DB's FAQ lifts train binding on any cancellation; Art. 20 assistance (food, hotel) triggers on
  the SERVICE being 60+ min late or cancelled, so that line may follow the train's data while Art. 18/19 and the 20-min
  rule stay conditional on the rider's arrival ("Arriving 60+ min late? ..."); never "you get"/"you are owed"; the
  EUR 120 taxi only for scheduled arrival 0-5 h with 60+ expected or a cancelled last train (DB's BB 9.1.5 extends it to
  long-distance tickets); the 100-min self-booking is train/coach/bus only and kept at 60+.
- Per-train data: `compensation.py` writes `trains {"ICE 1541": [measured, n60, n120]}` for every long-distance train of
  the search index and refuses to write unless each train's measured runs and 15-minute share equal its search record
  (within half a decimal: the search record rounds half up). `tests/data/verify_monthly.py` recounts every train from
  its own ride table. The monthly job passes `--search <out>/search`; `trains` is a data-keyed map for the gate.
- Guide pages: hreflang pairs (`COMP_SLUG_PAIRS` in `lib/i18n.ts`) now come from `COMP_GUIDES`, so a new guide needs
  only its registry entry and strings (a hand-kept list had sent the new guide's hreflang to the parent page).
- Review rounds (3 Dec 2026, files in `~/reports/zugmonitor-whatnow/`): rights r1 5 must-fix (night taxi needs 60+ min;
  "another DB train", not any train; FlixTrain out of the next-trains list; a cancelled last stop is its own tier; the
  guide lead overstated a cancellation); German r1 20 findings, 3 wrong (the per-train fold sentences); rights r2 1
  must-fix ("ask staff first" in the night line); German r2 0 wrong, polish applied; round 3 (both) no must-fix.

## FlixTrain fold (5 Dec 2026, `/flixtrain/#compensation`)
- Written only from a rights research JSON of 5 Dec 2026 (kept outside the repo; same procedure as above): same EU
  rates (Art. 19), EUR 4 floor (FlixTrain T&Cs 15.3), claim with Flix within three months (Art. 28(2)), not DB, paid
  within one month of the claim, money on request (Art. 19(7)); DB tickets, BahnCard and Deutschlandticket not valid
  on FlixTrain (T&Cs 3.1.1); DB and FlixTrain tickets are separate contracts; that this also holds when both are booked
  together on bahn.de (sales from 7 Dec 2026) comes only from a DB spokesperson via dpa (25 Nov 2026), so the fold
  attributes it to DB and says the booking must tell you before you pay (Art. 12(3)-(6): otherwise a single-transaction
  booking carries missed-connection liability); self-rerouting after 100 min counted from the delayed or cancelled
  train or the missed connection (Art. 18(3)); Schlichtungsstelle Reise & Verkehr (no "e.V.", as elsewhere on the site).
- Links only to official pages from that research: flixtrain.com/passenger-rights, flixtrain.de/fahrgastrechte,
  flixtrain.com/terms-and-conditions, EUR-Lex. Never publish an e-mail address or postal address for claims (found only
  on a third-party site), the claim form's fields (help.flixtrain.com is JavaScript-rendered and unread), or whether
  Flix pays money or vouchers by default (official pages do not say; the fold only states the legal right to money).
- FLX train pages never link DB's compensation pages or form (static fold, live box, "What now?" excluded); they link
  the hub fold, which opens on arrival (`OpenOnHash`). `seo-check.py` checks every FLX page for this.
- Review round 1 (5 Dec 2026, files outside the repo): rights 7 must-fix (strike sentence ambiguous in EN; the 100
  minutes also from a missed connection; bahn.de claim attributed to DB with the pre-purchase condition; sources: T&Cs
  3.1.1, DB via dpa, flixtrain.de/fahrgastrechte in EN), German 2 must-fix for FlixTrain (strike sentence states the
  right outright; capital after the colon in the title), all applied with the notes (month anchored to the claim,
  "money instead of a voucher" as in DB copy, NBSP after "Art."). "money instead of a voucher" rests on Art. 19(7), not
  on Flix's pages, which do not say whether Flix pays vouchers by default.
- Review round 2 (5 Dec 2026, fresh readers on the rewritten strings, files outside the repo): rights and German both
  came back with no must-fix (ok to publish). Optional polish applied with identical meaning in both languages: r4 "you
  must be told so before you pay" / "darauf musst du vor dem Kauf hingewiesen werden" (closer to Art. 12(5), which
  speaks of the passenger being told, not of "the booking") and "not compensated as one through journey" / "nicht wie
  eine durchgehende Reise entschädigt"; sources "information from Deutsche Bahn to dpa" / "Auskunft der DB gegenüber
  der dpa" (no generic masculine); r3 DE "am Ziel" to mirror "arrive". Not taken up (optional, not required): spelling
  out that the two tickets may count as one if you were not told; Flix's silence as a second reason for the
  Schlichtungsstelle. The rights reviewer also flagged the "DB's own rule" label on FLX train pages (a metric, not a
  rights statement): FLX pages and the hub now label that bar "6+ min late" only. The polish wording is the
  reviewers' own, but nobody has read it in place yet: a short round 3 on only the changed strings (r3 DE, r4, r.src,
  and the non-rights `flx.trains`, `flx.trains.sub`, `seo.flx.desc`/`descLite`, the llms lite line) is cheap.


## Claim form page (6 Dec 2026, `/compensation/claim-form/`)
- Why: the owner asked for "one click and it gets filed" after a tweet about an assistant that spotted a 105-min delay
  and pointed to the claim. Filing for riders is out: DB has no claims API, online claims need the rider's own DB
  login, and claiming on someone's behalf is a legal service (RDG). So the page does everything up to the signature:
  it fills DB's own form in the browser, with the trip, delay and estimate worked out, and stores or sends nothing.
- Forms: DB's files, unchanged, from bahn.de/fahrgastrechte (read 6 Dec 2026):
  `https://cms.static-bahn.de/wmedia/redaktion/aushaenge/fahrgastrechte/Fahrgastrechte-Formular_deutsch-feb25-2.pdf`
  (sha256 4a30f9c7…) and `…/Fahrgastrechte-Formular_englisch_feb25-2.pdf` (sha256 3a7e8878…). 60 AcroForm fields,
  same names in both; radio options differ by language, so `lib/claimForm.ts` selects them by position. Text fields
  have comb max lengths (station 26, names 20, postcode 5, …): values are clipped, long foreign postcodes go in front
  of the town, and characters outside WinAnsi lose their accents (Helvetica). When DB publishes a new edition, rerun
  the field dump (pdf-lib `getForm().getFields()`), update the hashes in `tests/unit/claim-form.mjs`, and check the
  mapping.
- Data honesty: DB's Timetables API drops changes once a train has left a station, so there is no reliable actual
  arrival after the fact. The page takes it from the train page's live forecast (labelled with its time), from the
  last-7-days file (only at the train's last stop), or from the rider.
- Reviews (files in `~/reports/zugmonitor-claimform/`): German r1 18 findings (2 wrong: "Prognose um {time}" read as
  the arrival time; a bracketed hint with a capital and full stop), all applied; rights r1 9 must-fix, applied: enclose
  a COPY of season tickets/BahnCard (paper tickets: the original); online claims only for bahn.de/DB Navigator
  bookings; "did not travel" keeps "at the destination"; riders who changed trains must be able to enter their ticket's
  destination ("Another station"); no "under 60 min: nothing" line for season tickets (they can add up 20+ min
  delays); ", Germany" in the English address. Deutschlandticket belongs under "Zeitkarte" on DB's form.

## Claim form follow-ups (6 Dec 2026)
- Same-day actual arrival: Transitous (`/v6/stoptimes` + `/v6/trip`) keeps realtime for every past stop of a trip on
  the current service day (checked 6 Dec 2026: ICE 109 Hamburg-Altona -> Zürich still had actual times at Köln and
  Frankfurt hours later), and drops it by the next day (26 h and 50 h back: no realtime). `api/live.js ?claim=`
  geocodes the boarding station (exact `stationKey` match in the top 5), reads its board around the planned departure,
  matches the train number within 5 min, reads the trip and returns the actual arrival at the rider's stop (same key,
  or same planned minute and first 6 key letters, for "Frankfurt am Main Flughafen Fernbahnhof" vs "(Main)"). Only for
  departures in the last 20 h whose planned arrival has passed. The page sends only train, stations, date and planned
  times; the lead and meta description now say "your personal details" stay on the device / are not sent.
- Remember my details: opt-in, `localStorage` key `zm-claim-details`; never the trip, order number only for BahnCard
  100 / season tickets.
- Claim links: "Your trip" block (rider's stop 60+ late or a cancelled end), last-7-days strip (days 60+ late at the
  train's last stop or cancelled; not a day that ended elsewhere), and every compensation guide.
- Review (strings-r4/r5.tsv, review-r4/r5.json): r4 6 must-fix, all applied (remember hint listed less than is stored
  and said "BahnCard" for "BahnCard 100"; "today's live data" was wrong for trips dated yesterday; the last-7-days line
  read as an eligibility question, now states the fact about the train at its last stop; Transitous credit added);
  r5 0 must-fix, ok to publish.
