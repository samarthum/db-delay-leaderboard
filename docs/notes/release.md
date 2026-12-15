<!-- Working notes carried over from the agent's project notes; paths point into this repo. -->
# Release checklist (publish to production)

Vercel deploys on a fast-forward push to `main`. The owner has given standing approval for verified
releases. Publish after the required reviews and checks without asking for confirmation unless the owner
has requested a hold. Destructive rollbacks and force-pushes still require explicit approval.

1. Branch is committed (`git status --short` empty), `npm run check` (`tsc --noEmit`, `check-dict.mjs`, `check-brand.mjs`), full build (`npm run build`), `python3 -I tests/tools/seo-check.py out --all` (5,322 pages), `python3 tests/tools/secretscan.py`, and the Playwright E2E suites (`tests/e2e/pages.mjs`, plus `home-today.mjs`, `cross-border.mjs`, `last7.mjs` when relevant) pass at 390 px, 320 px, and 1280 px with zero horizontal overflow and zero console errors. A full cold build plus suites can exceed foreground caps: run in the background.
2. `git fetch origin && git merge-base --is-ancestor origin/main <branch>` must succeed; then `git push origin <branch>:main` (never force). Also push the branch if working off `main`.
3. Verify the Vercel production deployment reaches `READY` for the pushed SHA (typically 2–4 min warm, up to ~10 min if all share cards redraw) and spot-check live URLs (including `/version.txt` or a changed route).
4. Scale the production check to the change. Local suites already proved code and data; production only verifies the deploy itself. Keep production checks light — repeated full sweeps can get the VPS IP challenged by Vercel (403).
5. Report what was verified on production and what was not (real phone share sheet, Google result look, social card rendering).

## Minimum green bar for a small release
- `npm run check`, `npm run build`, `python3 -I tests/tools/seo-check.py out --all`, and `tests/e2e/pages.mjs` (plus `tests/tools/crawl-overflow.mjs` when changing shared layout/typography).
- Dirty tree before publishing: read `git diff`; clean temporary build outputs (`out`, `.next`, `public/search`, `public/last7`, `public/og/months`, `test-results`) so only intended changes are committed.

## Old tabs after a deploy (version skew)
- The site redeploys at least daily (the last-7-days job pushes `data/last7.json` every morning), so a tab left open
  overnight runs an old build against a new one. Owner, Android Chrome, Nov 2026: a route tap from the search page did
  nothing until the page was reloaded; not reproducible from a fresh load.
- What Next 16 does by itself (static export): every soft navigation fetches the target's `index.txt`; its `b` field
  is the build id, and a mismatch makes the router do a full page load (`fetch-server-response.js`,
  `doMpaNavigation`). Reproduced locally (build A open, `out/` swapped for build B, tap): that fallback works for link
  taps, search suggestions, Back then tap again, and also with `NEXT_DEPLOYMENT_ID` set (the Vercel Skew Protection
  mode: constant build id, the RSC payload then has no `b` and every soft navigation becomes a full load). Next's
  `deploymentId` / Skew Protection relies on a response header or deployment routing that a static `out/` on Vercel
  does not give us, so it is not the fix. The one way found to get a dead tap: a soft navigation whose data request
  never answers (flaky phone network, a request the edge holds): Next waits forever and the address does not move.
  Production itself could not be checked from the build sandbox (403), so the exact production trigger is unproven.
- Guard (`lib/deploy.ts`, `components/shell/DeployGuard.tsx`, `app/version.txt/route.ts`): each build gets an id
  (`GP_BUILD_ID` in `next.config.mjs`, also `data-build` on `<html>`) and serves it at `/version.txt`. When the tab
  comes back (visibilitychange, focus, back/forward restore; at most once a minute, none in the first minute after a
  load) it fetches that file; if it names another build, every later tap (window capture listener for links; `softGo`
  for `router.push/replace` in Search and OwnStops) is `location.assign` to the same address. A tap during the check
  waits for it. Any soft navigation that leaves the address unchanged for 8 s becomes a full load to the target. No
  loop: a full load is the new build. Normal taps: no extra request.
- Test: `tests/e2e/skew.mjs` (builds twice with `next build`, ~1 min each warm, then ~30 s of browser checks; or
  `SKEW_A=dir SKEW_B=dir`). It leaves `out/` as a test build: run `npm run build` again before other suites.
  The guard sets `data-guard="on"` on `<html>` once its listeners are attached, and the test waits for it after each
  load: `networkidle` can arrive before hydration, and a "back to the tab" event dispatched earlier was missed (the old
  flaky "one version check (0)", 2-9 of 58 checks in most runs). The test deletes the two ~900 MB builds it makes
  (/tmp is RAM-backed on the VPS; 13 leftover builds held ~11 GB before this).
  Against the old code it shows Next's own fallback (one wasted data request, then a full load) and the dead tap on a
  hung data request.

## Production sweeps are rate-limited
- Vercel's bot protection challenged the VPS IP (403, `x-vercel-mitigated: challenge`, "Failed to verify your browser") on every page, for curl and real Chromium alike, after a day of repeated full sweeps (prod_check over ~3,400 URLs plus ~10 browser suites, several times). Run the full sweep once per release, not once per fix; test fixes against the local server.
- For the deploy marker, poll the direct URL with a browser User-Agent every ~45 s in a background process with notify, and fall back to the outside reader only on 403 (the block can lift on its own). When blocked, do not hammer it. Check through an outside reader: `https://r.jina.ai/https://zugmonitor.de/<path>` returns the real page and data files. Report "site fine, VPS blocked" and ask the owner to open the page on his phone if a visual check is needed.

## Report hygiene
- Never state the result of a visual check that returned no answer (an image check sometimes returns only the image). Re-measure in the browser, and if a claim was made before it was verified, say so.
- Lead with what is live vs on a branch vs preview-only; give one decision for the user.
