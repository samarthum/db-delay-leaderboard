<!-- Working notes carried over from the agent's project notes; paths point into this repo. -->
# Data pipeline: Parquet -> stats, stops, routes

Source: monthly Parquet in `$GP_PARQUET` (piebro/deutsche-bahn-data, CC BY 4.0), window set by `data/stats.json`. DuckDB venv: `python (with duckdb)`. Order: `compute.py` -> `stops.py` (~30 s) -> `routes.py --data-dir DIR` (~35 s) -> `arrivals.py --data-dir DIR` -> `connections.py` -> `compensation.py` (needs routes.json) -> `npm run build` (prebuild runs og.mjs ~50 s and copy-search.mjs). `scripts/monthly.py run --data-dir DIR` runs these in order; the monthly job does it for you (below).

## Stop order: planned time, then stop number (Nov 2026, owner's yes)
- Every place that picks a run's first/last stop or the previous/next stop orders the stop rows by planned time
  (arrival, else departure), then stop number (`STOP_ORDER` in compute.py; stops.py, routes.py, connections.py and
  compensation.py import it; live_trains.py and last7.py apply it in their own queries). NOT by stop number alone: rows
  numbered 100 and up are appended after the planned list (diversions: ICE 953 via Magdeburg 100 / Stendal 101 before
  Berlin Hbf 8; repeated stations: ICE 504 lists Berlin Hbf as stop 10 and 100), ~4.2% of long-distance runs, so "last
  stop by number" was a mid-route stop. piebro's reference query year.py still uses the number; the site does not.
- A station listed twice in a run at the same planned times (same station NAME, planned arrival and departure) is ONE
  stop: the row with the lowest stop number is kept (by name, not id: the copy usually carries Berlin Hbf's other id,
  tief / oben; by id the first real dry run found only 2 such groups), before anything is counted (run delay, cancelled, per-stop counts in
  stops.json, previous/next stop). `ONE_ROW_PER_STOP` in compute.py. Not applied to stations.json (arrivals per station
  id over all rows; ROADMAP).
- Rows without any planned time sort last (the monthly files hold none: `probe_direction.py` counts them).
- Independent re-implementations, not imports: verify_monthly.py (lowest number per group by window min, last stop as
  "latest planned arrival, then highest number" in two steps, first station by a text key), check_headline.py (grouping),
  verify_bins.py, verify_last7.py (plain dicts), compare_monthly.py, and a plain-Python one in test_monthly.py.
- The run delay is still "the arrival delay at the last stop that was not cancelled and has a planned arrival"; only
  which stop is "last" changed. Before/after on real data: `docs/notes/monthly-log.md` ("Last stop by planned time").

## Monthly refresh (.github/workflows/monthly.yml, since Nov 2026)
- When: daily 07:37 UTC on the 2nd-10th, plus `workflow_dispatch`. `scripts/monthly.py plan` says act=true only when the
  last finished month's `monthly_processed_data/data-YYYY-MM.parquet` is on Hugging Face AND `data/stats.json` ends
  before it; otherwise every later step is skipped (no-op, idempotent). It replaced `refresh.yml`, which re-ran
  `compute.py` alone (new stats beside old routes, stops, connections).
- Fallback (Dec 2026): if piebro has not published by the 3rd, the VPS timer `gp-fallback.timer` (05:30 UTC, 2nd-10th;
  `scripts/selfbuild/fallback.sh`, run from the VPS checkout; data in `~/gp-selfbuild`) rebuilds the month from his
  `raw_data` (`scripts/selfbuild/fused.py`, ~7 min; setup in `scripts/selfbuild/README.md`) and
  attaches it to the GitHub release `monthly-fallback`. `compute.list_remote()` adds release files for months newer
  than his newest, so `plan` and the download need no change. Once he publishes, the timer diffs ours against his
  (EXCEPT ALL both ways), removes our asset when identical, and exits 1 (`state/YYYY-MM.different`) if not. Oct 2026:
  identical (15,211,477 rows).
- Window: compute.py keeps the latest 12 published months with full station coverage (`PUBLISHED_MONTHS`, 1,000+
  stations); `--until <plan month>` keeps a later (partial) file out. Oct 2026 makes it Nov 2025 - Oct 2026 (12 months;
  Oct 2025 was partial); from then on it rolls (start and end move one month).
- Merge per field: every history file is rewritten for the new window by the current scripts (all their fields come
  from them: checked by the gate, which fails if any key path or record position of a committed file vanished). The
  RULES' "never overwrite wholesale" is about a local window that differs from the committed one; here it is the whole
  published window by construction.
- Verify (fails the job on any difference): `tests/data/verify_monthly.py` recomputes from the Parquet, with no shared
  code, stats/monthly (both categories), every train and line page, every search record of every kind (incl. the
  latest months), stations, a sample of stops.json trains, every route and every route row (and that none runs the
  other way), the change-time ladder of the two busiest stations, compensation; `tests/data/verify_bins.py`
  (connection pairs, 5 trains, kept cases or the busiest); `scripts/check_headline.py`.
- Recompute (`gh workflow run monthly.yml -f recompute=true`, Nov 2026): `plan --recompute` acts on the COMMITTED window
  (until = its last month), for a rule change; same download, pipeline, verifiers and commit (message "data: recompute
  window ..."); the gate runs `--expect recompute`: window unchanged, runs per month unchanged in every month (a run's
  existence does not depend on where it is measured), monthly averages move at most 2 min and measured counts at most
  5%. `tests/data/compare_last_stop.py` writes the before/after into the job summary. Pull-request dry runs without a
  new month use the same `recompute` expectation (a PR may change a rule).
- Gate (`monthly.py gate --old <copy of data/>`): window contiguous and end +1 month (start same or +1, 12 at most);
  every file names the same window; months both windows hold and whose source file has the same size are unchanged,
  except the OLD window's last month, which may shift a little (runs that start on its last evening and end after
  midnight take their final stop from the new month's file; Oct 2026: 57 of 30,497 long-distance runs, average
  18.458 -> 18.471 min): at most 1% of runs and measured runs and 0.5 min, `EDGE_MAX_*` in `monthly.py`; the note on a
  partial month (`window.skipped`) may disappear once that month's file has left the 12 published months;
  the new month's runs within 0.75-1.33x the median month, 80%+ measured; route pages, train/line pages, search units
  per kind, stops.json trains, connection stations and arriving trains, stations: at most 10-60% gone (per family)
  and not shrunk; no route row backwards; median route trips new/old 0.8-1.3; sizes 0.7-1.5x and under caps. It prints
  what changes (headline, route pages gone/new, biggest route moves, train pages gone/new) into the job summary.
- Commit: only `data/{stats,monthly,stations,stops,routes,connections,connection-pairs,connections-daypart,compensation}.json`
  and `data/{trains,lines,search}/*.json`, as github-actions[bot], `git pull --rebase` then push to main (4 tries),
  only from main. Pull requests touching the pipeline get a dry run (summary, artifact `monthly-data`) and the route
  fix re-run on the committed window (`tests/data/compare_routes.py`).
- Tests without network: `tests/data/test_monthly.py` (synthetic months from `tests/data/monthly_fixture.py`, incl. a
  train whose stop numbers run backwards on Wednesdays; also the job's first step). Log: `docs/notes/monthly-log.md`.
- Not in the job: `live_trains.py` / `border_stations.py` (read the last two months; live lookups) and share images
  (drawn by the Vercel build).

- Pages the refresh drops: the "Retired pages" workflow runs right after it and adds them to `data/retired.json`, so
  their addresses keep a noindex page (STATUS, "Automation"; `docs/notes/seo-aeo.md`). Nothing in this job changes.

## Search records: latest months (field 17, Nov 2026)
`data/search/s-*.json` records (not the `n-*.json` number lists the ROADMAP item named) end with
`[[month, measured runs, avg], ...]`: the last 3 window months for long-distance trains, the last 1 for regional lines
and train numbers (3 for all 34k records would add a third to every shard, measured ~+34% gzip; 1 adds ~10%). Same
numbers as a train page's monthly series. The card shows "<month>, the latest month we have: ..." (strings `res.lately`,
already reviewed for the train page) only for the window's last month with 8+ runs (`LATEST_MONTH_MIN_RUNS`,
`lib/searchCore.ts`, also used by the train page); old data without the field shows no line.

## stops.py (per-stop delay, drives route search)
- Train numbers are reused for unrelated services and the source starts the same train at different stops. Keep a stop only when its planned time of day is stable (>=80% of runs within 30 min of the median) and it is served in >=30% of the busiest stop's runs. Order stops by median planned minute, not by position from the first recorded stop. Dropped numbers still work by number search.
- A station can have several ids (Berlin Hbf): merge by NAME.
- Trains with few runs are kept (>=3 measured) but show "few trips" instead of a percentage below 20 measured runs: a search that hides a real train looks broken.
- The source records only stops inside Germany. Foreign places exist only as `final_destination_station`. A train whose runs mostly (60%) end at one label that is not a German station gets that label as a 4th field (`foreign` list in stops.json); its delay is measured at the last stop in Germany and the page must say so. German labels that look foreign go in `NOT_ABROAD`. Trips that START abroad are not covered.

## Arrival deadlines (15 December 2026)

`scripts/arrivals.py --data-dir DIR` reads the route directory and the same raw months. For a listed direct
train, use the first scheduled departure from A and the last scheduled stop at B, within 12 hours and
strictly after departure. Keep the exact planned time pair, never the route's estimated arrival derived
from median journey time. Group by planned arrival day (Monday to Friday or Saturday and Sunday).
Cancelled departures at A or arrivals at B count once as failures. Otherwise exclude missing arrival
times and delays outside the existing clamp. Early arrivals count in minute zero since every deadline
is at or after planned arrival. Even if the arrival crosses midnight the recorded delay uses full dates.

`data/arrivals.json` holds one entry per route with rows of
`[train, departureMinute, arrivalMinute, weekdays, weekend]`. Each sample starts with the total,
cancellations and recorded arrivals from the last three window months, followed by alternating delay
minutes and counts. Require 20 recorded arrivals, three in those recent months, after applying any day
filter. Cancelled trips cannot satisfy the threshold. Include them in the denominator of the displayed
share. Exclude patterns with too little evidence. The period is the same rolling window as the route pages.

Monthly runs generate this file immediately after routes. `tests/data/verify_arrivals.py DIR` recounts
every histogram and eligible key from raw files using ordered aggregates and timestamp differences.
The monthly workflow runs that independent check and the size and window checks before updating main.
Static exports under `/arrival-data/` carry the window month in each filename. The planner preloads only
its initial example and requests one small route file when needed. A failed request never shows the
previous route's results for the new selection.

## routes.py (one page per ordered city pair)
- Direction by PLANNED TIME (Nov 2026): a run counts for A -> B when its last row at B is planned after its earliest
  departure at A. Stop numbers (`train_line_station_num`) run against the direction of travel in a few runs per train;
  the old `seq(A) < seq(B)` rule put 241 rows of trains running B -> A on 97 A -> B pages (ICE 517 on Ulm -> Düsseldorf,
  15:15 -> 11:20) and counted those runs in the pages' runs/trips/shares/cancelled/train count while the right
  direction missed them. compensation.py mirrors the rule; the curve (stops between A and B) uses times too.
- Built straight from the raw runs, NOT from stops.json: stops.json drops trains whose number is reused for different services, so a stops.json-driven version missed pairs entirely (Hamburg to Berlin: the source has 242 trains on the pair, stops.json kept 51 with both stations) and undercounted others. A run counts for A -> B only if it stops at A (with a departure) and later at B; delay = arrival delay at B. Pooling each train's arrivals at B counts runs that never stopped at A (Koeln->Berlin: 8,208 vs 6,163).
- Page rule: both stations have >=2000 runs ("major"), >=4000 measured arrivals (sticky since Jan 2027: a route that already has a page, in the previous routes.json or in retired.json, keeps it while it has >=3500; new routes still need 4000, so busy pairs near the line stop dropping in and out each month; a sticky pair never takes a slug from a busier pair of the same short names), recent (last 3 months) planned time >=35 min (drops hops and pairs no train serves any more), >=2 listed trains with their own figure (>=20 measured runs); league (rank) needs >=10000. Coverage is a threshold choice, not a data limit: lower numbers add many pages that rest on few trips; page count drives build time and image count.
- The share on the page counts ALL measured runs of the pair; the train list shows only trains that still run regularly (>=3 runs in the last 3 months, planned departure within 30 min of the usual in >=80% of them). `unlisted` = measured trips on other trains; the method line must say so, otherwise the list looks like it disagrees with the headline.
- Also store the 6-minute share (DB's own "punctual" rule) next to the 15-minute one so the 15 cannot be called spin.
- Search shows the page's exact numbers for pairs that have a page (`public/search/routes.json`: `{slug: {l, n, t}}`) and opens the page; search still lists more trains (rare ones) for pairs it renders inline.
- Changing the page rule changes published numbers (existing pages shifted by up to ~2.5 points when reused-number runs were included) and can retire pages: say so when reporting.
- Station display names go through one rule in two places: `short()` in routes.py and `shortStation()` in lib/routeSlug.ts. Change both.

## Verify before shipping
- Recompute a few new numbers straight from the Parquet with a separate DuckDB script (no shared grouping code) and compare runs, measured and late share exactly. Done for per-stop, abroad (last German stop) and route numbers.
- Compare any two places that show the same number (search vs page): round to the same precision before concluding they differ.
- An independent check must reproduce the pipeline's scope rules too, not only its arithmetic: runs belong to the month of their scheduled START and only window months count, so a naive recompute over all rows of the files differs by a trip or two (22,469 vs 22,468) and looks like a bug in the pipeline.
- `scripts/compensation.py` (60+/120+ minute shares: network, month, type, route) follows the same definitions and aborts unless its route pairs reproduce routes.json exactly; see `compensation.md`.

## DuckDB / shell pitfalls
- Put DuckDB queries in a .py file: the command guard blocks a shell command that names a big .parquet path as a scannable script.
- Aggregates cannot be nested (HAVING avg(x = any_value(y))): compute the share in a subquery and join.
- `arg_max(col, seq)` skips rows where `col` is NULL, so several `arg_max` columns on one station can come from DIFFERENT rows (a station listed twice in a run, e.g. Berlin tief and oben, gave a cancelled stop row plus a later row with no delay, which looked punctual). Take the whole last row instead: `qualify row_number() over (partition by run, name order by seq desc) = 1`. Cross-check any such table against an independent query.
- Diagnose a missing pair by following the real trains through each filter (dropped entirely / unstable planned time / rare stop) before touching thresholds; the cause is usually a data-shaping filter, not a threshold.
- Python `%` formatting breaks when a label contains `%`; use f-strings in check scripts.
- A pipe to tail/head hides the real exit code: when a step prints failure words, re-run it unpiped.

## Recurring domestic plans (22 December 2026)

The twice-daily last7 job reuses the same DB Timetables archive and service-week date.
Keep the three files together when refreshing manually. From the repository root, with the
raw download in `$RAW`, the verified new week in `$WEEK` and the Python requirements installed, run

```sh
python3 tests/data/test_service_plans.py
python3 scripts/service_plans.py --week "$WEEK" --raw "$RAW" --previous data/service-plans.json --out "$PLANS"
python3 tests/data/verify_service_plans.py --raw "$RAW" --json "$PLANS"
cp "$WEEK" data/last7.json
cp "$PLANS" data/service-plans.json
node scripts/retired.mjs --since '1 second ago' --commit HEAD
node tests/unit/retired.mjs --no-out
node tests/unit/service-plans.mjs
```

Set `$PLANS` to a new temporary filename. The weekly checks below must also pass before replacing files.

- A service needs three distinct starts in the last seven service days on the same pair of endpoints.
  Take the latest complete plan for the most frequent pair. Repeated endpoint variants carry weekday
  bits and wall minutes from the service date, including minutes beyond midnight. A one-day diversion
  cannot change the headline. Exclude ambiguous runs, incomplete station sequences and international
  anchors handled separately. Hidden arrivals or departures stay unavailable for passenger selection.
- The builder uses DuckDB and lxml. An independent PyArrow and ElementTree pass compares the whole file.
  A date regression, fewer than 400 plans, loss of more than 30% of the previous train set or growth above
  50% stops publication. Review warnings for large shifts and newly encountered hub identifiers.
  A failed workflow leaves the previous files in place. Check archive completeness and XML fields
  before relaxing any thresholds.
- `lib/servicePlans.cjs` applies the result to live windows and stop lists. Existing history is joined on
  station name. Never infer measurements for a new stop. The monthly files and historical route examples
  remain separate. Verify the weekly and timetable dates agree when diagnosing stale results.

## Last 7 days (scripts/last7.py -> data/last7.json, daily)
Per long-distance train number and service day: departure delay at the first German stop, arrival delay at the last
German stop, cancelled, or no data. Shown on every train page and search card (`components/LastWeek.tsx`). Runs daily in
GitHub Actions (`.github/workflows/last7.yml`); tests `tests/data/test_last7.py` (fixture), independent check
`tests/data/verify_last7.py`, UI `tests/e2e/last7.mjs`.

### The raw files (inspected Nov 2026 from piebro's code; Hugging Face was blocked from the build sandbox)
- Path `raw_data/year=YYYY/month=M/day=D/date_YYYY-MM-DD_hour_HH_HH....parquet`. The FOLDER is the UTC day of the
  fetch (piebro's runner clock, `datetime.now()` on GitHub Actions); the FILE NAME is the plan date and the Berlin plan
  hours it holds. One fetch run that covers hours of two dates writes two files (and fetches `fchg` twice). Older files
  may be named `.../day=D/hour_HH_HH.parquet` (same meaning).
- Columns: `timestamp` (fetch time, naive, UTC), `url`, `api_name`, `query_params`, `response_data` (the raw answer),
  `status_code` (a STRING, "200"), `error`, `duration_ms` (+ year/month/day partition ints). One row per API call.
- `api_name` values used: `timetables/v1/plan` (url `.../plan/<eva>/<yyMMdd>/<HH>`: the planned stops of one station
  and hour) and `timetables/v1/fchg` (url `.../fchg/<eva>`: every known change at a station, about 6 hours back).
  Also `station-data/v2/stations` and `fasta/v2/facilities` (ignored). Failed calls have another status code.
- XML: `<timetable station="..."><s id="<trip>-<yyMMddHHmm start>-<stop no>">` with `<tl c="ICE" n="123" t="p" .../>`
  (type, number; t="e" extra train), `<ar>` / `<dp>` with `pt` planned, `ct` changed time, `cs` status (c cancelled,
  p planned/reinstated), `clt` cancellation time, `ps="a"` additional stop, `ppth` planned path; `<ref><tl/></ref>` in
  fchg names the train a replacement replaces. fchg entries usually have no `tl`: they are matched to the plan by id.
  Times are Berlin wall clock.
- Schedule (piebro `fetch_and_upload_data.yml`): cron 03:17, 09:17, 15:17, 21:17 UTC, but real runs land about 3 a
  day, 4-11 h apart (late Oct 2026: ~00:30-02:00, ~09:00-11:00, ~15:00-21:00 UTC; GitHub skips or delays cron runs).
  Each run fetches the plan for the Berlin hours from 10 h back to 2 h ahead that are not on Hugging Face yet (repairs
  gaps, so plan hours are almost never missing), plus one fchg per station (~5,400 stations, categories 1-7), then
  uploads (one Hugging Face commit). A week of raw files is ~1.5 GB (about 40 files of 3-66 MB).

### Rules (same as piebro's monthly stop table + compute.py)
Decision (Nov 2026, owner delegated to the coordinator): a 7-day cell is measured EXACTLY like a day of the site's
11-month history, which comes from piebro's monthly processed files built from these same raw answers. Consistency
with the numbers already on the site beats a stricter rule nobody else applies. Proof: `tests/data/compare_monthly.py`
(PR dry run, a September 2026 week against `data-2026-09.parquet`; result in `last7-log.md`).
- Stop rows: latest plan snapshot per stop id, latest fchg snapshot per id among those that carry a change (piebro's
  filter), full outer join; changed time = fchg `ct`, else the planned time (a stop with no change record counts as no
  delay: say "no delay reported"); cancelled = `cs == "c"` if `cs` is set, else `clt` present (reinstated is not
  cancelled); replacement = tl t="e" or a `ref`; additional = ps="a". Rows with no time at all are dropped (as in the
  monthly files).
- Scope: compute.py's long-distance types (ICE IC EC ECE RJ RJX FLX TGV WB), no replacement trains. A run is all stops
  with the same `<trip>-<start>` id prefix; it belongs to the day of its scheduled start (min planned time); delays
  outside -10..600 min are not measured (null). A number running twice on one day keeps the earlier run (logged).
- Departure = the first stop with a planned departure; arrival = the LAST stop with a planned arrival (the planned
  final German stop, cancelled or not); first and last by planned time, then stop number, a station listed twice at the
  same planned times counted once (the monthly history's rule since Nov 2026; compare_monthly.py reads piebro's file
  with the same rule and reports how many ends "by stop number" would move). This differs on purpose from the 11-month figure, which measures
  at the last stop actually served: a rider at the final stop needs to see "cancelled" there.
- Whole run cancelled = every timed stop cancelled -> "x". An end stop cancelled -> that end "x".
- Window: the 7 newest COMPLETE service days. A day is complete once a change list exists from 10:00 Berlin the next
  day (piebro's 09:17 UTC fetch): the last trains arrive after midnight, overnight ICEs about 07:00-08:00, and fchg
  keeps an event only ~6 h. The newest complete day is yesterday at best.
- "?" only for true holes, where the plan answer itself is missing at an END of the run: (a) a stop with a change
  record but no plan record (not an extra stop; matched by ride id, such entries rarely name their train) numbered
  before the run's first departure or after its last arrival (still by stop NUMBER against the chosen ends' numbers:
  such a stop usually has no planned time; a missing row numbered 100+ therefore marks the day "?", the cautious side), or the run has no such end at all; or (b) a plan hour no
  raw file holds within 2 h before the first or after the last planned stop (the real end may sit in that hour).
  Since 17 December 2026, (b) alone can be ruled out by the train's own plan. After deduplication
  the stops must be numbered 1 through N in planned order, with at least two stops. The first
  has only a departure, the last only an arrival, and all others have both in the plan itself.
  A change record cannot supply the evidence. Case (a) still takes precedence.
  A hole between the ends alone leaves both endpoints measurable as in the monthly build. The per-day missing
  plan hours are in `gaps`. A day with no run in the data is null, as the monthly build would also have nothing.
- Known bias, the same as in the 11-month history (disclosed on "How we measure"): fchg holds an event only ~6 h, and
  fetch runs are often 8-11 h apart. A delay announced and over inside such a stretch is never seen; the stop keeps its
  last forecast, or its planned time if no change list ever held it (fixture: ICE 100 on 27 Oct reads the 4-min
  forecast, really 9; ICE 300 departs "0", really 6). Until Nov 2026 such runs were "?" (a 7 h fetch-gap rule), which
  on real data left 1 of 7 days with 300+ measured runs (Actions run 41328492652); the rule was dropped, not tuned.

### Output and size
`{"asOf", "dataTo", "days": [7 ISO dates], "gaps": {date: [Berlin hours]}, "stations": [names], "trains": {"ICE 123":
[usual first stop idx, usual last stop idx, [7 cells]]}}`; a cell is null (no run in the data), "x", "?", or
[dep, arr] (minutes, "x" or null), with [dep, arr, first idx, last idx] when that day's ends differ from the usual
(an index of null = the usual stop, -1 = that day's run had no such stop, e.g. no stop with a planned departure;
`copy-search.mjs` turns -1 into null, so the site shows "–" in the usual row).
Every long-distance number seen in the week is in it, so every card (not only the 50 train pages) has it. Measured
with a synthetic week at full scale (1,732 trains, the real station list): 124 kB, 40 kB gzip. `copy-search.mjs` splits
it into `public/last7/<first two digits>.json` (~1-2 kB each, like the search shards) plus `index.json`; a missing file
gives an empty index (no 404 in the console).

### Seven days at the selected stops (12 December 2026)
The additional `calls` map records seven days per train in the same file and uses the same service day,
earliest run, cancellation, gap, deduplication and ordering rules as the endpoint rows. Each day is null
(no run), "?" (gap), or an ordered list of [station index, departure, arrival]. Station ids for intermediate
stops follow the existing ids. The initial week ending 10 December kept every existing endpoint cell.
Only trip views request `public/last7/calls-NN.json`, with NN from the first two digits. A date mismatch
with the index hides the result. International endpoint supplements apply only to the whole-train view.

`tripWeek` in `lib/last7.ts` needs two unique stops in order and both events. A missing, repeated or reversed
pair produces a gap. A cancellation at boarding excludes the arrival from that trip's average. A cancelled
arrival still leaves the boarding time visible. Negative arrival delays contribute zero minutes. Counts at
6 and 15 minutes share the same denominator of measured arrivals. With fewer than two, use the existing
one-day or no-arrivals sentence. The whole-train claim shortcuts use terminal data, so they remain in
the whole-train view. Run `tests/e2e/train-check.mjs` for the switch between views.

### Verify
`tests/data/verify_last7.py` re-derives the window, the missing hours and every endpoint and intermediate stop for a sample (all train pages,
a sample with cancellations or "?", a spread of the rest) with regular expressions and plain dicts (no lxml, no
DuckDB), and the workflow refuses to commit on any difference. `tests/data/compare_monthly.py` (pull requests only, a
separate job) checks the rule itself against piebro's monthly file; on the fixture, piebro's own
`parse_monthly_xml.py` + `create_monthly_data_release.py` agree with last7.py on 79 of 79 ride ends. `scripts/last7.py --check` gates the commit: 7
consecutive days, asOf at most 4 days old and never older than the committed one, 600+ trains, 3+ days with 300+
measured runs (relaxed from 5 in Dec 2026 so a multi-day upstream fetch outage does not freeze the strip once fetches resume), under 400 kB for endpoint data and 2 MB overall.

## Per-train compensation counts (3 Dec 2026)
- `scripts/compensation.py` adds `trains {"<type> <number>": [measured, n60, n120]}` to `data/compensation.json` (delay at
  the train's last stop, same run scope as the search index). It needs the search shards of the same run (`--search`,
  default `data/search`; the monthly job passes its output folder) and aborts unless every long-distance search record's
  measured runs and 15-minute share reproduce. First added by merging only the new field into the committed file (all
  other fields were byte-identical to a fresh run); `verify_monthly.py` recounts it. Locally `verify_monthly.py` needs
  `TMPDIR` on disk (/tmp is a 13 GB tmpfs and the regional step spills more).

## Per-type figures (5 Dec 2026, data/types.json)
- `scripts/compute.py` (`type_stats`) writes `data/types.json` from the same DuckDB table `r` as `stats.json`, with the
  headline's definitions by construction: runs = every long-distance run of the type, measured = a valid delay at the
  last stop (-10..600 min), late = measured with 15+ (also 6+ and 60+), avg = mean of measured delays, cancelled =
  whole run cancelled / runs. Per type (`types`, only types with runs) and per pool (`groups`, today `ICE+IC`), each with
  a month series over the window. `stats.json` is untouched, so the merge-only rule for committed files holds.
- Verify: `tests/data/verify_monthly.py` recounts it from its own ride extraction (integer sums per type and month,
  re-summed in Python per type and per pool) and fails on any difference; `monthly.py gate` checks that the types add
  up to `stats.json`'s long-distance runs and measured runs, that every series covers the window, and that each type
  `compensation.json` lists has the same measured runs and (to one decimal) the same 60+ share, since
  `compensation.py` counts the same runs with its own code. Both the verifier and the gate also require the one pool to
  be exactly `{"ICE+IC": ["ICE", "IC"]}` (the page labels it "ICE and IC"; recounting from the file's own member list
  alone would accept any pool). The fixture runs some FLX trains, so the pool differs from the long-distance total, and
  `test_monthly.py` plants an ICE-only pool with self-consistent figures. The gate's job summary prints the FLX, ICE,
  IC and ICE+IC lines of the new file.
- Producing it on a branch: a manual `monthly.yml` run on any branch other than `main` is a dry run like a pull request
  (`gh workflow run monthly.yml --ref <branch> -f recompute=true`): same pipeline, verifiers and gate, the diff summary
  and the `monthly-data` artifact, never committed. Take only the new file from the artifact (merge-only rule). Dry
  runs queue per ref (`monthly-refresh-<ref>`); runs on `main` keep the group `monthly-refresh`, so a dry run never
  replaces a scheduled main run waiting in the queue.
- Only the FlixTrain hub reads it (`getTypes()` in `lib/data.ts`, ignored unless its window equals `stats.json`'s). Until
  the first run writes it, the hub falls back to `compensation.json` `types` (FLX/ICE 60+), which `verify_monthly.py`
  already recounts, and only while that file's window equals `stats.json`'s (`getFlixHub`). Train-level search records are no substitute: they cover 5,859 of FLX's 6,048 measured runs.

## Earlier train comparison (22 December 2026)

`scripts/arrivals.py` extends the existing monthly file with a matched map per route. Each
pair contains two indices into that route's ordered timetable rows, a weekday array and a
weekend array. Each array starts with the number of dates with both arrivals recorded in
the latest three months by run start. Then each date contributes two delays in minutes.
Early arrivals count as zero and a cancelled origin departure or destination arrival as -1.

Use two different train numbers with exact schedules, same-day legs and departures 1 to 60
minutes apart. Join on the planned local arrival date. Omit missing or ambiguous observations.
Require both arrival times on at least 20 shared dates, including three recent dates. Apply
these thresholds again within the selected day group. Known cancellations are additional
dates and count as misses. Both scheduled arrivals must fall within the three hours up to
and including the deadline. Pick the latest qualifying departure, then the closest earlier
departure, breaking schedule ties by sample size before computing the two success counts.

The weekday 10:00 study uses one pair per direction. Each direction has equal weight regardless
of frequency or the size of the difference. It describes the historical timetable. Run
`python tests/data/verify_arrivals.py "$PQ"` for independent date intersections and all outcomes,
then after the build run `node tests/unit/earlier-train.mjs` for export, threshold and preset checks.
