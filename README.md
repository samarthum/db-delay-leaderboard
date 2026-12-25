# Zugmonitor

[![On GitHub's Eye View](https://img.shields.io/badge/on-GitHub's_Eye_View-39d0ff)](https://johnnythetank.github.io/githubs-eye-view/#layers=germany-station-delays)

> Picking this up? Read [AGENTS.md](AGENTS.md), [docs/STATUS.md](docs/STATUS.md) (live features, build, tests, env), [docs/ROADMAP.md](docs/ROADMAP.md), and [docs/RULES.md](docs/RULES.md).

A mobile-first, bilingual (English + German) site that shows how late Deutsche Bahn trains are today and over the last 12 months.

The repo is called `db-delay-leaderboard`. The site is branded **Zugmonitor** and lives at
`https://zugmonitor.de` (formerly "German Punctuality" on `german-punctuality.vercel.app`, which redirects there with a 308).

- **Live status & trip lookup:** today's departure and arrival delays from Deutsche Bahn's Timetables API (plus cross-border stops via Transitous), saved trains ("Your trains") and recent lookups on home.
- **Train pages (~1,765 regular long-distance trains):** `/train/<slug>/` and `/de/zug/<slug>/` with live status, usual departure–arrival timetable, last-7-days strip, weekday breakdown, cross-border leg view (`?on=&off=`), and full monthly/stop charts + share cards on the 49 ranked trains.
- **Route pages (761 pairs):** `/route/<slug>/` and `/de/strecke/<slug>/` with average delay, 15+ min and DB 6+ min shares, live departure board, inline departure-time picker (`?t=HH:MM`), and portrait/wide share cards.
- **Station pages (82 hubs):** `/station/<slug>/` and `/de/bahnhof/<slug>/` with average arrival delay, live long-distance departures (74 live-covered hubs), and direct routes.
- **Regional lines (44 ranked), Rankings, Network map, Monthly report cards, Yearly recap, Change trains & Compensation:** connection-making odds between real train pairs (`/change/`, `/de/umsteigen/`), plain-language refund calculator (`/compensation/`, `/de/entschaedigung/`), frozen monthly report cards (`/month/<YYYY-MM>/`, `/de/monat/<YYYY-MM>/`), and generated Open Graph + portrait share images (`scripts/og.mjs`).

## How the data is computed

`scripts/compute.py` (Python + DuckDB) reads the monthly Parquet files of
[piebro/deutsche-bahn-data](https://github.com/piebro/deutsche-bahn-data) and writes `data/stats.json`,
`data/monthly.json`, `data/stations.json`, `data/trains/<slug>.json`, `data/lines/<slug>.json`, and the search shards in `data/search/`. Additional scripts (`stops.py`, `routes.py`, `connections.py`, `compensation.py`, `freeze_month.py`, `abroad_history.py`, `last7.py`) produce the remaining committed JSON files. The site builds purely from committed `data/` files, so a site build never needs the raw Parquet data.

- **Window:** latest 12 full published months (currently `2025-11` to `2026-10`; at least 1,000 distinct stations per month).
- **Scope:** long-distance types ICE, IC, EC, ECE, RJ, RJX, FLX, TGV, WB; regional lines starting with RE, RB, IRE, MEX, RS, FEX. Night trains (NJ, EN), S-Bahn, buses, and replacement trains are excluded from rankings.
- **Run & delay:** one train number on one scheduled day, assigned to the month of its scheduled first departure. Delay is arrival delay in minutes at the run's last non-cancelled stop (ordered by planned time, then stop number), clamped to `[-10, 600]` minutes.
- **Cross-border history:** per-stop history abroad from the Netherlands (Rijden de Treinen), Belgium (Infrabel), and Switzerland (opentransportdata.swiss Ist-Daten v2) in `data/abroad-history.json`, using the same window and clamp rules.
- **Ranking pool:** long-distance trains with >= 100 measured runs; regional lines with >= 1,000 measured runs. Train numbers with identical routes and planned start times are merged under the shortest number.

Verify the headline against an independent query (needs local Parquet files):

```bash
python3 scripts/check_headline.py --data-dir ~/dbdata
```

## Run it locally

Requires Node 20.9+ and, for offline data jobs, Python 3.12+ with `scripts/requirements.txt`.

```bash
npm ci
npm run check        # tsc --noEmit, dictionary EN/DE parity, brand icon parity
npm run dev          # http://localhost:3000
npm run build        # prebuild (share cards + search assets), then Next.js static export into out/
npm run serve        # serves out/ on :4599 (use `node --env-file=.env.local tests/tools/serve.mjs` for live API)
npm test             # Playwright E2E suite (tests/e2e/pages.mjs)
```

For local live status testing, create a git-ignored `.env.local` with `LIVE_ENABLED=1`, `DB_CLIENT_ID`, and `DB_API_KEY`.

Recompute offline history data:

```bash
python3 -m venv .venv && .venv/bin/pip install -r scripts/requirements.txt
.venv/bin/python scripts/compute.py --data-dir ~/dbdata \
    --stations-csv ~/dbdata/trainline-stations.csv
```

## Automated data refreshes

- **Monthly history (`.github/workflows/monthly.yml`):** runs daily 2nd–10th (07:37 UTC, plus manual dispatch). When a new full month lands on Hugging Face, it runs the full pipeline (`compute`, `stops`, `routes`, `connections`, `compensation`, `abroad_history`, `freeze_month`), independently verifies every file family (`tests/data/verify_monthly.py`, `verify_abroad_history.py`), gates coverage/sizes, and commits to `main`.
- **Daily last-7-days (`.github/workflows/last7.yml`):** refreshes `data/last7.json` daily from piebro's raw API archive with independent verification (`tests/data/verify_last7.py`).
- **Weekly stops abroad (`.github/workflows/abroad.yml`):** refreshes `data/foreign-stops.json` from Transitous every Wednesday.

Details: `docs/notes/data-pipeline.md`.

## Deploy on Vercel

Imported with the Next.js preset (`output: 'export'` into `out/`) plus two Vercel Functions in `api/`:

- `api/live.js` — live DB Timetables + Transitous proxy (`LIVE_ENABLED=1`, `DB_CLIENT_ID`, `DB_API_KEY` in Vercel Production env vars; without them it returns quiet `{ ok: false, error: "disabled" }`). Protected by Vercel Firewall rules on `/api/*`.
- `api/scribe-token.js` — ElevenLabs Scribe token minting for voice search (switched off unless `VOICE_ENABLED=1`).

## Switching domains

The canonical site URL lives in `lib/site.ts` and reads `NEXT_PUBLIC_SITE_URL` (default `https://zugmonitor.de`). Canonicals, `hreflang`, Open Graph images, sitemap, `robots.txt`, and `llms.txt` all derive from it. Because it is inlined at build time, changing it requires a redeploy.

## Attribution

- Data: Deutsche Bahn via [piebro/deutsche-bahn-data](https://github.com/piebro/deutsche-bahn-data), CC BY 4.0
  (monthly Parquet files for history, raw API files for last 7 days; station names from `config/eva_to_station_name.json`, MIT).
- Live status: Deutsche Bahn AG, Timetables API, CC BY 4.0. Abroad: [Transitous](https://transitous.org/sources/)
  (open data of each country's railways, OpenStreetMap ODbL), used under its non-commercial, open-source usage policy.
- Stops abroad of cross-border trains: [Transitous](https://transitous.org/sources/) timetables (same policy).
- History at stops abroad: Netherlands [Rijden de Treinen](https://www.rijdendetreinen.nl/en/open-data) train
  archive, CC BY 4.0; Belgium [Infrabel](https://opendata.infrabel.be/explore/dataset/stiptheid-gegevens-maandelijksebestanden/)
  monthly raw punctuality files, CC0; Switzerland [opentransportdata.swiss](https://opentransportdata.swiss/en/terms-of-use/)
  Ist-Daten v2, under the opentransportdata.swiss terms of use.
- Station coordinates: [Trainline stations](https://github.com/trainline-eu/stations) (ODbL).
- Map outline: [Natural Earth](https://www.naturalearthdata.com) (public domain), simplified by `scripts/germany_outline.py`.
- Font: Archivo (SIL OFL, licence in `scripts/fonts/OFL-Archivo.txt`).

Not affiliated with Deutsche Bahn.

## Licence

Code: MIT (see `LICENSE`). The data files in `data/` are derived from the sources under Attribution and keep
their licences: train data CC BY 4.0 / ODbL, DB Timetables API CC BY 4.0, Transitous (see https://transitous.org/sources/),
`data/abroad-history.json` CC BY 4.0 (Rijden de Treinen), CC0 (Infrabel), and opentransportdata.swiss terms of use.
