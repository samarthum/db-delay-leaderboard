# Search and answer-engine optimisation (SEO / AEO)

Added 4 Nov 2026, right after the move to https://zugmonitor.de. Everything is generated from the same data and
dictionary as the pages, so the structured data and the text files cannot disagree with what a visitor reads.

The commute planner has two indexable pages, `/commute/` and `/de/pendeln/`. Home, Arrive by
and eligible route pages link there. Route and deadline presets use a fragment, stripped
from analytics. Keep personal variants out of the sitemap and IndexNow. Check the linked
set with `node scripts/indexnow.mjs --dry --linked=/de/pendeln/ --linked=/commute/`.

## Timetable pages (22 December 2026)

Verified schedules use the existing train URL, including returning services. Initial HTML includes
the observed service date and the endpoints. Timetable-only services use the directory and normal
language alternates, with no synthetic monthly average. A dropped URL goes back to the retired list
unless history still supports it. Check `node scripts/indexnow.mjs --dry --trains` before submitting
the published set. Google recrawl requests are separate. Compare fixed query and page cohorts after
recrawling and keep all Search Console exports outside the repository.

## What is in place
| Piece | Where | Notes |
| --- | --- | --- |
| JSON-LD | `lib/jsonld.ts`, `components/PageLd.tsx` | `pageLd()` = WebPage (or CollectionPage / FAQPage) + BreadcrumbList for every page; `siteLd()` = Organization + WebSite + Dataset, home pages only. Name, description, image and language come from the page's own `Metadata`, so they equal the visible `<title>` / description. `<` is escaped in the script tag. |
| FAQPage | `lib/methodFaq.ts` | The Method page renders from `methodItems()`, and the FAQ structured data and `llms-full.txt` use the same list. Google shows FAQ rich results only for government and health sites now; the markup is for answer engines. |
| Dataset | `siteLd()` | CC BY 4.0, temporal coverage from the data window, variables measured, a JSON distribution (raw `data/stats.json` on GitHub), a ready-made citation string. |
| `llms.txt`, `llms-full.txt` | `lib/llms.ts`, `app/llms.txt/route.ts`, `app/llms-full.txt/route.ts` | llmstxt.org format: headline numbers, page map (EN + DE), top routes / trains / lines, how to cite, the Method Q&A. Says plainly that today's live delay is not in the static text. |
| `robots.txt` | `app/robots.ts` | Search crawlers (Googlebot, Bingbot, OAI-SearchBot, Claude-SearchBot, PerplexityBot, Applebot), user-triggered fetchers (ChatGPT-User, Claude-User, Perplexity-User) and training crawlers (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot) named and allowed; `/api/` disallowed for all. To opt out of model training later, move the training bots to `Disallow: /`; search and user fetchers can stay allowed. |
| Titles | `lib/dict/{en,de}/seo.ts`, `routes.ts` | Keyword first, as people search: "ICE 1541 delays: live today, 50 min avg" / "ICE 1541 Verspätung: heute live, Ø 50 Min."; live wording only when `hasLiveTrain` / `hasLiveRoute` is true (otherwise history-only average minutes). A regional line carries its route (two lines can share a name, "RE 1"). Long route titles omit the `· Zugmonitor` suffix above 62 chars. German reviewed by independent reviewers. |
| `/more/` | `lib/seo.ts` (`noindex`) | Unlinked, out of the sitemap, now `noindex, follow`. |

Already good before this change (kept): canonical + hreflang pairs with x-default on every page, sitemap with language
alternates (5,322 URLs after adding all long-distance trains, station hubs, and monthly report cards), Open Graph and Twitter large-image cards, full server-rendered text (no JS needed to read a
number), one `<h1>` per page, `lang` on `<html>`, trailing-slash URLs.

## Checks
- `python3 -I tests/tools/seo-check.py out --all` after `npm run build` (builds without share images are fine for it).
- `node tests/e2e/seo.mjs` against the test server.
- After deploy: fetch `https://zugmonitor.de/llms.txt`, a route page's JSON-LD, and run the Rich Results Test and
  validator.schema.org on one route page and the Method page.

## Status & intentional omissions
- Google Search Console (`sc-domain:zugmonitor.de`) and Bing Webmaster Tools (`https://zugmonitor.de/`): verified and
  `/sitemap.xml` submitted (re-submitted 30 Nov 2026 after expanding to 5,322 URLs).
- `german-punctuality.vercel.app` (the project's own address, which Vercel never lets you delete) redirects to
  zugmonitor.de with a host-based 308 in `vercel.json`, so only one address is indexed. Search Console's "Change of
  address" tool is for moving a verified site and is not needed: the old host was never a Search Console property.
- No `SearchAction` (sitelinks search box): the search box is client-side with no `?q=` result page worth indexing.
- No per-route `Dataset` or `Place` markup: thousands of near-identical datasets add noise, not signal.

## Answer-first pages (1 Dec 2026)
- Search Console baseline (28 days to 1 Dec 2026): 305 clicks, 10.9k impressions, avg position 12.8; 870 indexed,
  854 "Discovered, currently not indexed" (crawl budget / authority, not quality: only 1 crawled-not-indexed).
  Non-brand queries with demand: "unpünktlichster zug deutschlands", "unpünktlichste züge deutschland",
  "durchschnittliche verspätung deutsche bahn minuten", train numbers.
- Rankings (`RankingPage.tsx`): the lead is the answer, terse and linked: most delayed train, route, regional line.
  Recap: worst and best month added as two rows of the facts list (from `monthly.json`). A visible FAQ was tried
  and cut the same day: it restated the page. Owner rule: every line must fight for its place, no explanatory
  subtext; put the answer in the copy the page already has instead of adding Q&A blocks.
- Titles: ranking carries the window's last year ("... in 2026"), recap leads with the average minutes and says
  "long-distance" (the figure excludes regional trains). Titles over 62 chars drop the "· Zugmonitor" suffix.
- German: `{span}` renders "Nov. 2025 bis Okt. 2026", so mid-sentence it needs "Von {span} ..."; RE is "der", RB
  "die", so write "die Linie {line}".
- Manual GSC "Request indexing" works from the header inspect box (the `/inspect?id=` deep link 404s), one URL per
  call; IndexNow takes a JSON POST of a URL list with the key in `scripts/indexnow.mjs`.

## "Zug verspätet / ausgefallen: was tun?" (3 Dec 2026)
- Decision: ONE new guide for the cancellation case (`/de/entschaedigung/zug-ausgefallen/`, `/compensation/train-cancelled/`,
  registry `lib/compGuides.ts`, so sitemap, hreflang, llms files and the Compensation page list pick it up), and no
  separate "Zug verspätet: was tun" page. The delay intent ("bahn verspätung entschädigung", "60 minuten verspätung
  erstattung", "zug verspätet was tun") is the main Compensation page's (calculator + the "Dein Zug hat gerade
  Verspätung?" ladder): a second page for it would split the same queries. A cancellation had no page (the Zugbindung
  guide names it as one trigger), its rules differ (no money for the cancellation itself), and GSC already shows
  "zug ausgefallen entschädigung", "bahn zugausfall", "zug fällt aus geld zurück" with impressions but 0 clicks.
- Internal links: every train page with enough data links the Compensation page and the cancelled + Zugbindung guides
  from the static fold (`TrainRights.tsx`, in the HTML though closed); the live block links the guide of its tier.
- The per-train fold summary carries the train's own 60+ share, so the ~3,000 pages do not repeat one boilerplate line;
  the rule sentence inside the fold is the same everywhere and kept to one sentence.

## FlixTrain hub (Dec 2026)
- `/flixtrain/` + `/de/flixtrain/`: "FlixTrain delays: how late FlixTrain runs" / "FlixTrain Verspätung: Wie
  pünktlich ist FlixTrain?", H1 "FlixTrain delays" / "FlixTrain Verspätung" (the searched words). `CollectionPage`, not
  `FAQPage`: the page lists trains and has one rights fold, not a set of questions. FLX train pages are titled
  "FlixTrain FLX 1237 delays: …" (`brandedTrainName` in `lib/flixtrain.ts`), so a search for the brand plus a number
  finds them. In the sitemap with the archive pages (its figures change monthly). The hub has its own share card
  (`flixtrain.png` from `scripts/og.mjs`, alt = the card's sentence) drawn from the same figures as the page
  (`getFlixHub` in `lib/data.ts`; the 60+ shares until `data/types.json` exists); with neither it keeps the home card
  and its alt. Meta description and the llms line describe the same view (ICE+IC with `types.json`, ICE alone without).
  Search opens the hub for the brand with the words people add ("flixtrain pünktlich", "zu spät", "fahrgastrechte",
  "ausfall", "zugausfälle", "entschädigung bei flixtrain", "live", a year next to such a word: "Pünktlichkeit 2026")
  and offers it while the next word is typed ("flixtrain v…"); the word list is `HUB_EXTRA` in `lib/flixtrain.ts`,
  and `tests/unit/flixtrain.mjs` checks that no station name or FLX number opens it.

## Retired pages: Search Console "Not found (404)" (7 Dec 2026)
- Cause: the 2 Dec monthly refresh moved the 12-month window and 264 slugs (207 trains, 52 routes, 5 lines) fell under
  their thresholds; each had an EN and a DE page in the earlier sitemap. With `dynamicParams = false` the static export
  simply did not build them, so Google, re-crawling the old sitemap, got 404s. 8 more came from the Nov 2 and Nov 5
  refreshes. Today's sitemap had no 404 (every URL in it was built) and no built page linked to a dropped one.
- Many dropped routes are busy pairs just under 4,000 measured long-distance trips (threshold flapping), and cross-border
  routes drop when the weekly timetable abroad lists fewer than 3 trains.
- Decision: keep each address as a `noindex, follow` page answering 200 (`components/pages/RetiredPage.tsx`), not a
  404 and not a redirect to a different page: people reach these from bookmarks, "Your trains" and old search results,
  and the page may come back next month. A 404 for removed content does not hurt rankings and the Search Console rows
  clear once Google re-reads the sitemap; the page is for people. Self-canonical, hreflang pair, no JSON-LD, not in the
  sitemap or llms files. Where an equivalent live page exists (a regional line whose slug moved, a train relabelled
  with the same number and ends, a route's other direction) the page links it.
- Not covered: station pages also use `dynamicParams = false` and could drop the same way (none has so far).
- The lead sentence (also the meta description) names what was measured: "Too few long-distance trips were measured on
  this route in the last 12 months to show figures here." (routes), "Too few trips were measured …" (trains, lines),
  "Our current data has too few direct long-distance trains on this route …" (cross-border: under 3 trains in the
  stops data, which is not the same as the timetable). A moved line: "This line now has a new page with its current
  figures."; a train relabelled with the same number and both ends (EC 172 now RJ 172, 9 on 7 Dec 2026): "This train is
  now listed as {name} and has a new page with its current figures." Both link the live page and drop the search box.
  German reviewed (two rounds): "Fahrten im Fernverkehr", never "Fernfahrten"; "direkte Fernzüge" as on cb.desc.
- `tests/tools/seo-check.py` skips the FlixTrain checks for FLX slugs in `data/retired.json` (they have no figures).

## Search Console pass (8 Dec 2026)
- 28 days to 6 Dec: 1.23k clicks, 45.4k impressions, CTR 2.7%, position 10.3. Train pages 46% of impressions ("ice NNN
  heute live", position ~7), route pages 21%. 107 "zug {A} {B}" queries (e.g. "zug hannover dortmund", "zug berlin
  bochum") had 1,585 impressions at position 25-40 and 7 clicks. Regional line pages ranked 5-12 with no links but
  the 10 on Rankings. The hotel/taxi and season-ticket guides had ~5 inbound links each.
- Route titles now lead with the towns as searched: "Zug Hannover → Berlin: Verspätung heute live, Ø 26 Min." /
  "Hannover → Berlin train delays: live today, 26 min avg" (" Hbf" dropped in titles only; H1, description and
  breadcrumbs keep the station names). Same for cross-border routes, where a station abroad takes its town's name
  in the page's language ("Zug Prag → Berlin", "Prague → Berlin"; map `TOWN_ABROAD` in `lib/seo.ts`; add new
  foreign end stations there). No duplicate titles (checked over all routes).
  Watch the "zug {A} {B}" positions and the route pages' "Verspätung" queries for two to four weeks.
- Links: Rankings lists every regional line (top 10, the rest in a closed list) and links the FlixTrain hub; a
  night train's rights fold (planned arrival 21:00-04:00, ~165 trains) also links the hotel/taxi guide; commuter
  pages link the season-ticket guide. Test: `tests/e2e/internal-links.mjs`.
- Not done, on purpose: the "bloated" /routes/ and /trains/ directories are 57 KB and 84 KB over the wire (brotli);
  their size is the Next RSC payload repeated next to the HTML, and the long lists sit in closed folds. The German
  Compensation hub ranks ~78 against DB, consumer groups and news for head terms; canonical and hreflang are right.

## Train and station links (13 December 2026)

- `StationTrains` keeps the first 12 by measured runs and includes the remaining numbers as links
  in an HTML disclosure. Searching the local list by number or type and number also covers that fold.
- `UsualStops` reads the same prebuilt per-train records as the stop picker. The clocks are the existing
  usual arrival and departure values. It aligns them to the offset day for overnight trips. A new
  origin, an earlier terminus, overlapping times, an offset discrepancy over two minutes or a dwell
  of an hour or more switches to an alphabetical list of stations seen on past runs.
- The initial export has 1,023 timetables and 358 lists per language. 190 other train pages have too
  few stops for this section. Only names with a matching station hub become links. No new URLs.
- Check every reciprocal pair in static HTML with `python3 -I tests/tools/station-links.py` after
  build. The initial result was 10,017 pairs in each language across 1,375 trains and 83 station pages.

## Arrival and change-time tools (15 December 2026)

The canonical addresses are `/arrive-by/`, `/de/ankunftszeit/`, `/transfer-times/` and `/de/umstiegszeit/`.
All four have language alternates, sitemap and llms entries, structured breadcrumbs and static answers.
The two route directories link to the planner. Supported route pages point to their specific route in the
fragment. Personal variations stay out of the sitemap. The change tool and station pages link to the
transfer comparison.

For a targeted submission use the matching local export and the verified live sitemap. Example command:
`node scripts/indexnow.mjs --live --dry --linked=/de/ankunftszeit/ --linked=/arrive-by/`.
Removing `--dry` sends the new addresses and canonical pages that link to them from the main content.
Omitting all `--linked` options retains the previous full-sitemap behaviour. Acceptance confirms receipt
only. Google Search Console and Bing Webmaster Tools have the existing sitemap.

## Train alerts (15 December 2026)

Use `node scripts/indexnow.mjs --live --dry --linked=/de/zugalarm/ --linked=/train-alerts/`
with the matching export. After production verification remove `--dry` once. Includes the two
landing pages and their main-content referring pages. Never submit the personal stop parameters,
the setup fragment, push endpoints or analytics paths. Both languages link back to the directory.

## Weekly results in train HTML (17 December 2026)

Use the already merged endpoints from `public/last7` for the static page. The client
checks the index and reuses matching data by date and revision. Only a selected
trip requests a calls file. The same destination checks, missing-day marks, measured
counts and expiry rules apply. The live reading remains separate. The default weekday
commute example also renders at build time.

Run `node scripts/indexnow.mjs --live --dry --trains` to check the canonical train
set after publishing. Omit `--dry` once for a train template change. Google discovery
uses the existing sitemap and internal links. The 15 December title groups stay fixed.

## Live ICE title and description test (15 December 2026)

The Search Console query sample ending 6 December includes many searches for an ICE number
with "heute" or "heute live". The new titles lead with that day's lookup and omit the historical
average beside it. Both ranked and unranked pages keep the historical figures on the page.
The description names the route and asks riders to check DB reports and alert availability.

The test covers only ICE numbers in both the current directory and live lookup list. The high bit
of a multiplicative hash of the number in `lib/trainSearchTest.ts` gives a stable assignment in
both languages. Never assign by visitor or crawler. ICE 1541 and 1033 use the new copy. ICE 558
keeps the previous copy. The full SEO check verifies the split, schema and live eligibility.
Existing URLs were already in the 15 December sitemap. No new submission is required for variants.

After building, use Node 24+ and the signed-in Vercel CLI to run
`node scripts/train-growth.mjs 2026-12-16 2026-12-29 > /tmp/zm-after.json`. Keep reports private.
Dates are inclusive UTC. Compare with 1–14 December. Use the same URLs on both sides if a
timetable refresh changed coverage. The primary metric is Google Search Console web clicks
by canonical URL. Check impressions, position and CTR on mobile and desktop, allowing for crawl
lag. Vercel counts pageviews referred by google.com, a separate signal. Compare changes from
each group's own baseline. Holiday demand, route disruptions and small samples limit conclusions.
The daily alert columns are aggregate actions and must be excluded from pageview totals.

## Earlier train comparison (22 December 2026)

The bilingual study and planner share one static URL per language. Route pages open a
qualifying time using a fragment. The CSV and per-route files stay out of the sitemap.
Submit the canonical pages and linking routes after verifying production with
`node scripts/indexnow.mjs --live --linked=/earlier-train/ --linked=/de/frueherer-zug/`.
IndexNow receipts do not confirm Google indexing. Check both URLs in Search Console.
