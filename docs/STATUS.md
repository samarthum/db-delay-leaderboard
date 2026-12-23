# Zugmonitor: status and hand-over

Last updated 22 December 2026. Start here if you (or an AI coding agent) are picking the project up on a new
machine. Read this, then `docs/ROADMAP.md`, `docs/RULES.md` and, before touching a topic, its file in `docs/notes/`.

## What it is
Zugmonitor (formerly German Punctuality): the place to check your train. A mobile-first site with today's delay as
Deutsche Bahn reports it and how late each train has run before, in English and German.
History from open data (12 full months, `2025-12` to `2026-11`), live status from DB's own API, cross-border trains via Transitous.

- Live: https://zugmonitor.de (Vercel project `german-punctuality`, deploys every push to `main`). The project's own address `german-punctuality.vercel.app` cannot be removed, so `vercel.json` redirects it (308, every path) to zugmonitor.de; preview deployments are unaffected.
  Canonical domain: https://zugmonitor.de (apex; www redirects to it). Canonical URLs, the sitemap, `llms.txt`, and share cards all derive from it.
- Repo: https://github.com/samarthum/db-delay-leaderboard (public, MIT; data keeps its source licences, see README).
- Stack: Next.js 16.4.6 static export (`out/`), React 19, TypeScript; Vercel Functions for live data, warnings and the disabled legacy signup endpoint,
  protected by Vercel Firewall rules on `/api/*`; data built offline with Python + DuckDB from monthly Parquet files; share images drawn at build time with satori + resvg + sharp (`scripts/og.mjs`).
- Owner: Samarth. He reviews outcomes, not copy: expert reviewers (AI subagents or humans) review copy, German and
  legal text. Verified releases have standing approval (see `docs/RULES.md`).

## Updated domestic timetables (22 December 2026)

- The 15–21 December service week gives 658 recurring domestic plans and 7,188 passenger stops.
  The train header, stops, picker, search, live lookup and departure warnings share the same dated plan.
  Use the date on the page to distinguish it from the current DB check. Upcoming times inferred from
  previous service are estimates. Before departure the dated DB path can supply the next scheduled stop.
- The release adds 90 train numbers in both languages, including 17 returning from the retired list.
  They show the dated route, stops, recent runs when available and live checks without a made-up yearly average.
  The annual statistics for existing trains stay on their original window.
- On the train page an arrival target compares the rider's local calendar date and time in Germany with
  the arrival estimate at the destination or chosen stop. The target stays on the device. Missing forecasts
  never count as zero delay. Check with `node tests/e2e/service-plans.mjs`.
- Daily workflow and safety limits in `docs/notes/data-pipeline.md`. Both Berlin Hbf boards now feed
  the live API. A boarding-only stop within the route is never labelled as the origin or used for an
  incoming-train lookup. Keep both history rows and mark a missing departure measurement explicitly.
  Run `node tests/unit/service-plans.mjs` to test moves between boards and duplicate events.

## Earlier trains and alert setup (22 December 2026)

- `/earlier-train/` and `/de/frueherer-zug/` compare two departures on the same recorded dates.
  Start from Arrive by or one of 713 route directions. The first example compares Dortmund Hbf
  to Frankfurt Flughafen by 10:00 on weekdays. The study at `#study` and `/earlier-train.csv`
  covers 434 directions. The counts come from the same deadline calculation as the planner.
- The 12-month archive contains 19,857 pairs. The separate per-route files under
  `/earlier-data/` load only in this comparison. Normal train and commute pages do not load them.
  See `docs/notes/data-pipeline.md` and the unit and e2e suites named `earlier-train.mjs`.
- Departure setup labels the scheduled time and allows a stop change before activation.
  A blocked permission, a dismissed prompt and an activation failure have separate states.
  For the new counters see `docs/notes/alerts.md`. The two ICE title groups remain fixed.
  Search Console reports and the 30 December replay stay private.

## Train history and first load (17 December 2026)

The week ending 16 December covers 1,322 train numbers. Of 3,023 usable train-days,
921 were recovered by checking complete stop sequences despite 52 missing archive hours.
An independent review matched all 9,557 stops on the recovered runs. Five of seven
days meet the coverage threshold. The coverage and freshness checks still apply to
every scheduled refresh.

The static train HTML includes the dated week where available. A direct visit can
start the live request before React loads. The detailed timetable takes over the same
request. With a stop pair the page waits for validation. A departure eligible for
alerts has setup beside the scheduled time under the live reading. The commute planner
exports a historical weekday example and checks the actual date on the device.
See `docs/notes/data-pipeline.md`, `live-status.md` and `seo-aeo.md` in the same folder.
Run `node tests/e2e/train-first-paint.mjs` after the build with the test server running.

## My commute (15 December 2026)

`/de/pendeln/` and `/commute/` plan direct long-distance trips by the time you need to reach
the destination station. Choose arrival days and allow time to get to the platform and board.
The browser can remember an outbound and a return plan. Home shows the next deadline.
The current data covers 680 directions, 630 with a supported reverse direction. Both ends
need live boards and the route needs Arrive by history.

Earlier than five hours before arrival, the card shows a past example. Inside five hours it
checks the next two hours of departures while open. A later backup must still meet the deadline.
Saving alone never enables notifications. Open Commute alerts on a saved direction and
enter the scheduled departure for up to 28 days of background checks. Each direction has
its own stop control. A push confirmation follows activation. See `docs/notes/alerts.md`,
`docs/notes/live-status.md` and
`docs/notes/product-and-ui.md`. Run `node tests/unit/commute-plan.mjs` and
`node tests/e2e/commute-plan.mjs` plus both `commute-alerts.mjs` suites and the Arrive by and recovery tests.

The mobile cleanup puts home shortcuts on one row, removes repeated date ranges, shortens
delay labels and keeps alert explanations and the email waitlist in closed disclosures.

## Train search test (15 December 2026)

The live ICE search test changes titles and descriptions on 361 train numbers in both languages.
The other 353 eligible numbers keep the previous wording. All passengers and crawlers see the
same static page per URL. See `docs/notes/seo-aeo.md` for the split and how to run the private
traffic report. No visitor assignment, new URL or redirect.

## Finding and measuring alerts (15 December 2026)

- `/de/zugalarm/` and `/train-alerts/` search the long-distance directory. The result lands on
  the train page with `#train-alert` open. The train bell opens that same panel even when the
  email waitlist is disabled. A rider can select a later boarding stop before enabling push.
- Eligible saved departures on home have a one-tap action. No automatic enrolment. Existing
  permission and production checks apply. The email form remains a separate waitlist.
- Vercel Web Analytics records fixed paths under `/out/alerts/`. Exclude `/out/` from
  content views. Push opens and refocused tabs are separate from new tabs with prior journeys.
  The counters measure actions and cannot identify unique returning riders.
  See `docs/notes/alerts.md` for definitions and `docs/notes/seo-aeo.md` for submission.

## Train departure alerts (15 December 2026)

Open Departure alerts below a live departure on a train page. Choosing boarding and destination
stops uses that segment's DB departure. The rider opts in for that station, date and time. Alerts
cover delays from five minutes, a platform change and a cancelled departure. Each browser can
watch a single train or connection. The global banner links back and can stop the watch.
This shares the existing push setup, queue and limits. See `docs/notes/alerts.md`.

## Connection warnings (15 December 2026)

On a live pair, open the warning controls to confirm the dated journey and destination. Start saves
the pair and watches it in this tab. The optional push checkbox starts a server watch that survives
closing the tab. One dated connection per browser, about every two minutes for up to five hours.
iPhone and iPad require a Home Screen install. Removing the saved pair stops warnings. Stopping
warnings alone keeps the pair. Production needs `PUSH_PRIVATE_KEY`, DB credentials and a published
privacy notice. Load the ESM sender via dynamic import in Vercel Functions. See `docs/notes/alerts.md` for free-tier limits, tests and shutdown.

## Alternatives for a tight change (15 December 2026)

On `/de/umsteigen/` and `/change/`, a confirmed incoming train and a cancelled or too-tight
onward departure trigger a search for up to three other direct long-distance departures in the next
two hours. The last supported planned stop is selected initially. Riders can choose an earlier one.
The results respect the selected walking time. A link to bahn.de opens a search for the station pair.
See `docs/notes/change-trains.md` for the live data limits.

## Arrive by (15 December 2026)

`/arrive-by/` and `/de/ankunftszeit/` compare past direct trains due to arrive in the three hours up to a
chosen time. The controls select a station pair, arrival time and planned arrival day group. Choose latest
departure or highest share first. The route links set the stations. Sharing and switching languages keep
the time, group and order. The default example is Hamburg Hbf to Berlin Hbf by 09:00.

Initial coverage is 733 domestic routes and 19,501 exact timetables. Berlin Hbf to Köln Hbf has no
qualifying timetable in this window. These are historical examples. Verify current service separately,
especially around timetable changes. See `docs/notes/data-pipeline.md` for sampling and verification.

## Transfer-time comparison (published 15 December 2026)

The comparison at `/de/umstiegszeit/` and `/transfer-times/` starts at ten scheduled minutes.
Sort by station or by the share with at least two or six minutes left. A station opens the relevant
all-day result in the change tool without replacing a saved time or time of day. The method fold links
to `/transfer-times.csv` with aggregate counts for all five intervals. The portrait and link preview
always show ten minutes. See `docs/notes/change-trains.md` for sampling and verification.

## Saved connections and station links (13 December 2026)

A star on a completed change saves the two train numbers and station in the current language.
Home reloads the usual times from the incoming train's timetable group and checks the pair in the
same live window as Change trains. The walking preference stays on this device. Manage on home removes
trains, routes or changes. The limit stays eight per language. A ninth save leaves all eight intact.
A saved route with a time only shows a forecast at that time. A failed refresh clears the forecast.

Each station's first 12 trains keep their route and average. The other numbers are in a closed list.
Filtering by number searches both. Train pages link back to station hubs in the usual timetable or
the alphabetical list of past stops. See `docs/notes/seo-aeo.md` for coverage and fallback rules.

## Individual train check (12 December 2026)

The first screen shows today's departure and arrival with the planned time below each changed time.
A domestic run with a matching timetable can expand to show intermediate stops. The next stop follows
the timetable. There is no GPS position. Riders can pick their own stops on domestic and international
train pages, save them and share that trip. The picker shows usual times and labels overnight arrivals.
A selected trip keeps the full train's history separate. Weeks with gaps, stale data or fewer than four
measured arrivals keep the summary visible and put the daily table behind a disclosure.

Choosing stops switches the seven-day table to departures at boarding and arrivals at the chosen destination.
The summary uses matching service days, with counts for delays of at least 6 and 15 minutes. A missing
pair stays unknown. Only stops in DB's weekly records qualify. Whole-train history and its international
endpoint supplements are still available by switching back to the full train.

The train page includes only its own stops. Route search filters the archive to current train numbers.
See `docs/notes/live-status.md` for matching rules, limits and tests.

### Checking a connection from a train

A trip with measured transfers at its arrival station opens Change trains with the incoming train and
station selected. A whole train opens with its number selected. The answer shows the available time,
both platform readings and a 2 or 6 minute walking allowance. The historical comparison stays separate.
A shared link carries the train pair and station. The recipient gets a fresh check and their own walking
allowance. The comparison gives the number of successful days out of the measured days.
See `docs/notes/change-trains.md` for the data limits.

## What is live (all on `main`)
| Area | What the visitor gets | Code |
| --- | --- | --- |
| Home | Built around "my train today" (redesign 1 Nov 2026, `docs/notes/home-redesign-log.md`): headline, one-line lead, the search box, then "Your trains" (starred; train legs with `?on=&off=` fetch live times for those exact stops, routes keep `?t=`) and "Looked up lately" (deduped by path) with today's live departure and arrival (named stops), a starred route's next train, the usual delay read from current data; then the network average and the most delayed routes | `components/pages/HomePage.tsx`, `YourTrains.tsx` |
| Search | Full-screen sheet on phones (starred trains and recent pages first); trains (number), routes ("8:14 Köln to Berlin" offers the train closest to that time first, then the route; without an explicit time, hides already-departed trains relative to local time with a 15-min grace buffer and an "Earlier trains" button that reveals 4 earlier trains per click), stations (with "Where are you going from X?"), "flixtrain" / "flix" and the words added to it ("flixtrain pünktlich", "zu spät", "fahrgastrechte", "zugausfälle", "entschädigung bei flixtrain", "live", and a year only next to such a word, "flixtrain pünktlichkeit 2026"; "flixtrain 2026" alone could be a train number: the FlixTrain hub, also offered while the next word is typed); lands on the page when one exists; suggestion figures labelled "average delay" | `components/search/*`, `lib/routeSearch.ts`, `lib/upcomingWindow.ts`, `lib/searchCore.ts` |
| Route pages (734 domestic + 142 cross-border) | Domestic routes: average delay, % 15+ and DB's 6-min rule, trains on the route with each train's average (linking straight to `/train/[slug]/?on=...&off=...` on client; after hydration in departure order, hides already-departed trains relative to local time or `?t=` with a 15-min grace buffer and an "Earlier trains" button revealing 6 at a time while keeping full static HTML for SEO), inline departure-time picker (`?t=HH:MM`; `components/TimePicker.tsx`: a field styled like the segmented control that opens the route's real departures grouped by hour like a printed station timetable, as a popover on desktop and a bottom sheet under 600 px; Esc and outside tap close it; one picker at a time: above the list, or in the "Closest to" block while `?t=` is set, with `Show all` to clear), live "next trains" board, a "Tickets on bahn.de" button under the train list (journey search pre-filled by EVA id, `lib/booking.ts`; 725 of 734 routes; swap for an affiliate link once one is approved; clicks are logged as virtual pageviews under `/out/bahn/<page path>` by `OutLink` in `components/TrainList.tsx`, since Vercel Hobby has no custom events), share picture; opened with a time (`?t=08:14`) the closest trains come first with the nearest marked and its live state; starring preserves `?t=`. Cross-border routes (142 curated corridors between major German hubs and 15 European hubs, e.g. `frankfurt-hbf-amsterdam-centraal`, `koeln-hbf-bruxelles-midi`, `frankfurt-hbf-zuerich-hb`): real arrival delay from DB or NL/BE/CH archives, direct train table with usual times (upcoming-first after hydration with progressive "Earlier trains", 4 per click), and reverse-direction links | `components/pages/RoutePage.tsx`, `lib/crossBorderRoutes.ts`, `lib/upcomingWindow.ts`, `TrainList.tsx`, `scripts/routes.py` |
| Station pages (83) | Average arrival delay across all trains (long-distance and regional, merging multi-row hubs), live long-distance departures board (`GET /api/live/?station=<name>`, for the 74 live-covered stations), direct long-distance routes from and to the station, cross-border routes via the station, long-distance train directory with number filter, and link to Change trains (`/station/[slug]` & `/de/bahnhof/[slug]`) | `components/pages/StationPage.tsx`, `LiveBoard.tsx`, `lib/stations.ts` |
| Train pages (1,661) + `/trains/` directory + search result card (unranked regional) | Every regular long-distance train has its own static `/train/[slug]` and `/de/zug/[slug]` page (49 ranked with full monthly/stop charts + dedicated share cards; 1,522 built from search shards and 90 from verified service plans), all linked from `/trains/` (`/de/zuege/`) and station hubs (0 orphan pages). Live box first (`LiveNow` or `TripEnds` when `?on=&off=` is set): departure at first and arrival at last station with live times (delay, live-vs-usual comparison, platform change, cancellation; "no delay reported" in grey, never "on time"), departure abroad for trains from abroad, before the first stop the train it usually comes in as with its live arrival and, when that holds this one, the departure to expect (`Inbound.tsx`, `data/inbound.json`), "next run" + `live from` outside the window; usual departure–arrival timetable when consistent across variants. When DB reports the train cancelled or 20+ min late, a "What now?" block sits inside the live box (`WhatNow.tsx`): one action line for the tier (cancelled / 20+ / 60+ / 120+, conditional on the rider's own arrival), the next trains between the same two stations before departure (one CDN-cached `/api/live/?from=&to=` request), then a closed "Your rights" fold holding the rules and the guide link (the "usual delay" comparison and the "whole run cancelled" sentence are hidden or gone, to keep the box quiet); clicks log `/out/whatnow/...` virtual pageviews; not for FlixTrain/WESTbahn. When DB reports the arrival cancelled, the box's claim link goes to DB's guide for DB trains, to the hub's Flix fold for FlixTrain, and is left out for WESTbahn (Dec 2026; before, WESTbahn got DB's compensation link there). On FLX pages the figure's 6-minute bar reads "6+ min late" only, not "DB's own rule" (also on FLX share cards). Then 12-month delay summary, latest month, weekday breakdown, "Getting on or off at another stop?" stop picker (`OwnStops`, stays in-place on train page), "The last 7 days" strip (`LastWeek`, refreshed daily), and a static closed fold "Compensation: 60+ min late on X% of runs" with this train's 60+/120+ counts and links to the rights guides (`TrainRights` in `UnitPage.tsx`, `data/compensation.json` `trains`; only with 100+ measured runs and at least two 60+ runs). Unranked regional lines and trains stay on the search result card (`SearchResult.tsx`). Save star on both. The title-row share icon sends the train's record (and its portrait card on ranked trains); while the live box shows today's run it sends today's status instead (delay or cancellation and the expected arrival, no picture), counted as `/out/share-live/<page path>` pageviews (`TrainShare` in `ShareButton.tsx`, `lib/liveShare.ts`) | `UnitPage.tsx`, `TrainsPage.tsx`, `search/SearchResult.tsx`, `LiveNow.tsx`, `TripEnds.tsx`, `LastWeek.tsx`, `scripts/last7.py` |
| Cross-border trains (Nov 2026) | Stops abroad on both sides of the border in route search ("Amsterdam to Düsseldorf", "Köln Bruxelles", "Amsterdam to Basel", "Frankfurt to Zürich"; English/German/local spellings); picking a train opens its page with a printed-timetable "Your trip" leg view (clock times, duration, live via DB + Transitous or exact `live from` time, scannable per-stop averages from DB / Rijden de Treinen / Infrabel / opentransportdata.swiss, expected arrival clock time, `Change stops` / `Full train` actions, and a `Whole train` scope divider below; starring preserves `?on=&off=`). Whole-train live status (`trainNow()`) fetches real foreign final-stop arrivals from Transitous (extending the live window past the border) and `nextStart()` prefers the primary timetable variant on each weekday. Train pages ending in NL/BE/CH surface real final-stop history instead of a German-border-only disclaimer, and `LastWeek` never shows a German border stop as the arrival on trains ending abroad (real foreign 7-day data recorded nightly by `scripts/abroad_last7.mjs` into `data/last7-abroad.json` and merged at build time by `copy-search.mjs`) | `scripts/foreign_stops.mjs`, `scripts/abroad_history.py`, `scripts/abroad_last7.mjs`, `lib/abroad.ts`, `lib/tripStops.cjs`, `components/TripEnds.tsx`, `api/live.js` |
| Change trains | Pick arriving train, station, next train: how often that change worked; live: minutes to change by DB's forecast and history for days the arriving train was similarly late | `ChangeTrains.tsx`, `lib/changeTrains.ts`, `lib/liveChange.ts`, `scripts/connections.py` |
| Rankings / Network / Recap / Monthly archive & report cards / Method | Route and train rankings (avg delay or most often late), network map + month chart, yearly recap, month-by-month archive (`/months/` & `/de/monate/`), shareable monthly report cards (`/month/[slug]` & `/de/monat/[slug]`, frozen by `scripts/freeze_month.py` in `monthly.yml` under `data/months/`), method + credits | `components/pages/*`, `MonthPage.tsx`, `lib/months.ts`, `scripts/freeze_month.py` |
| FlixTrain hub (Dec 2026) | `/flixtrain/` and `/de/flixtrain/` (H1 "FlixTrain delays" / "FlixTrain Verspätung"): with `data/types.json`, FlixTrain's own average delay, 15+ share, 60+ share and cancellations next to DB's ICE and IC, and its months with ICE+IC as a dashed line; the figure's big number and DB's average below it both in whole minutes, the 6-minute bar labelled "6+ min late" (not "DB's own rule"); until that file is committed (see Known gaps) only the verified 60+ shares from `data/compensation.json` (FLX against ICE, with the window, and only while that file's window equals `stats.json`'s); `getFlixHub` in `lib/data.ts` decides the view for the page, its meta description, its share card (`flixtrain.png` in `scripts/og.mjs`, the page's own sentence and number) and the llms line ("compared with DB's ICE trains" while lite). Then "FlixTrain trains": the FLX trains with 20+ measured trips, the count and rule in the sub line (ranked-table style: one 44 px row link per train, hairlines, full width) and a closed fold "Compensation from FlixTrain" written only from the Dec 2026 rights research (same 25%/50%, EUR 4 floor, claim with Flix within three months, not DB; DB tickets, BahnCard and Deutschlandticket not valid; separate contracts, which DB says also holds when booked on bahn.de, if the booking says so before you pay; self-rerouting after 100 min; Schlichtungsstelle Reise & Verkehr; links only to Flix's passenger-rights and terms pages and EUR-Lex, never a claim form, e-mail or postal address; German + legal review round 1 applied, round 2 on 5 Dec 2026 came back with no must-fix in both, optional polish applied). FLX train pages say "FlixTrain FLX …" in title, H1 and JSON-LD and send riders to that fold (`#compensation`, opens on arrival) instead of DB's claim pages, also from the live box; searching "flixtrain" / "flix" (with words like "pünktlich", "fahrgastrechte", "live") offers the hub (`/?q=flixtrain` redirects there); in the phone Menu and footer like the Deutschlandticket (not the desktop header), linked from `/trains/` above the FLX list, sitemap and llms files. No route section: FLX shares its route pages with DB trains, so those figures are DB-dominated | `FlixTrainPage.tsx`, `lib/flixtrain.ts`, `OpenOnHash.tsx`, `MonthlyChart.tsx` |
| Compensation | Plain-language page: 3-zone ruler, calculator, claim in 3 steps, what counts, 20/60/100-min ladder, can DB say no, 1-in-17 dot grid, legal fine print in folds | `CompensationPage.tsx`, `CompCalc.tsx`, `Compensation.module.css` |
| Compensation guides | Five EN+DE situation guides under `/compensation/<slug>/` and `/de/entschaedigung/<slug>/`: train cancelled (`train-cancelled` / `zug-ausgefallen`, 3 Dec 2026, linked from train pages), train binding lifted (Sparpreis), Deutschland-Ticket delays, hotel/taxi after the last train, BahnCard 100 and season tickets. Linked from the Compensation page, sitemap and llms files | `CompensationPage.tsx`, `lib/compGuides.ts`, `lib/dict/{en,de}.ts` |
| Claim form (Dec 2026) | `/compensation/claim-form/` and `/de/entschaedigung/fahrgastrechte-formular/`: a phone form that fills DB's own Fahrgastrechte-Formular (edition 2025, ME/08/25, both languages copied unchanged to `public/forms/`, hashes checked by the unit test) in the browser with pdf-lib (loaded only on the download tap) and saves it as an editable PDF to print, sign and post. A train number fills that train's stations and timetable times from `/search/stops.json` ("Another station" for riders who changed trains); the actual arrival comes from the link (DB's live forecast, from the "What now?" box), for a trip that ran today from `/api/live/?claim=` (Transitous realtime at the rider's own stop, after arrival; replaces a carried forecast, never a typed time), or from the last-7-days file when the rider got off at the train's last stop on a covered day, else the rider types it. Shows the delay and, for digital/paper tickets with a fare typed, the 25%/50% estimate (EUR 4 floor, half fare for a return at one price). Personal details are never sent; an opt-in "Remember my details on this device" keeps name, address, payment, contact and BahnCard 100/season ticket number in `localStorage` (`zm-claim-details`, deleted on untick). Downloads log `/out/claimform/<page>`. Linked from the "What now?" fold (60+/120+/cancelled, with train, stops, date and forecast), the "Your trip" block (rider's stop 60+ late or cancelled: their stops, date, live arrival; `/out/whatnow/trip-claimform`), the last-7-days strip (one link per day 60+ late at the last stop or cancelled, with that date and stop; `/out/whatnow/week-claimform`), the per-train compensation fold, the Compensation page and every compensation guide; sitemap, llms files, hreflang pair. Strings in `lib/dict/claim-{en,de}.ts` (own group, not in the shared chunk). Rights + German review: see `docs/notes/compensation.md` | `ClaimForm.tsx`, `pages/ClaimFormPage.tsx`, `lib/claimForm.ts`, `lib/claimLink.ts` |
| Deutschlandticket | `/deutschlandticket/` (`/de/deutschlandticket/`): where it is valid (valid / not valid lists, price tiles that switch on 1 Jan 2027, the IC/ICE sections, folds for cancelling, price/job ticket/students and lines abroad). `/deutschlandticket/ice-ic/`: each IC/ICE section with the train numbers we tracked on it (type printed once, numbers in a grid), bikes/dogs/1st class in a fold, earlier sections. Train pages get one quiet line under the timetable when the ticket counts on part of the run ("valid only between X and Y, confirmed until …", or "When it runs from A to B, …" for a reused number whose other run pattern touches a section). Sections, dates, prices and sources live in `lib/dticket.ts`; every section drops out at the first build after its date, the price switches by itself. In the phone Menu and footer, not in the desktop header (no room). Re-check routine: `docs/notes/deutschlandticket.md` | `DticketPage.tsx`, `Dticket.module.css`, `lib/dticket.ts`, `getTrainSegments` in `lib/data.ts`, `UnitPage.tsx` (`DtNote`) |
| Commuter allowance | `/commuter-allowance/` (`/de/pendlerpauschale/`): 2026 rules (38 ct from km 1), calculator (distance, days, ticket costs, taxable income: allowance or ticket costs, against the €1,230 lump sum, income tax saved), 125 town pairs grouped by work town, rules folds, sources. `/commuter-allowance/<home>-<work>/`: shortest road distance between the two stations, allowance a year, vs lump sum, Deutschlandticket line, calculator prefilled, average arrival delay at both stations (data/stations.json, merged by short name like the station pages; hidden below 5,000 arrivals, where S-Bahn dominates), routes of 54 km and more show the car figure and the €4,500 cap, links to station and route pages, related pairs. In the phone Menu and footer, not the desktop header. Rules, sources, distance method: `docs/notes/commuter-allowance.md` | `CommutePage.tsx`, `CommuteCalc.tsx`, `Commute.module.css`, `lib/commute.ts`, `lib/commuteTax.ts`, `data/commute-routes.json` |
| Share pictures | Portrait 1080x1350 per route/train/line/month (recap 1080x1920); wide 1200x630 only as og:image (`OG_ONLY=months` is a dev shortcut for month cards only; always run full `npm run build` for all cards) | `scripts/og.mjs` |

Phone navigation: four tabs (Search, Change trains, Rankings, Network); top bar on every page has the Deutsch/English switch and a "Menu" dropdown (Compensation, Deutschlandticket, Commuter allowance, Recap, Method; `components/shell/ShellClient.tsx`), also in the footer link row (not on Change trains). Desktop header lists all but Deutschlandticket and Commuter allowance.

Brand: the header mark is a calm front-view train (windscreen, two headlights on a rail, ink only; rebranded 4 Nov 2026); the same train at 16 px is the favicon, on every share card, and in the Android/install icons (web manifest per language, `short_name: "Zugmonitor"`). Sources and how to redraw the icons: `docs/notes/product-and-ui.md` (Brand mark).

Search and answer engines (Nov 2026, `docs/notes/seo-aeo.md`): schema.org JSON-LD on every page (site-wide Organization + WebSite + Dataset on the home pages; WebPage + BreadcrumbList everywhere; `FAQPage` on Method, Compensation and its guides; `CollectionPage` on Rankings, Routes, Trains, Months, FlixTrain), `/llms.txt`, `/llms-full.txt`, and German `/de/llms.txt` generated from live data, `robots.txt` naming the search and AI crawlers, keyword-first titles ("ICE 1541 delays: live today, 50 min avg" / "ICE 1541 Verspätung: heute live, Ø 50 Min."; live wording only when `hasLiveTrain` / `hasLiveRoute`), `/more/` noindex, `x-default` hreflang + daily `last7.asOf` freshness in `/sitemap.xml` (5,452 URLs), IndexNow key file (`public/7f9c4e2a8b1d6f305a9e2c4b8d1f6a3e.txt`) + `scripts/indexnow.mjs` for notifying participating search engines of updates. Domain verified and `/sitemap.xml` submitted in both Google Search Console and Bing Webmaster Tools.

Analytics & edge protection (Nov 2026):
- Vercel Web Analytics (Hobby plan, cookieless, `@vercel/analytics/next` in `components/shell/RootShell.tsx` and `app/global-not-found.tsx`).
- Vercel Firewall (Hobby plan, 2 active custom rules): `Block scrapers and bots on /api/` (`403` on `/api/*` for the China Unicom `AS4837` / `Chrome/99.0.4844.51` / JA4 `t13d190900_9dc949149365_97f8aa674fd9` scraper and crawlers ignoring `robots.txt`), plus `Rate limit /api/live/ per IP` (`429` above 30 req/min/IP).

Privacy and delay alerts (`docs/notes/alerts.md`):
- The privacy notice (`/privacy/`, `/de/datenschutz/`) publishes with the operator name and email and is linked in the
  footer. The Impressum (`/imprint/`, `/de/impressum/`) also needs a postal address. Unpublished routes are pruned from
  production builds. They can be viewed as drafts on previews.
- When enabled, the email waitlist opens from a single line on train pages, domestic and
  cross-border route pages, the homepages, and the
  Compensation and Claim Form pages. The browser posts the email, page/train/route context and language directly to
  Buttondown, which sends the confirmation email and manages the list. The legacy Blob endpoint is disabled. The
  waitlist is for the launch email. The train bell opens one-trip push settings separately.

- Retired pages (7 Dec 2026): a train, line or route page that the 12-month window drops (train under 20 measured runs,
  line under 1,000, route under 4,000 measured long-distance trips, a cross-border route with under 3 trains in the
  timetable) keeps its address as a quiet `noindex, follow` page instead of a 404: name, one line on why there are no
  figures, the search box filled with its two stations, its station pages, and the route's other direction when that
  is live. A regional line whose slug moved (same name, a shared end station, e.g. RE 2 Hof - München now listed from
  München) or a train relabelled with the same number and both ends (EC 172 now RJ 172) links its live page instead. Not in the sitemap, llms files or JSON-LD. List: `data/retired.json`, kept by
  `scripts/retired.mjs` (the "Retired pages" workflow); pages: `lib/retired.ts`, `components/pages/RetiredPage.tsx`.
  Why: Search Console reported the sitemap pages the 2 Dec refresh dropped as 404 (`docs/notes/seo-aeo.md`).

The live-feed collector service (`docs/notes/live-and-international.md`) is stopped. Switched-off voice search (`api/scribe-token.js`, `VoicePanel`, `lib/voice.ts`, `lib/spoken.ts`) was removed in Dec 2026.

## Data at a glance (as committed)
- History window: Dec 2025 – Nov 2026 (12 full months; Nov 2026 from our self-built file, piebro late, see data-pipeline.md "Fallback"; `data/stats.json`), source piebro/deutsche-bahn-data (CC BY 4.0), German
  stations only. The 22 December export has 734 domestic and 142 cross-border route pages, 83 station
  hubs (74 with live departures), 1,661 train pages (49 ranked, 1,522 from search and 90 timetable-only), 45 regional line
  pages, October and November monthly reports and 5,638 sitemap URLs across both languages.
- Incoming trains: 102 trains with the train they usually come in as at their first stop (`data/inbound.json`, built
  9 Dec 2026 from the 12-month window + Rijden de Treinen; rerun `scripts/inbound.py --data-dir DIR --cache DIR` after
  each month-add, then `tests/data/verify_inbound.py` with the same folders; not in the monthly job).
- Live lookup windows for 1,229 train numbers. Daily domestic plans take priority over the 1,114-number
  monthly fallback (`data/live-trains.json`, Oct+Nov, rebuilt manually via `scripts/live_trains.py`).
  96 station entries in `data/live-stations.json`.
  Check of 23 Dec (`data/last7.json` 16-22 Dec): of about 218 numbers new with the 13 Dec timetable, 104 are in the
  daily plans and 114 are in neither list, mostly cross-border (EC, ECE, RJ, TGV, WB), which the daily plans skip, plus
  some domestic ICE/IC without three complete starts (e.g. ICE 2534, ICE 2801-2811, ICE 1953). For the fallback rebuild
  use `scripts/live_trains.py --since 2026-12-13` (and `--min-runs 2` while only 13-31 Dec is in the window): a plain
  Nov+Dec rerun keeps the old times as the main pattern; `tests/data/test_live_trains.py` shows both.
- Trains from abroad: 154 real origins (`data/foreign-origins.json`), 130 matched in Transitous
  (`data/abroad-trips.json`); refreshed weekly (below).
- Stops abroad: `data/foreign-stops.json` (316 trains / 255 stations from Transitous; weekly, GitHub Actions `abroad.yml`). History at stops abroad:
  `data/abroad-history.json` (213 trains across NL Rijden de Treinen CC BY 4.0, BE Infrabel CC0, CH opentransportdata.swiss Ist-Daten v2; same window and rules as the German
  stops; recomputed by the monthly job, recounted independently).

## Environment variables (Vercel, Production only; never commit values)
| Name | Purpose |
| --- | --- |
| `LIVE_ENABLED=1`, `DB_CLIENT_ID`, `DB_API_KEY` | DB Timetables API (DB API Marketplace, free plan, 60 calls/min) for all live features. Without them `/api/live/` answers `{ok:false,error:"disabled"}` and pages show no live parts. |
| `NEXT_PUBLIC_SITE_URL` | Canonical URL if a custom domain is added (build-time). |
| `NEXT_PUBLIC_CONTROLLER_NAME`, `NEXT_PUBLIC_CONTROLLER_EMAIL`, `NEXT_PUBLIC_CONTROLLER_ADDRESS` (build-time) | Name and email publish the privacy notice. A postal address also publishes the Impressum. |
| `NEXT_PUBLIC_IMPRINT_PHONE`, `NEXT_PUBLIC_IMPRINT_KVK`, `NEXT_PUBLIC_IMPRINT_VAT` (build-time, optional) | Extra Impressum lines (`docs/notes/legal.md`); unset = left out; a placeholder value fails the build. `LEGAL_DRAFT=1` shows the draft view locally. |
| `NEXT_PUBLIC_ALERTS_ENABLED=1`, `NEXT_PUBLIC_ALERTS_BUTTONDOWN_USERNAME` (build-time) | Enables the train-page form when the privacy notice is publishable. The username is the public Buttondown signup destination. |

For local live testing put the same names in `.env.local` (git-ignored) and start the test server with
`node --env-file=.env.local tests/tools/serve.mjs`.

## Run it on a new machine
```bash
git clone https://github.com/samarthum/db-delay-leaderboard && cd db-delay-leaderboard
npm ci                     # Node >= 20.9 (Playwright needs >= 20)
npx playwright install chromium
npm run build              # prebuild draws share cards (cold ~8 min, cached afterwards) and copies search data
node tests/tools/serve.mjs &                  # serves out/ on :4599
node tests/e2e/pages.mjs                      # main phone suite (~125 checks)
```
Data jobs (only when changing data) need Python 3 + `pip install -r scripts/requirements.txt` and the monthly Parquet
files: download them as in `docs/notes/data-pipeline.md` into a folder and pass `--data-dir` (or set `GP_PARQUET` for
the checks in `tests/data/`). They need ~1.5-2.5 GB RAM; never overwrite committed data with a fresh compute
wholesale (see RULES).

## Tests (in `tests/`)
| File | What | Needs |
| --- | --- | --- |
| `e2e/pages.mjs` | Phone + desktop checks of every page type, search sheet, sticky title, rankings, compensation calculator, DE | test server |
| `e2e/home-today.mjs` | Home, search card (incl. the latest-month line, shard rewritten in the test), route-with-time and every live state against MOCKED `/api/live/` answers (`tests/fixtures/live.mjs`, same shape as `api/live.js`; time-of-day checks on a fixed clock); no keys needed | test server |
| `e2e/return-visits.mjs` | Saved pair and route forecasts, removal, disabled and full storage, train filters, timetable links and JS-disabled pages | test server |
| `tools/station-links.py` | Every train-to-station link has a matching link back, in both languages | built out/ |
| `e2e/train-check.mjs` | Matched and mismatched stop boards, overnight stop picker, selected seven-day history, save, share, Back, language switch, missing readings and no full stop download at 320, 390 and 1280 px | test server, mocked live responses |
| `e2e/live-share.mjs` | The train page share icon in every live state (EN + DE message text, plain page link, no picture, `/out/share-live/` pageview, cancelled share sheet, clipboard on desktop, 320/390/1280 layout) against MOCKED `/api/live/` | test server |
| `e2e/next-run.mjs`, `e2e/abroad.mjs` | Next-run line; trains from abroad (cards, route search) | live keys (`node --env-file=.env.local tests/tools/serve.mjs`) or `BASE=https://zugmonitor.de`. Without keys, suites that only test real live data (next-run, live-now, abroad-live, cx-live) print SKIPPED and exit 0 (`tests/fixtures/real-live.mjs`); abroad.mjs runs its static checks and skips the live line |
| `e2e/live-now.mjs` | Live box + save/Your trains. Set `SOON=` and `IDLE=` train slugs for the current Berlin time | live keys |
| `data/verify_arrivals.py <parquet-directory>` | Independent recount of all arrival minute distributions, recent samples and cancellations | DuckDB, all window months |
| `unit/arrive-by.mjs`, `e2e/arrive-by.mjs` | Deadline boundaries, export, every route and train link, sorting, day filters, overnight and shared trip checks | modern Node with TypeScript stripping, build and test server |
| `data/verify_transfer_times.py <parquet-directory>` | Independently recount the transfer table for all five scheduled times | DuckDB, all window months |
| `e2e/transfer-times.mjs` | CSV, sorting, station handoff and simulated file share in both languages | test server |
| `e2e/connection-check.mjs` | Train to station to onward train, sharing, historical counts, tight, missed and cancelled connections, unavailable data and recovery | test server, mocked DB |
| `unit/live-change.mjs` | Midnight, overlapping plan hours, duplicate train numbers and DB platform changes | local mock DB |
| `unit/recovery.mjs` | Replacement departures, reroutes, cancelled stops, midnight and request reuse | mocked DB XML |
| `e2e/connection-watch.mjs` | Journey opt-in, permission, recovery, cancellation, navigation and expiry | test server, mocked DB |
| `e2e/recovery.mjs` | Alternatives, walking pace, destination changes, train links and failed refreshes | test server, mocked DB |
| `e2e/cx-live.mjs` | Change trains live, picks changes due in 10-120 min | live keys |
| `e2e/cross-border.mjs` | The owner's six cross-border searches typed into the box (+ one in German), at 390 and 320 px: a list, then "Your trip" with both stops, live at both ends (MOCKED trip answers) and history at both ends; other live states; "no data abroad" | test server |
| `e2e/upcoming.mjs` | Upcoming-trains filtering relative to local time + progressive "Earlier trains" reveal across inline route search, cross-border route pages, and domestic route pages (fixed clock, explicit time bypass, late-night fallback, EN+DE, 320/390/1280 px) | test server |
| `unit/route-search.mjs`, `unit/upcoming-window.mjs`, `unit/live-trip.mjs`, `unit/live-station.mjs`, `unit/live-train-variants.mjs`, `unit/flixtrain.mjs` | Unit tests for cross-border route search, upcoming-trains rail-day window, `tripNow()` (`liveFrom`, `next`, DB/Transitous mixing, stops abroad from their own country's feed when Transitous has two copies), station live board, multi-variant train lookups (fails on `ICE 624` as of 5 Dec 2026, on `main` too, so not caused by the FlixTrain change), and which search queries open the FlixTrain hub (never a station name or FLX number) | none |
| `unit/dticket.mjs` | `lib/dticket.ts` on the real data: every section station exists in `data/stops.json`, every section matches a train, reused train numbers never mix two run patterns (IC 2843, IC 2604, IC 2260), trains ending abroad, expiry by date, price switch, euro format | none |
| `unit/commute.mjs` | `lib/commuteTax.ts` (rates, cap, tickets, 2025 split, § 32a 2026 tariff at every zone edge), data/commute-routes.json (slugs, distances, stations), and after a build every hub and route page EN+DE (calculator, facts, no doubled "km", no raw placeholder, every internal link built, sitemap) | built `out/` for the page checks |
| `e2e/dticket.mjs` | Hub and ICE/IC page EN+DE at 390/320/1280 (overflow, console, no raw placeholders, folds closed, every train link resolves, hub anchors exist), the train-page line on six trains and its absence on three, hreflang, canonical, footer and guide links, sitemap. Not run yet: this container has no browser (`PLAYWRIGHT_DOWNLOAD_HOST` blocked) | test server |
| `unit/legal.mjs` | Impressum values (shapes, placeholders), draft view only on preview, build guard, postbuild prune/draft, routes, legal dictionary group, nothing personal in `.env.example` | none |
| `unit/alerts.mjs`, `unit/alerts-export.mjs` | Waitlist API (`api/alerts.js`, mocked Blob `put`: flag off, method, origin, size, honeypot, validation incl. IDN emails, exact blob path and keys, no IP/UA stored, 429 guard), controller gate (dummies refused), postbuild env files, form source, dictionary split; the export/erase/purge script against a fake store (both purge modes, strict arguments, CLI exit codes) | none |
| `data/test_abroad_history.py`, `data/verify_abroad_history.py` | History abroad on synthetic RdT/Infrabel files; independent recount of every cell from the raw files | Python deps / `--cache` |
| `e2e/abroad-live.mjs` | Departure abroad in the live box (`TRAINS="ICE 74,RJ 88"` running now) | live keys |
| `tools/crawl-overflow.mjs` | Every sitemap page at 390 px: overflow + console errors | test server |
| `data/verify_bins.py` | Independent recompute from raw Parquet (different query shape) | `GP_PARQUET` |
| `data/test_last7.py` | `scripts/last7.py` + `verify_last7.py` against a simulated raw-data tree (`data/last7_fixture.py`: 6-hourly fetches, DST change, a missed fetch, a lost plan hour, cancellations, replacement train) | Python deps only |
| `data/verify_last7.py` | Independent recompute of `data/last7.json` from the raw files (regex + dicts; the daily job runs it) | raw files (`--raw`) |
| `data/test_monthly.py` | The monthly refresh end to end on synthetic months (`data/monthly_fixture.py`): plan (incl. `--recompute`), pipeline, gate (incl. `--expect recompute`), verifiers, planted errors caught, the last-stop rule against a plain-Python third implementation, `types.json` (types add up, the ICE+IC pool is exactly ICE and IC and, with FLX in the fixture, smaller than the total; agrees with `compensation.json`; planted errors caught by the verifier and the gate, incl. a self-consistent ICE-only pool) (53 checks, ~2 min) | Python deps only |
| `data/test_live_trains.py` | `scripts/live_trains.py` on a synthetic timetable change: the default build keeps the old times as the main pattern; `--since` keeps only the new ones, `--min-runs 2` keeps a Saturday-only train (11 checks, ~5 s) | duckdb only |
| `data/verify_monthly.py` | Independent recompute of every history file family from the Parquet (the monthly job runs it) | `--parquet DIR` |
| `data/compare_monthly.py` | `last7.py`'s per-run logic on a September 2026 week of raw files vs piebro's monthly file (the 11-month history's source): per-ride first/last-stop delays must agree 98%+ exactly (PR-only job in `last7.yml`) | Hugging Face (Actions), or `--raw` + `--monthly` |
| `e2e/skew.mjs` | Version skew: a tab on build A taps links, search suggestions, tabs, menu, recent list after `out/` is swapped for build B; a hung soft navigation ends as a full load. Builds twice (~2-3 min), leaves `out/` as a test build | none (own server on :4612) |
| `e2e/inbound.mjs` | "Usually comes in as" line (mocked live): late with the knock-on estimate, no delay, cancelled, absent; train from abroad (above the Amsterdam line); "Your trip" from Amsterdam; EN+DE, 320/390/1280 | test server |
| `unit/live-inbound.mjs` | `inboundNow()` against mock DB + Transitous: German first stop, arrival off the usual time (no line), not the first stop today (no line), after departure (no line), Amsterdam via Transitous, trip view, mid-route boarding | none |
| `data/verify_inbound.py` | Independent recount of every `data/inbound.json` pair from the rows at each station (not whole runs), plain Python: tests, hits, gap, turnaround, rival rule | `--data-dir`, `--cache` |
| `e2e/whatnow.mjs` | "What now?" in every live state (off, next run, no delay, 12/25/70/130 min late, cancelled) on a ranked and a search-built train page, EN+DE, 390/320/1280: tier, closed fold, next-trains list and its single request, click logging, visible line count; FlixTrain excluded; the static per-train fold (in the HTML, numbers equal the data); the cancelled guide (hreflang, sitemap, linked). `OUT=dir` saves a screenshot per state | test server |
| `e2e/flixtrain.mjs` | FlixTrain hub (`/flixtrain/`, `/de/flixtrain/`) at 320/390/1280 px, `#compensation` fold auto-open + paragraph spacing, FLX train pages (branded heading, no "DB's own rule", link to Flix fold, no DB claim link), `"flixtrain"` brand search | test server |
| `e2e/alert-signup.mjs` | EN/DE train page forms at 320/390/1280 px, native validation, intercepted Buttondown submission, live privacy notice, disabled legacy API | enabled build |
| `e2e/claim-form.mjs` | Claim form page: prefill from a train-page link (stops, times, live forecast), same-day live arrival (mocked `?claim=`, only trip fields sent, typed time kept), "remember my details" (stored, restored, deleted), destination-only prefill, claim links in the trip block and last-7-days strip (mocked live and week), guide links, last-7-days actual arrival, delay and estimate, IBAN check, "Another station", unknown and FlixTrain trains, the downloaded PDF's fields (EN and DE), pdf-lib loaded only on click, 320/390/1280 layouts, links from the Compensation page and train pages, hreflang, sitemap, llms. `SHOTS=dir` saves screenshots | test server |
| `unit/claim-form.mjs` | `lib/claimForm.ts`: DB's blank forms unchanged (SHA-256), every field filled and read back with pdf-lib for both editions (late, did not travel, cut short, voucher, BahnCard 100, paper ticket, long station names, foreign postcode, unprintable characters), delay across midnight, Art. 19 shares, IBAN check | none |
| `unit/live-claim.mjs` | `api/live.js ?claim=` against a mock Transitous on a fixed clock: board at the boarding station, the right train (not ICE 1090 for ICE 109), arrival at the rider's stop (also when spelt differently, matched by planned time), cancelled stop, not arrived yet, older than today, unknown station, departure-time mismatch, 2-min trip cache, input validation | none |
| `e2e/last7.mjs` | "The last 7 days" (57 checks) on card + train page in every data state against MOCKED `/last7/` (`tests/fixtures/last7.mjs`) | test server |
| `tools/seo-check.py` | SEO invariants over a built `out/` (`python3 -I tests/tools/seo-check.py out [--all]`): title, description, canonical, hreflang, one h1, JSON-LD parses and stays on-site, FAQ equals the visible questions, robots/llms files, every llms link built, sitemap host, the FlixTrain hub titles and every FLX train page (brand in title and h1, links the Flix fold, never DB's claim pages). `--all` runs the cheap checks on every sitemap page | built `out/` |
| `e2e/seo.mjs` | The same page types at 390 and 1280 px, EN + DE: console, overflow, one parsed JSON-LD graph that does not render, the Method questions still open | test server |
| `e2e/internal-links.mjs` | Built HTML, no browser: Rankings links every regional line and the FlixTrain hub (EN + DE), the hotel/taxi guide only on night trains' rights fold (planned arrival 21:00-04:00), the season-ticket guide on commuter pages, route titles with town names | test server |
| `unit/retired.mjs` | Retired pages: the list logic of `scripts/retired.mjs` (adds, names from the newest commit, drops what came back, expiry after 18 months, the safety stop, idempotent), `data/retired.json` against today's data (sorted, slug shape, none live), and after a build every retired page EN+DE (built, noindex, lang, lead sentence, search box or the moved line's live link, not in the sitemap). `--logic` runs only the list logic; `--no-out` skips the built pages (part of `npm run check`, which also proves `scripts/pages-list.mjs` still runs `lib/` outside Next) | built `out/` for the page checks |
| `tools/secretscan.py` | Every blob in history for secrets; `--known .env.local` checks exact values | - |
Also `npx tsc --noEmit` and `node scripts/check-dict.mjs` (EN/DE key + placeholder parity); `npm run check` runs both, the brand check and `unit/retired.mjs --no-out`. Use `BASE=` to point
e2e at production; `CHROMIUM=` to pick a browser binary.

## Automation that runs outside the repo
- Weekly refresh (owner's server, systemd user timer `gp-refresh.timer`, Tuesday 04:30 UTC): `docs/ops/refresh.sh`
  clones the repo into its own folder, runs `scripts/foreign_origins.mjs` and `scripts/abroad_trips.mjs`, and pushes
  to `main` only if just those two files changed and neither shrank. To set it up elsewhere: copy `docs/ops/refresh.sh`
  to `~/gp-refresh/`, put `DB_CLIENT_ID=` / `DB_API_KEY=` lines in `~/gp-refresh/db.env` (chmod 600), copy the two
  unit files from `docs/ops/` to `~/.config/systemd/user/`, then `systemctl --user enable --now gp-refresh.timer`.
  Needs node >= 20 and git push rights for that user. Log: `~/gp-refresh/last.log`.
- Daily "last 7 days" (GitHub Actions, `.github/workflows/last7.yml`, 10:41 UTC, catch-up 16:23 UTC, also
  `workflow_dispatch`; no keys): `scripts/last7.py` downloads ~10 day folders of piebro's raw files from Hugging Face,
  writes `data/last7.json`, `tests/data/verify_last7.py` re-checks a sample, `last7.py --check` gates coverage/size/date,
  then `scripts/service_plans.py` rebuilds domestic plans from the same raw files. An independent check
  verifies every plan. The job updates `data/retired.json` in the same commit, checks the URL list and
  live fixtures, and allows only changes to these three JSON files on main. Timing details in
  `docs/notes/data-pipeline.md` ("Last 7 days"). On pull requests touching the job it runs as a dry run (artifact, no
  commit) plus a PR-only job proving the 7-day numbers are measured like the monthly history (`compare_monthly.py`). If it fails, the site keeps the last good file and the block says "Not updated since ..." after 3 days.
- Monthly history refresh (GitHub Actions, `.github/workflows/monthly.yml`, daily 07:37 UTC on the 2nd-10th, also
  `workflow_dispatch`; no keys): `scripts/monthly.py plan` acts only when the last finished month's Parquet is
  published and `data/stats.json` does not cover it; then it downloads the window (~4.5 GB), runs compute (which also writes
  `data/types.json`, per train type and ICE+IC, for the FlixTrain hub) -> stops -> routes -> connections -> compensation, re-checks every file family against the Parquet (`tests/data/verify_monthly.py`,
  `verify_bins.py`, `check_headline.py`), runs the sanity gate (`monthly.py gate`: window +1 month, row counts, no family
  shrinking, no field vanishing, sizes; the old window's last month may shift by a hair, see data-pipeline notes) and commits only the history data files to `main` as github-actions[bot]. On
  pull requests touching the pipeline, and on a manual run on any branch other than `main`: dry run with a summary and
  the `monthly-data` artifact, never committed (only a run on `main` commits). `gh workflow run monthly.yml -f
  recompute=true` reruns the COMMITTED window after a rule change (gate: same window and runs, figures move a little). Stop order everywhere: planned time, then
  stop number; a station listed twice at the same planned times counts once (Nov 2026; data-pipeline notes). Replaced `refresh.yml` (Nov 2026). A trip too short for a % figure (e.g. EC 1216) has null `percent` and `avgScheduledMin`; pages show a dash. Rules:
  `docs/notes/data-pipeline.md` ("Monthly refresh"); log: `docs/notes/monthly-log.md`.
  If piebro is late (not out by the 3rd), the VPS timer `gp-fallback.timer` builds the month itself and attaches it to
  the `monthly-fallback` release, which `compute.py` reads (code and setup in `scripts/selfbuild/`; see data-pipeline.md, "Fallback").
- Daily "last 7 days abroad" (GitHub Actions, `.github/workflows/abroad-last7.yml`, 22:35 UTC, also `workflow_dispatch`;
  no keys): `scripts/abroad_last7.mjs` records today's completed cross-border arrival/departure delays at real foreign
  termini/origins from Transitous into `data/last7-abroad.json` (rolling 14 days), which `scripts/copy-search.mjs`
  merges into `public/last7/*.json` at build time.
- Stops abroad weekly (GitHub Actions, `.github/workflows/abroad.yml`, Wednesday 05:17 UTC, also `workflow_dispatch`;
  no keys): `scripts/foreign_stops.mjs` reads Transitous (light use, ~1,000 calls 1.5 s apart) and commits only
  `data/foreign-stops.json` to `main` when it is the only change and did not shrink. On pull requests touching it: a
  trial run committed to the PR branch (skipped when the trial data is newer than the script), the history abroad on
  the committed window with its independent recount and an awk hand check of three cells.
- Retired pages (GitHub Actions, `.github/workflows/retired.yml`, right after "Monthly history refresh" and "Stops and
  history abroad" finish on `main`, daily 05:47 UTC, also `workflow_dispatch`; no keys): `scripts/retired.mjs --since
  "8 days ago"` lists the pages every `main` commit of the window (plus the last one before it) built, with that
  commit's own `data/` and `lib/` (`scripts/pages-list.mjs` runs the site's code under `node --experimental-strip-types`
  with `scripts/ts/register.mjs`), and adds those today's data no longer builds to `data/retired.json`; entries live
  again or older than 18 months leave. It stops without writing if today's tree builds under 80% of the most pages any
  commit in the window built or more than 600 would be added, and fails if no commit could be listed. Commits only `data/retired.json`. On
  pull requests touching it: a dry run. Between a refresh's deploy and this job's commit (minutes) the dropped pages
  404.
- Vercel builds on push (~2-10 min; ~10 min when all share cards redraw).

## Known gaps and caveats
- Commuter-allowance distances are station to station on OpenStreetMap (lower of OSRM fastest and Valhalla scooter route, read 6 Dec 2026), not door to door; pages say "about". Rules are for tax year 2026; re-check each December (`docs/notes/commuter-allowance.md`). No browser test for these pages yet (no browser in the container). 125 route pages share most of their text (rules folds); risk of being read as doorway pages, decide on noindex or more per-route data after first Search Console numbers. Delay figures are station-wide (all directions, no S-Bahn), not the commute's own trains.
- Deutschlandticket IC/ICE sections are confirmed only until 31 Dec 2026 (tariff terms V16). From 1 Jan 2027 the pages say no exception is confirmed yet and the train-page lines disappear, until someone adds the 2027 sections to `lib/dticket.ts` (`docs/notes/deutschlandticket.md`).
- Old tabs after a deploy: `/version.txt` + `lib/deploy.ts` turn taps into full page loads once a newer build is live, and any soft navigation stuck for 8 s into a full load (`docs/notes/release.md`, "Old tabs after a deploy"). The production trigger of the Nov 2026 dead tap was not reproduced (local Next falls back by itself).
- About half of searchable long-distance trains have live times; irregular trains and 15 border stations whose DB id
  lists no long-distance trains (Passau, Flensburg, Mönchengladbach...) have none.
- ~135 trains from abroad still lack their real origin (not running on the days the lookup ran, or renamed numbers);
  the weekly job fills them in over time.
- History abroad exists for the Netherlands, Belgium, and Switzerland (`docs/notes/live-and-international.md`); elsewhere stops
  abroad say "No data yet for <country>". A German stop where the train starts has no history figure (the
  German data measures arrivals). Trains whose stops abroad Transitous did not list keep the old behaviour (first/last
  German stop).
- DB's feed sometimes lacks an arrival time; the site then shows no line rather than a guess. Late/cancelled states
  of the live box were tested with a mock, rarely seen with real data.
- The Free-plan terms of the DB API Marketplace for a public site were never read in full.
- Transitous may only be used while the site is open source and non-commercial (see RULES).
- Per-month history charts exist only for the 49 ranked train pages; 1,522 more train pages and search cards
  have 12-month, latest-month, per-weekday, and last-7-days figures. Timetable-only pages have no annual figures.
- `/more/` and `/de/mehr/` still exist (`noindex, follow`) but are unlinked (owner to decide: delete or redirect).
