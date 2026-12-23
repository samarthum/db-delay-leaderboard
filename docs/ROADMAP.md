# Roadmap and ideas

Order agreed with the owner. Done items stay listed briefly so the history of decisions is clear.

## Done
0. Search and answer-engine optimisation (Nov 2026): structured data, llms.txt, crawler rules, keyword-first titles (`docs/notes/seo-aeo.md`); verified in Google Search Console and Bing Webmaster Tools, sitemap submitted and re-submitted after the 5,320-page expansion.
1. Route pages + share cards; route-pair coverage fixed.
2. "Will my connection work?" (Change trains), then live delay in it.
3. Compensation page (three legal review rounds), then the plain-language redesign with calculator (1 Nov 2026).
4. Live status: route board, train pages, search result cards, saved trains ("Your trains"), next-run line.
5. Mobile redesign v2 (phone-first, search sheet, sticky titles), average delay as the headline number everywhere.
6. Trains from abroad: real origin, route search from abroad, border stations live, departure abroad via Transitous.
7. Weekly refresh job for the abroad data. Repo made public under MIT.
8. Home redesign around "my train today" (1 Nov 2026, live on `main`): log in `docs/notes/home-redesign-log.md`.
9. Brand mark: front-view train mark (rebranded 4 Nov 2026 to calm windscreen + headlights) in the header, favicon, share cards, and web manifest icons.
10. Last 7 days per train on every train page and card, from piebro's raw files, refreshed daily by GitHub Actions
    (Nov 2026, live on `main`): `docs/notes/data-pipeline.md` ("Last 7 days"), log `docs/notes/last7-log.md`.
11. Monthly history refresh in GitHub Actions with independent verification and a sanity gate; route-direction fix;
   latest month on the search card; deterministic next-run test (Nov 2026, PR #5): `docs/notes/monthly-log.md`.
12. A run's last stop by planned time, not stop number, in the history, the 7-day block and every check; recompute
   mode for the monthly job (Nov 2026, PR #6): `docs/notes/monthly-log.md`.
13. Cross-border trains: stops abroad in search both ways, live and history at the stops a visitor picks, history
   abroad from the Netherlands (Rijden de Treinen) and Belgium (Infrabel) (Nov 2026, PR #8):
   `docs/notes/live-and-international.md`.
14. Static pages for all ~1,765 regular long-distance trains (`/train/[slug]` and `/de/zug/[slug]`), linked from every
   route timetable row and direct search navigation, with tightened live/average-delay SEO titles and Vercel Web
   Analytics (Nov 2026).
15. Monthly report cards (`/month/[slug]` and `/de/monat/[slug]`, EN + DE) with wide and 1080x1350 portrait share
   cards (`public/og/months/<YYYY-MM>/`), starting with frozen October 2026 (`data/months/2026-10.json`) and
   auto-frozen on every `monthly.yml` run via `scripts/freeze_month.py` (Nov 2026). Note: per-month 15+/6+ shares
   are not in `monthly.json` yet; add them in a future `compute.py` / `monthly.yml` pass if desired.
16. Static station hub pages for all 82 major route stations (`/station/[slug]` and `/de/bahnhof/[slug]`, EN + DE)
   with live long-distance departures board (`GET /api/live/?station=<name>` for the 74 live-covered hubs), average
   arrival delay, routes from/to the station, and Change trains links (Nov 2026).
17. Switzerland history abroad (`opentransportdata.swiss` Ist-Daten v2 streamed per month into `data/abroad-history.json`,
   independently verified in `verify_abroad_history.py`), real final-stop delay headlines for NL/BE/CH trains on
   train pages (removing the contradictory border-only disclaimer), and in-page foreign stop picking in `OwnStops`
   (Nov 2026).
18. Train & time UI redesign + copy de-bloat (Nov 2026): printed-timetable leg view for `Your trip` (`TripEnds.tsx`) with scannable
   per-stop averages, duration, expected arrival clock time, exact `live from` time (`api/live.js` `tripNow()` `next`),
   inline `Change stops` / `Full train` actions, and `Whole train` scope divider; usual departure–arrival schedule on
   train pages (`getTrainSchedule`); live-vs-usual comparison in `LiveNow`; inline departure-time picker (`?t=`) on
   route pages; carrying `?on=&off=` from route pages to train pages and preserving `?on=&off=` / `?t=` in bookmarks
   (`SaveButton`) and recents (`RememberPage`); stripped redundant explanatory subtext, methodology footers, and chart
   restatements across train, route, home, station, ranking, and monthly pages.
19. Security & edge protection (30 Nov 2026): upgraded Next.js `16.4.3` → `16.4.6` (clearing 7 advisories); added two
    Vercel Firewall edge rules on `/api/*` blocking the China Unicom `AS4837` / `Chrome/99` / JA4 scraper and crawlers
    ignoring `robots.txt` (`403`), plus a 30 req/min/IP rate limit (`429`) on `/api/live/`.
20. Cross-border destination consistency & `nextStart` fix (30 Nov 2026): fixed `api/live.js` `nextStart()` to prefer
    the primary timetable variant over stale earlier diversion variants (fixing 255 trains incl. `ICE 220` `07:34` vs
    `06:39`); extended `trainNow()`/`runFound()` to fetch live foreign final-stop arrivals from Transitous and keep the
    train live through foreign arrival; prevented `LastWeek` from showing a German border stop as the arrival on trains
    ending abroad; added nightly `scripts/abroad_last7.mjs` + `.github/workflows/abroad-last7.yml` + `copy-search.mjs`
    merge to populate real foreign destination 7-day data in `data/last7-abroad.json`.
21. SEO & GEO growth expansion (30 Nov 2026): de-orphaned all 685 unlinked long-distance train pages via `/trains/` &
    `/de/zuege/` plus station-to-train links across all 82 station hubs; added 143 curated cross-border static route
    pages (286 EN+DE URLs, e.g. `frankfurt-hbf-amsterdam-centraal`, `koeln-hbf-bruxelles-midi`, `frankfurt-hbf-zuerich-hb`);
    added `/months/` & `/de/monate/` monthly punctuality archive; upgraded `sitemap.xml` (`x-default`, `last7.asOf`
    freshness, 5,612 URLs); upgraded `llms.txt` / `llms-full.txt` and added German `/de/llms.txt`; added visible-matched
    `FAQPage` JSON-LD and tightened meta description on Compensation; added IndexNow key + `scripts/indexnow.mjs`;
    aligned GitHub repo homepage (`https://zugmonitor.de`), description, and topics.
22. Compensation guides (1 Dec 2026): four EN+DE passenger-rights guides (train binding lifted, Deutschland-Ticket,
    hotel/taxi after the last train, BahnCard 100 and season tickets), each with facts, yes/no lists, steps, FAQ and
    primary sources; two review rounds (rights accuracy + German) per `docs/notes/compensation.md`.
23. Answer-first Rankings and Recap (1 Dec 2026): terse linked answer as the Rankings lead, worst/best month on Recap, titles aimed at
    "unpünktlichster Zug Deutschlands" and "durchschnittliche Verspätung" (`docs/notes/seo-aeo.md`).
24. Share today's status (3 Dec 2026): while a train's run is live, the existing share icon on its page sends today's
    situation ("ICE 1541 today: 25 min late, expected in Berlin Südkreuz at 06:26 instead of 06:01.") with the plain page
    link, for the person picking someone up; counted as `/out/share-live/` pageviews (`docs/notes/live-status.md`).
    Open: the same message from the "Your trip" view (`?on=&off=`, `TripEnds`), which still shares the train's record.

24. "What now?" on train pages (3 Dec 2026): when DB reports a train cancelled or 20+ min late, the live box adds one
    action line, the next trains between the same stations, one guide link and the rules in a closed fold; a static
    per-train fold with how often it ran 60+/120+ min late (new `trains` field in `data/compensation.json`); a new
    "Train cancelled" / "Zug ausgefallen" guide. Rights research + review rounds per `docs/notes/compensation.md`.
25. Deutschlandticket pages (5 Dec 2026, branch `deutschlandticket-pages`): hub `/deutschlandticket/`, the IC/ICE
    sections with every tracked train number at `/deutschlandticket/ice-ic/`, and a line on the train pages where the
    ticket counts. Picked from the "Beyond delays" research (D-Ticket searches ~165k/month; the open gap is "which
    ICE/IC trains", cancel/buy terms are owned by sellers). No affiliate: DB's Awin programme excludes the D-Ticket
    and TicketPlus+ pays about €1 per new customer. Research, sources and review rounds: `docs/notes/deutschlandticket.md`.
26. FlixTrain hub (built 5 Dec 2026, full view live on main 6 Dec 2026): `/flixtrain/` + `/de/flixtrain/` with
    FlixTrain against DB's ICE and IC (average delay, 15+ and 6+ bars, 60+ and cancellations, monthly chart from
    `data/types.json`), every FLX train, and a closed "Compensation from FlixTrain" fold (claim with Flix, not DB);
    FLX train pages carry the brand and point to that fold, also from the live box; search "flixtrain"/"flix" opens it;
    in the phone Menu and footer next to the Deutschlandticket. Rights + German review round 2 (5 Dec 2026) and round-3
    DE spot-check (6 Dec 2026): no must-fix, polish applied. Full view, FLX train pages, search and gates
    browser-verified at 320/390/1280 px (`tests/e2e/flixtrain.mjs`). Own share card from the same figures as the page.
    Later: a FlixTrain route view if FLX-only route figures are ever computed.

27. Commuter allowance pages (6 Dec 2026, live on main): hub `/commuter-allowance/` with a calculator and 125
    town-pair pages (shortest road distance, allowance, Deutschlandticket vs allowance, delay at both stations).
    Mid-tail and town-pair searches; head terms belong to the tax sites. Notes: `docs/notes/commuter-allowance.md`.

28. Claim form page (Dec 2026): `/compensation/claim-form/` and `/de/entschaedigung/fahrgastrechte-formular/` fill
    DB's own Fahrgastrechte-Formular in the browser (trip from the train's stops, actual arrival from the live forecast,
    today's Transitous realtime at any stop, or the last-7-days file, delay and 25%/50% estimate), saved as a PDF to
    sign and post; personal details never sent, opt-in "remember my details" in the browser. Linked from "What now?",
    the "Your trip" block, the last-7-days strip (late/cancelled days), the per-train fold, the Compensation page and
    every guide. Next if it gets used (`/out/claimform/*`, `/out/whatnow/*claimform/*`): the post-trip "your train
    was 60+ late, claim now" email once the alerts waitlist is live (Next 2). Dropped: ticket PDF import (owner, 6 Dec
    2026: uploading a PDF is more work than typing the train; paper-form riders rarely have one).
29. Incoming train (9 Dec 2026): before a train leaves its first stop, the live box and "Your trip" name the train
    it usually comes in as, with that train's live arrival, and when it is late enough to hold this one, the usual
    turnaround and the departure to expect ("Usually comes in as ICE 128 from Frankfurt (Main) Hbf: 24 min late").
    No open data says which set runs which train, so the pairs come from delay history (`scripts/inbound.py`,
    `docs/notes/live-status.md`): 102 trains, 6 from Amsterdam. Next: run it with every month-add (not in the
    monthly job yet, like `live_trains.py`); Brussels and Swiss stations from Infrabel/CH data; the route board.

- Retired pages (7 Dec 2026): Search Console reported 536 sitemap addresses as not found after the 2 Dec refresh
   dropped them (and a few Nov ones). They now stay as noindex pages with a search box (`docs/notes/seo-aeo.md`).
   Open decision: busy routes just under the 4,000-trip line (Berlin Hbf - Kassel had 4,594 the month before) drop in
   and out of the build; a lower or sticky threshold would keep them (owner to decide).

## Earlier train comparison and search follow-up (22 December 2026)

- Published a weekday 10:00 comparison, method and downloadable counts within the interactive
  earlier-train planner. Check which route directions draw searches before expanding the study.
  Keep a single canonical page per language. The deadline and station choices stay in the fragment.
- At the 30 December review, compare visibility across both original ICE groups, routes and the site.
  Allow for reporting lag and check when Google last crawled a sample before crediting a title change.
  Recheck the page indexing report after it covers 20 December. Keep analytics outside this public repo.
- Compare eligible alert panels with attempts, permission outcomes, activations and direct returns.
  Confirm the actual phone experience on iOS and Android before changing the opt-in flow further.

## Train history and mobile speed (17 December 2026)

- Restored weekly history with complete timetable evidence, exported the week in both
  languages, brought the live request forward and moved setup under the live departure.
  The commute planner includes its first historical example in the HTML.
- Watch the next scheduled archive checks. Missing upstream hours can still leave gaps.
  Keep the live ICE split unchanged through 29 December. Record the 17 December
  speed and history change for both groups. Separate mobile and desktop, German
  and English, and compare the same train URLs across periods. Track setup, confirmed
  activation and notification returns separately. A short lab test cannot show a ranking
  change or measure how long every rider waits.

## Daily commutes (15 December 2026)

Shipped My commute in both languages with separate outbound and return plans, station arrival
deadlines, time to reach the platform, a historical example and a live backup where one fits.
Home switches to the next saved deadline. Plans stay in the browser unless the rider opts in
to checks for that direction. Recurring push now checks the usual departure for a cancelled
stop or a forecast past the deadline and suggests a reachable backup. It expires after 28 days.

Also shipped a shorter mobile experience for home, trains, routes and both alert flows.
Next, review aggregate push opens and queue usage. Keep routes, times and selected days
out of analytics. Check actual iOS and Android delivery under battery restrictions.

## Alert discovery (15 December 2026)

- The bell opens setup, with links to the train-alert finder on train, directory, station, home
  and change pages. A saved departure supports one-tap setup. See `docs/notes/alerts.md`.
- Compare 16–29 December to 1–14 December for organic train traffic, omitting release day and
  excluding `/out/` counters. Keep the 15 December live ICE split fixed through the review.
  Compare the change in each group's Google clicks, impressions, CTR and position by device.
  Check return visits via `push-open` and `push-focus` alongside setup and activation counts.
  New tabs with previous journeys alone do not measure push effectiveness.
  Separate holiday and timetable changes from the effect of this release. Check both new landing
  pages in Search Console. IndexNow receipt does not establish inclusion or traffic growth.

## Departure alerts (15 December 2026)

- A live train page offers opt-in push at the origin or a selected DB boarding stop. A single
  notification combines simultaneous delay and platform changes. A tap opens the original segment.
- Verify delivery with the screen locked on Android and an iOS Home Screen install. Review DB and
  queue usage before considering recurring alerts, multiple journeys or foreign boarding stops.

## Connection warnings (15 December 2026)

- Optional Web Push continues the watch after all site tabs close. One dated connection per browser.
  Test the deployed registration after any server dependency change. Validate on a locked Android phone and on an iOS Home Screen install. Track queue and function
  usage before extending to multiple journeys or faster checks.
  A warning shows the next suitable train when available. It expires with the dated live window.
- Routine verified releases now have standing approval. Follow `docs/RULES.md` and verify production.

## Live alternatives (15 December 2026)

- Added direct replacement departures to the selected connection when the forecast leaves too little
  time to walk or the onward train is cancelled. Saved connections open the same result.
- On a phone, check the selected destination, change the walking time, then open a replacement train.
  Future coverage work could include regional departures. Verify the stop data and API budget first.

## Arrive by and transfer comparison (15 December 2026)

- Arrive by compares scheduled direct trains against a rider's deadline. Exact times, weekday groups,
  cancellations, coverage checks and links to the train page keep the comparison specific to the journey.
- Next check on a phone: open a route, set an arrival deadline just after midnight, switch day groups,
  view the exact train and use Back. Send a shared link to a second device and confirm the same selection.
- Compare organic search clicks to the two planners and their linking routes by language after two full
  weeks, accounting for the new timetable and holidays. IndexNow acceptance alone cannot show traffic lift.
- Next product experiment: match historical options to a travel date using the current timetable. Keep
  predictions separate and show a dated service only when the stops and times can be verified.

- Added a bilingual comparison with downloadable counts, a share graphic, and links to the station guide.
  It updates with the monthly window. Exact train pairs and live forecasts stay in the change tool.
- After publication, inspect search impressions, clicks and new referring domains for the comparison.
  Compare full weeks with the same weekdays and separate the holidays and timetable change. Use the
  existing analytics. No additional event collection, paid promotion or outreach is enabled.
- Investigate German train-number searches first. Split mobile and desktop, then check impressions,
  position and click-through rate separately before changing train titles. Test a subset against similar
  unchanged pages. Check for changes in train service and retired numbers.

## Repeat visits and organic discovery (13 December 2026)

- A rider can save a change from the answer, check it from home, open it from the search sheet
  and remove it from home. Forecasts are fetched again on return. No new analytics or notification service.
- Train and station pages link both ways. A local number filter covers the entire station list.
  The static export has 10,017 station-to-train links per language, up from 996.
- Measure 14–27 December against 30 November–13 December. Compare Google clicks, impressions and position
  for train and station pages in Search Console. Separate train pages newly linked from stations from
  those already linked. Check home and change pageviews and live shares per 1,000 train views. Daily
  visitor counts cannot identify returning riders. Christmas travel and the December timetable change
  both affect comparisons. Check again in January before drawing conclusions.

## Individual train check (12 December 2026)

- Both languages show today's times first, separate live readings from history,
  and keep a rider's stops through save, share, language changes and browser navigation. The optional
  domestic timetable checks the run against DB. Search uses Berlin time and excludes unopenable train rows.
- Added a connection check from the chosen arrival stop. The train and station are prefilled. The selected
  pair now opens on the forecast, with a share link for the exact change. Train links load one number group.
  The historical comparison uses the existing delay bins and the rider's walking allowance. A live check
  exposed a singular count in English. The comparison now reports successful days out of measured days.
- Choosing two stops switches the seven-day history to the rider’s trip. Only matching DB records on
  a single service day count. Missing days, cancelled stops and a partial week remain visible.
- After release, compare train-page visits, live shares per 1,000 train visits and returning visitors against
  the preceding two weeks with the same weekdays. Check for holiday effects and changes in search impressions.
  No new tracking was added. A local build cannot establish a traffic lift.
- Next usability check on a phone: board in Hannover, get off in Dortmund after midnight, share with a person
  meeting the train, then reopen from home. Test a platform change and loss of signal. On ICE 787 pick
  Hamburg Dammtor to Hannover Hbf, choose ICE 545, switch to a six-minute walk and open the shared link.
- Still open: matching international stop boards and weekly records for foreign stops, and
  showing how often the domestic feed yields a complete timetable.

### 22 December 2026

- Daily domestic plans, the two Berlin Hbf boards, dated stop lists, returning trains and
  arrival targets are included in this release. See `docs/notes/data-pipeline.md` for the
  three-date inclusion rule and independent verification. The history view and incoming-train
  lookup distinguish boarding-only stops from the actual first station. Both ends of the journey
  retain a history row even without a departure measurement.

## Next (owner picks the order)
- Compare named train searches, last crawl dates, canonical selections and indexed coverage on
  30 December. Check the refreshed service cohort separately. Keep Search Console exports private.
- Extend the verified timetable to trains crossing the border when both ends can be checked.
  Investigate incomplete archives before lowering the current three-date rule.
1. **Europe league.** Compare punctuality across countries. Needs each country's open data, licence checks per source,
   and for some (NL, CH, AT) free accounts that only the owner can create. Biggest job; start with a source survey.
2. **Email notifications** remain separate from one-trip and commute Web Push.
   The delay-alert waitlist uses Buttondown's hosted confirmation flow (`docs/notes/alerts.md`). When alerts are
   ready, email confirmed subscribers once. Design a separate opt-in for recurring email alerts or post-trip claim
   reminders, with an explicit date and destination stop. Close and clear the launch list when that rollout ends.

## Data gaps found by the home redesign (story: "how has my train been doing lately?")
- ~~Last 7 days per train~~: done (item 9), from piebro's raw files (updated every 6 h), not the stopped collector.
  Selected stops now load separately. See the individual train check above.
- ~~Latest month on the search result card~~: done & live (Nov 2026, PR #5): search record field 17 (`s-*.json`) is populated (`2026-08`..`2026-10`) and verified by `verify_monthly.py`.
- ~~Route lists include trains running the other way~~: fixed in `scripts/routes.py`, committed `data/routes.json` has 0 backward rows, and the temporary `runsThisWay` filter was removed.
- ~~A run's last stop by planned time~~: done (Nov 2026, owner's yes; PR #6): every first/last and previous/next stop is
  picked by planned time, then stop number; a station listed twice at the same planned times counts once. Published by
  a recompute of the same window (`monthly.yml`, input `recompute`): `docs/notes/monthly-log.md`. **Left:**
  `stations.json` still counts a station listed twice in a run twice (arrivals per station id over all rows; small).
- **Station view by time**: the station list only has trains that start or end there, by delay. A time-sorted list of
  every train calling there needs per-station times in the typeahead data (they exist in `stops.json`).

## Ideas left from the home redesign critique (owner to pick)
- ~~A starred route remembers the time it was starred with (`?t=`), so home shows "your 08:14" instead of the next train.~~ (done, item 18)
- Same-slot rows on route pages ("06:53 ICE 2479 / 1925 / 2285, few trips") merged into one row.
- "Save to home" in words on train and route pages too (the card has it).
- One rounding for a train's average (big figure whole minutes, lists one decimal today).
- German placeholder with a route example once the box is wider, or a shorter wording that fits 320 px.

## Cross-border follow-ups (Nov 2026)
- ~~History abroad for Switzerland~~: done (item 17, `opentransportdata.swiss` Ist-Daten v2 monthly zips extracted to
  ~3.5 MB/month long-distance slices and cached in `monthly.yml` via `actions/cache`). Austria: find the download links
  of ÖBB's weekly train-run CSVs on data.oebb.at (licence to check).
- A German stop where the train starts (München for RJ to Wien, Frankfurt for ICE to Amsterdam) has no history figure:
  add departure figures for starting stops to `scripts/stops.py` (pipeline change, verifier and gate too).
- Stops abroad of trains not running in the two days after the weekly run are missing until a later run sees them.

## Smaller ideas and open decisions
- Delete or redirect `/more/` (unlinked).
- ~~Voice search: decide whether to fix or remove~~: removed (switched off, unused).
- ~~Live: compare today's delay with the usual ("+12 now; usually +7 at this point").~~ (done in `LiveNow`, item 18)
- Fill the remaining trains from abroad faster (run `scripts/foreign_origins.mjs` on a weekday and a weekend day).
- History refreshes monthly and qualifying domestic schedules refresh daily. The monthly fallback
  still needs a manual rebuild for uncovered and international trains. Check border anchors before automating it.
  `live_trains.py --since/--min-runs` (Dec 2026) is for that rebuild after the 13 Dec timetable change; owner to pick
  early January (13-31 Dec, `--min-runs 2`) or early February (13 Dec-31 Jan).
- Check the Free-plan terms of the DB API Marketplace for public use.
- "What now?" on the leg view (`TripEnds.tsx`, `?on=&off=`): not built; there the rider's own stops are known, so the
  tier could use the delay at their stop. Also on the search result card (regional trains): not built.
- Rebuild the older test suites that were lost (live-unit with a DB mock, share-image size, voice) into `tests/`.
- Custom domain (`NEXT_PUBLIC_SITE_URL`, see README).
- GitHub Actions warn that the workflows' actions (checkout, setup-python, setup-node, upload-artifact) still run on
  the deprecated Node 20: bump them to their Node 24 majors in `last7.yml`, `monthly.yml` and `abroad.yml`.

## Revenue (Dec 2026)
- Deutschlandticket: no worthwhile referral found (DB Awin 14964 excludes it; TicketPlus+ about €1 per new customer). A direct deal with a seller (they get €2.72 per ticket sold, likely €2.99 from 2027) is the only route; the owner would ask.
- Commuter allowance: a tax-software referral fits (WISO Steuer via Awin 17387, smartsteuer via Awin 15043); the owner applies, and first checks the Transitous non-commercial condition. Then one `rel="sponsored"` line under the calculator.
- Route pages link to bahn.de's journey search (`lib/booking.ts`). Next: an affiliate programme (Trainline / Omio / DB via Awin; the owner applies), then swap the URL and use `rel="sponsored"`.
- Train pages for live trains lead with "today" in title and description (searches are "ICE 614 heute").
- Delay alerts by email (a list we own): Buttondown waitlist, see Next item 2. Display ads not worth it at ~200 visitors/day.
