<!-- Working notes carried over from the agent's project notes; paths point into this repo. -->
# Live status on route pages (on `main` since 31 Oct 2026; switched ON in Vercel at 16:06 UTC the same day)

## December timetable change (22 December 2026)

- Use the verified domestic snapshot before the monthly defaults below. The primary slot can be
  checked even on a weekday missing from the sample. Require one DB match on the date, train,
  departure window, first station and planned terminus. An intermediate stop on a longer trip
  cannot establish the whole train. Look for its arrival by the same trip identifier.
- Berlin Hbf has two active timetables. `api/live.js` combines both plans and both change lists by
  exact stop ID, keeps a cancellation or restriction on either and caches each board separately.
  Partial upstream failures cannot establish an on-time service. Keep the 40 requests/minute guard.
- For a segment, reject an arrival from a different DB ride. A planned clock alone never enables
  the arrival margin. On Vercel the `train-lookup` message distinguishes unmatched active windows,
  matched trains, unknown borders and outside-window requests. It counts server lookups behind
  the cache and omits the query, personal details and alert targets.
- Recheck with `node tests/unit/service-plans.mjs`, `node tests/unit/live-train-variants.mjs` and
  `node tests/e2e/service-plans.mjs` after a build.

## Commute plans (15 December 2026)

For recurring alerts only, the queue worker also passes a dated scheduled departure
to `alternatives`. Keep explicitly cancelled and diverted calls separate from the
public list. Match exactly one scheduled service to the destination. A missing or
ambiguous departure is inconclusive. See `docs/notes/alerts.md`.

`/api/live/?from=…&to=…&commute=1` reuses the alternatives board. When there are candidates,
look up six hours of destination plans through the shared cache (up to 12 DB calls total
on a cold request). Match by dated run key. Return scheduled arrival `pa` and DB update `ca`
separately. Drop hidden or cancelled calls and services no longer scheduled to stop there.
The board is cached for 45 seconds. Days, deadline and walking time stay client-side.

Within five hours of arrival, use a visible tab's minute refresh and a rolling two-hour
departure window. Suppress stale data and ambiguous clock changes. Compute leave-by from
the earlier of scheduled and updated departure. A delayed departure needs a destination
update to qualify. Show the earliest reachable arrival, plus a later departure only if
the rider can leave later and still meet the deadline. Show misses without a leave instruction.

## Live alternatives (15 December 2026)

The change response includes supported stops from the onward departure's planned path in `run.b.stops`.
The change page requests `?from=...&to=...&alternatives=1` for one selected destination when needed.
This uses the route board's four plan hours, origin and destination changes, caches and quota.
Use the changed path when present, even if empty. Reject hidden departures, cancelled departures,
and reported hidden or cancelled destination arrivals. Sort by forecast departure, falling back to
schedule. Return the full two-hour window for client-side walking time filtering. The ordinary route
board retains its existing scheduled ordering and row limit. See `change-trains.md` for UI rules.

## First train reading (17 December 2026)

`FirstTrain` starts a single visible, whole-train request on a direct load. The public
response can supply a brief text reading until the regular React view takes over.
Usual timetable variants only size the loading area. They cannot establish a live delay.
The handoff requires an identical URL, a visible document and an unexpired 15-second
request budget. A tab switch before handoff clears the early reading. Segment URLs skip
the early request entirely. The full view retains the existing visibility and polling rules.
Test with `tests/e2e/train-first-paint.mjs` and `train-check.mjs`.

## Individual train checks (12 December 2026)

- `useLiveFeed` shares a request only for identical URLs. While visible, it polls every minute with a
  15-second timeout. Hiding the tab aborts the request except for a tab watch with local notifications. Web Push uses the same DB lookups from a queue worker (see `alerts.md`). Returning refreshes the answer and drops readings
  fetched more than 90 seconds ago. A failed refresh clears the old forecast and its share text.
- On eligible domestic runs, opening `RunStops` requests `?train=ICE%20787&calls=1`. The server finds
  the DB run again, looks up the origin, then accepts exactly one matching German Transitous departure
  by train and planned date and time. The trip must match the origin and destination and, when available,
  DB's scheduled arrival. The client also checks the origin and departure against the visible run.
  A mismatch leaves the summary intact. No user-supplied trip IDs are accepted.
- DB supplies the endpoint clocks where available. Intermediate estimates require a real-time leg and
  `PREDICTED` on that event. A `PROPAGATED` delay does not qualify. Only the next scheduled arrival is
  marked. The board uses the existing Transitous allowance of 20 calls per minute per instance, a
  12-hour origin cache and 45-second trip and stop caches. Recheck with `tests/unit/live-train-variants.mjs`.
- `getPageStops` takes one train from the merged stop data created by `scripts/copy-search.mjs`.
  `OwnStops` uses departure for boarding, arrival for alighting. These are usual times across runs.
  A validated `?on=&off=` takes precedence over the whole run. A trip needs at least one reported end
  for a live label and a reported arrival for a live arrival share. Otherwise the shared link keeps the
  chosen stops. `tests/e2e/train-check.mjs` exercises both paths. Search uses `loadRouteStops` to avoid
  offering retired numbers from the archive. Claims still use the complete archive.

## What exists
- `api/live.js`: root Vercel Function (Node CJS, like `api/scribe-token.js`). `GET /api/live/?from=<site station name>&to=<site station name>` returns the long-distance trains (ICE IC EC ECE RJ RJX TGV FLX) leaving A for B in the next 2 h: planned departure, delay at A, platform (and whether it changed), cancellation, and the delay or cancellation at B. Source: DB Timetables API, `/plan/<eva>/<yyMMdd>/<hh>` for the schedule and `/fchg/<eva>` for changes, joined on the trip id (the id minus its trailing `-<stop index>`). The route comes from `ppth` (planned path) of the departure: B must be in it.
- Switches: `LIVE_ENABLED=1`, `DB_CLIENT_ID`, `DB_API_KEY` in Vercel env (Production). Off or missing = 200 `{ok:false,error:"disabled"}` and the page shows NO live block (nothing to fix in preview deploys). The key never leaves the function.
- Protection against the 60 calls/min Free plan: CDN `s-maxage=45` (no stale-while-revalidate: the browser would refetch in the background, doubled requests and 90 s old data), per-instance caches (plan hour 20 min, changes 45 s), a 40-calls-per-minute ceiling answering `busy`, 429 from DB pauses calls for 30 s. Only stations in `data/live-stations.json` are accepted (no open proxy).
- `data/live-stations.json` (76 stations of the route pages -> EVA + DB's own spelling) from `scripts/live_stations.py` (about 5 min, 1.1 s between calls; writes only if every station resolves). DB spells some stations differently (`Münster(Westf)Hbf`, `Frankfurt(Main)Hbf`, `Frankfurt(M) Flughafen Fernbf`, `Freiburg(Breisgau) Hbf`, `Halle(Saale)Hbf`, `Hamm(Westf)Hbf`, `Minden(Westf)`, `Köln Messe`, `Siegburg`, `Singen(Hohentwiel)`): the `PATTERN` table in the script holds them; /station/<pattern> answers 404, not an empty list, for unknown names, and plain "Frankfurt Hbf" finds only the S-Bahn level (8098105).
- `components/LiveBoard.tsx` (client island above "Next-to-time" on `RoutePage`): fetches once, refreshes every 60 s while the tab is visible, clears a failed refresh, renders nothing until the function answers. Strings `lib/dict/{en,de}/live.ts` (`live.*`, `footer.live`); credits line on How we measure.

## Single trains and saved trains (on main)
- `GET /api/live/?train=ICE%201541`: looks the train up in `data/live-trains.json` (`scripts/live_trains.py`, ~1 min: per train number over the last 2 months EVERY variant (origin+destination+departure time, MIN_RUNS=3 runs, times within 10 min merged) with its weekday bitmask and median minutes: item 0-7 = the main variant, item 8 = list of the others (ICE 624 ends in Düsseldorf, Köln or Essen on different days; the old single-pattern 50% rule dropped it, and ~140 numbers like it); only stations in live-stations.json, joined on the site's short name, minus the NO-LONG list). `runsNow()` lists the variants whose window is open (nearest first; up to 3 origins tried until DB has the trip); `/plan` of the origin for the departure hour finds the trip (match `tl c=` type AND `n=` number), `destOf()` picks the last station of TODAY's trip from that departure's `ppth` among the variants' end stations, `/fchg` at both ends gives delays; destination planned arrival from its plan hour (±20 min near hour edges). Trains from abroad use only the main variant (their `lead` was measured against it; live_trains.py keeps it first). Test: `tests/unit/live-train-variants.mjs` (mock DB, fixed clock). Window: 3 h before departure to 90 min after arrival, today's or yesterday's start, weekday bit must be set. Answer `{run:null}` outside the window.
- Building the table: group by origin+destination and take the mode of times; grouping by exact times drops half the trains because planned times shift by a few minutes between timetable versions. Use the same run key as the other scripts (`regexp_extract(id, '^(.*-\d{10})-\d+$', 1)`), not `train_line_ride_id`; inside an f-string the `{10}` must be doubled.
- NO-LONG station ids: some ids in live-stations.json answer `/plan` with only S-Bahn/regional trains (Düsseldorf Flughafen, Köln Messe/Deutz, Stendal Hbf, Wolfsburg Hbf). Probe every station id for long-distance types over three hours before trusting it ((local probe script, not kept), 1.1 s between calls) and keep the exclusion list in `live_trains.py`, `lib/liveChange.ts`, `lib/stations.ts`, and `api/live.js`.
- Station departure boards (`GET /api/live/?station=<site station name>`): returns up to `MAX_STATION_ROWS = 10` long-distance departures leaving that station within `-2..120` min, sorted by planned departure time, with changed-path (`cpth`) fallback to `ppth` for destination, platform changes, delays, and cancellations. Uses the same per-instance `plan` (4 hours) + `changes` cache (5 DB calls cold per station) and `s-maxage=45` CDN cache; rejects prototype keys (`Object.hasOwn`) and `NO_LONG` stations with `400`. UI: `components/StationLiveBoard.tsx` on the 74 live-covered station pages (`/station/[slug]` & `/de/bahnhof/[slug]`). Unit test: `tests/unit/live-station.mjs`.
- Coverage: ~840 trains (about half of searchable long-distance trains, 34 of 50 train pages); rare, irregular and foreign-origin trains have no lookup, so the box simply doesn't show.
- Gaps in DB's feed: a destination plan hour can be empty (Berlin Gesundbrunnen late evening), and an arriving train can be missing from a station's plan hour; show no line rather than a guess.
- UI: `components/LiveNow.tsx` (`useLiveAnswer`, refresh 60 s while visible), `SaveButton` + `lib/saved.ts` (localStorage `gp-saved-v1`, max 8, `gp:saved` event), `YourTrains` on home (max 4 live lookups per visit to protect the 60 calls/min budget).
- Train departure push rechecks only the selected dated DB departure via `dbEvent`. See `alerts.md` for eligibility, notification rules and testing.
- Change trains live (`?at=<station>&a=<train>&ta=<min>[&b=<train>&tb=<min>]`, `lib/liveChange.ts`): A's live arrival at the change station, B's live departure, spare minutes; answers only when A's planned arrival is 1 h ago..4 h ahead. "Days like today" uses per-pair bins of A's arrival delay (`LATE_BINS` in connections.py and liveChange.ts must match), widened to neighbours until >= 8 days, at most 3 bins in all (a 4-bin widening printed "16–60 min", which no rider reads as "like today"). UI and data rules: `change-trains.md` (Live section).

## Every searched train, next run, trains from abroad (950fb9b, c6f9bfe, 1 Nov 2026)
- All ~1,765 regular long-distance trains (ICE 224, ICE 221, ICE 1103...) now have their own static `/train/[slug]` and `/de/zug/[slug]` page (the 49 ranked trains use `UnitPage`; the rest use `SearchTrainPage` from the search shards). Only typo-corrected queries and unranked regional lines stay on `components/search/SearchResult.tsx`.
- Outside the live window `?train=` answers `{run:null, next:{pd, liveFrom}}`; `LiveNow` shows "Next: today 14:20 from München Hbf. Live times from 11:20." Unknown trains answer 200 `{ok:false,error:"unknown"}` (quiet console).
- Owner wants cross-border DB trains findable by their real start ("ice 221 from ams doesn't even show up. wtf?"). Open data has only German stops, so `scripts/foreign_origins.mjs` reads `ar ppth[0]` at the first German stop (eva from `data/border-stations.json`, scripts/border_stations.py) -> `data/foreign-origins.json` (merge, never shrink; finds only trains running today/tomorrow; ~25 min at 48 calls/min, background it; 134 found, ~135 missing incl. renamed numbers, rerun on a weekday). copy-search.mjs swaps the origin in ta.json and sets stops train field 4 (foreign origin index); routeSearch `fromForeign` boards at the first German stop; `lib/origins.ts` + `res.fromBorder` note. 20 verified border stations were added to live-stations.json; 15 answer no long-distance trains (Passau, Flensburg, Mönchengladbach, Hamburg 8098549 level...). Test: `tests/e2e/abroad.mjs`, `next-run.mjs`.
- Test URL pitfall: a typed route needs `&r=1` (`/?q=Köln to Berlin` alone shows "Nothing found" even on prod; the box adds r=1). Not a bug unless he hits it via a link.
- Next options offered: weekly origins rerun (cron), live delay on the foreign leg via DB's unofficial journey-planner API (bonus line only), foreign history = Europe league.

## Share today's status (3 Dec 2026)
- Why: about 60% of Search Console queries are a train plus "heute"/"live"; many searchers are picking someone up or
  telling someone when they arrive. The share icon now carries that message, so each share can bring a new visitor.
- Owner's call: upgrade the existing title-row share icon, no second button, no new visible text. While `LiveNow` shows a
  run it publishes it (`publishLive` in `lib/liveShare.ts`, a tiny store, so the page still makes one live request a
  minute); `components/TrainShare.tsx` reads it and swaps the icon's text, label ("Share today's status") and picture.
- The message (`liveShareText`, strings `lib/dict/*/liveShare.ts`, reviewed once by an independent German reviewer and
  applied): cancelled run; stop at the last station dropped; arrival late with DB's expected time and the planned one;
  "no delay reported" with the planned arrival; without an arrival time from DB, the departure plus "No arrival forecast
  yet." Past DB's arrival time it keeps the same wording: the clock passing the forecast is not proof of arrival, and the
  live box never says "arrived" either. A run known only abroad so far (`borderUnknown`) shares the train's record.
- The live message goes without the portrait card (a history picture next to today's status reads as a contradiction,
  and WhatsApp can drop the text when a file goes along). Clipboard fallback copies message + link ("Message copied.").
- Link: the plain static page URL, no parameter. The recipient lands on the same page and its live box answers "when
  does it arrive?" above the fold at 390 px (arrival leg ends at ~380-460 px of 844), so nothing was added for them.
- Counting: a share that the sheet or clipboard took is logged as `/out/share-live/<page path>` (Vercel Hobby has no
  custom events); closing the sheet logs nothing. Read it under Pages, filtered to `/out/share-live/`.
- Not done: the "Your trip" view (`?on=&off=`, `TripEnds`) still shares the record; arrival-intent copy for SEO was
  skipped: in the 28 days to 1 Dec only 3 of the top 1,000 queries (9 of 4,439 impressions, 0 clicks) used "ankunft",
  none "wann kommt" or "wo ist".
- Test: `tests/e2e/live-share.mjs` (mocked live, every state, EN + DE).

## Testing with the real feed
- `node --env-file=.env.local tests/tools/serve.mjs`: static out/ + the real `api/live.js` with the key loaded from the 0600 env file. `live-now.mjs` (15 checks) needs a SOON and an IDLE train slug chosen for the current Berlin time (compute from live-trains.json; the slug must have a train page). `livetrain.cjs` / `livechg.cjs` call the function in-process for quick probes.
- Late-evening testing mostly shows "no delay reported"; a late or cancelled render was not seen with real data, so check those states with the mock or at a busy hour.

## Data facts learned
- Local time stamps `yyMMddHHmm`. Berlin Hbf needs both EVAs 8098160 and 8011160 since the December 2026 timetable change. A cancelled stop has `cs="c"` on `<dp>`/`<ar>`; a new platform is `cp`; `hi="1"` marks a hidden entry (skip it).
- A train's change record exists only once DB has a prediction: many trains an hour ahead have none, so "no delay reported" is the honest wording, never "on time". The arrival delay at B appears only when B has a change record for that trip.
- The planned arrival at B comes from B's `/plan` for the hour of the predicted arrival and the two before it.
- Real data check (31 Oct, 11:55 UTC): Köln to Berlin showed FLX 1325 75 min late at departure and 54 min late on arrival; all returned in 0.2 s cold, 3 ms cached.
- DB's "Timetables" licence is CC BY 4.0: attribution (Deutsche Bahn AG, link, licence) sits in the block and on How we measure. The WBT terms page it points to did not answer from the VPS.

## Tests (gp/)
- `live-unit.cjs` (18): in-process checks of `api/live.js` against `mock-db.mjs` (port 4601): trains, regional filtered out, late/cancelled/platform/arrival-cancelled, caches reused, 400/405, DB 500 and 429, call ceiling, disabled. Start the mock first: `node mock-db.mjs &`.
- `live-flow.mjs`: with `LIVE_MOCK_RUN=1` and the test server started as `LIVE_MOCK=1 node serve-api.mjs 4600` (26 checks: EN+DE rows, refresh once a minute using a fake clock, failure state, desktop); without it, 3 checks that a switched-off deploy shows no block. `LIVE_REAL=1 node serve-api.mjs 4602` serves the real key for a look at real data (`live-real.mjs`).
- A crawl of many route pages calls `/api/live/` from each page and uses up the per-instance 40-calls-a-minute ceiling, so a live test run right after it sees no rows ("busy"): abort the call in crawls (`context.route('**/api/live/**', r => r.abort())`), and wait ~65 s or restart the test server before running `live-flow`.
- Pitfalls: Playwright's fake clock needs `page.clock.install()` BEFORE `goto`; a refresh test counts requests, so a stale-while-revalidate header shows up as extra background fetches.

## Review status
- German strings reviewed once by an independent subagent and applied (copy rules are in `german-copy.md`, live-status wording). The longest status line (German, "Ankunft: keine Verspätung gemeldet") is 89 px tall at 390 px: three lines, acceptable.
- Published to `main` (fd0748e) with the switch off; switched on later the same day (see Production setup). Pre-publish checks that were run: tsc, check-dict, full build, a 390 px crawl of all 1,574 sitemap pages (0 overflow, no live block, `/api/live/` = disabled). The live block with real data was NOT re-tested at publish time (the gp/ suites were gone). Not built: train and station pages, an "early/late vs usual" comparison next to each live row.
- Deploy marker for this release: `/api/live/` goes 404 -> 200 (`disabled`) about 3 min after the push. A page `grep` for the live block is not a marker (the block is client-rendered and absent while off).
- Local test server for the off state: serve `out/` plus `require("api/live.js")(req,res)` for `/api/live/` with the three env vars unset; the one console 404 on every page is `/api/scribe-token/` (a function the static server lacks), not a bug.

## Production setup (DONE 31 Oct 2026, 16:06 UTC)
- Set through the Vercel REST API, no dashboard: project `german-punctuality` , team `samarthums-projects`. The CLI token looks expired but `npx vercel whoami` refreshes `~/.local/share/com.vercel.cli/auth.json`. Then POST `/v10/projects/{pid}/env?teamId=..` (PATCH `/v9/projects/{pid}/env/{id}` if it exists) with `LIVE_ENABLED=1` (plain), `DB_CLIENT_ID` (encrypted), `DB_API_KEY` (sensitive, write-only), target production; then redeploy the current production build: POST `/v13/deployments?teamId=..&forceNew=1 {name, deploymentId, target:'production'}`, poll `/v13/deployments/{id}` (about 11 min). Values are read inside the script from the 0600 file, never printed.
- Verified live: `/api/live/` for Köln to Berlin returned `ok:true` with real trains, an unknown station gives 400, the route page shows the block at 390 px with no overflow and no console errors.
- Rollback: delete `LIVE_ENABLED` (or set 0) and redeploy; the page then shows no block.
- Open: the Free-plan terms of the DB API Marketplace for a public site were never read (the WBT terms page did not answer from the VPS); the 40-calls-a-minute ceiling is per function instance, not global.
- Original plan, kept for reference: add `LIVE_ENABLED=1`, `DB_CLIENT_ID`, `DB_API_KEY` to Vercel (Production only, Secret type for the key: branch previews sit behind Vercel login so they gain nothing, and the 60 calls/min Free quota is shared by every user of the key) in the dashboard, then redeploy (a deployment only sees variables that existed at build time); the CLI login on the VPS is expired. Project: german-punctuality (URL slug). The VPS Vercel config only holds a team id ((team id) in `~/.local/share/com.vercel.cli/config.json`); confirm the team slug in the dashboard. The key value is in `a local 0600 env file (not in the repo)` (never print it).
- After deploy, check once: `GET /api/live/?from=K%C3%B6ln%20Hbf&to=Berlin%20Hbf` returns `ok:true`, and one route page shows the block.

## "What now?" under the train live box (3 Dec 2026)
- `components/WhatNow.tsx`, mounted by `LiveNow` with `whatNow` on train pages (not the search card, not `TripEnds`).
  Shown only for a cancelled run or 20+ min expected delay; rules and copy in `docs/notes/compensation.md`.
- DB budget: the only extra call is ONE `/api/live/?from=&to=` per page view, and only when the train is cancelled or
  late 20+ before it leaves; same URL as the route page board, so the CDN (`s-maxage=45`) usually answers. The live
  box's own minute refresh does not refetch it. Station names: LiveNow shows "Frankfurt (Oder)", the endpoint wants the
  site key "Frankfurt" (`KEY_OF`); a foreign last stop answers 400 and the list just does not show.
- Test: `tests/e2e/whatnow.mjs` with the mocked tiers `late25`, `late70`, `late130` in `tests/fixtures/live.mjs`.

## Incoming train (9 Dec 2026)
- Why: riders check whether the train that turns into theirs is late ("for Amsterdam -> Düsseldorf I check the
  Frankfurt -> Amsterdam train"). Before a train leaves its first stop, `LiveNow` and `TripEnds` show one line above
  the departure: "Usually comes in as ICE 128 from Frankfurt (Main) Hbf: 24 min late, expected 13:53", and, only when
  that arrival plus the usual turnaround is later than what is reported for this train, "The train usually needs 8 min
  to turn round, so expect it to leave around 14:01." (`components/Inbound.tsx`, strings `live.inbound.*`, German
  reviewed once and applied).
- No source names the set: DB's coach-sequence API answers OPS_BLOCKED from the VPS and from the owner's Mac, the GTFS
  feeds have no `block_id`, Transitous trips carry no rotation. So `scripts/inbound.py` reads it from delays: X ends at
  S, Y starts there 5-180 min later; on days X arrived 5+ min after Y was due (a "test"), the same set forces Y to
  leave about X's delay - gap + turnaround late ("hit": between +2 and +30 of that). A pair needs 15+ paired days, 3+
  tests, 70%+ hits, and no other train ending at S with 3+ tests and 50%+ hits. `turn` = median minutes Y needed after
  X's real arrival on hit days. Germany from the 12 Parquet months (Y's first stop must be a live station), Amsterdam
  from Rijden de Treinen (first/last stop = the row with only a departure/arrival; a diverted run lists stops out of
  order). Checks: split halves (Dec-May vs Jun-Nov) agreed on all 26 trains both could decide; the nearest arriving
  train is often wrong (ICE 127 at Amsterdam: ICE 128 from Frankfurt, 69 min, 16 of 18 tests; the Berlin train 37 min
  before scored 0 of 10). `tests/data/verify_inbound.py`: 107 pairs, 0 differences.
- Live (`inboundNow` in `api/live.js`): German S from DB (`dbEnd`: plan hour + the `fchg` already fetched for the
  origin), S abroad from the incoming train's Transitous trip (`transitousTrip`, 2 calls, 45 s cache). Nothing is
  shown when today's arrival is more than 15 min from the usual gap (a new timetable may change the pairing), when the
  train starts elsewhere today (DB lists an arrival at S), after it has left, or when the lookup fails.
- Real check (9 Dec, 12:00): ICE 127 page and Amsterdam -> Düsseldorf trip showed ICE 128 +24; ICE 1095 <- ICE 1094 at
  Frankfurt, ICE 1556 <- ICE 1557 at Dresden, ICE 14 <- ICE 15 at Frankfurt all matched today's plan.
