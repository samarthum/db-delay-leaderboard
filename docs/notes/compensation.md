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
- Deadline conflict: Regulation says complaints within 3 months; DB currently accepts ~12 months "until further notice"; its conditions time-bar claims one year after ticket validity. Publish both and say "claim soon".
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
- Open: bahn.de now says claims must be filed within 12 months while the conditions time-bar one year after ticket
  validity; the main page's 3-month vs ~12-month wording should be re-checked against that.
- Cut pass (same day, owner): "every line must fight for its place" and "don't go crazy on legal conditions". The
  guides keep only triggers, amounts and the conditions that decide a claim; niche caveats (cross-border carrier
  limit, 3-night hotel cap, special trains, EVO/Article citations in body text) and FAQ items that repeated the page
  were cut. Counts in `lib/compGuides.ts` (yes/no/steps/faq): zb 4/3/3/2, dt 2/4/3/1, ht 4/2/3/1, bc 4/2/3/1. Do not
  re-add small print; never state anything wrong.
