# Delay alerts: the waitlist (Dec 2026)

Delay alerts by email are not built. What exists is an honest waitlist on every train page: one line, an email field
and a button, saying alerts are coming and that we write once when they start. It is fully OFF by default: the form is
not in the HTML and the API refuses (503, nothing written) until the owner switches it on.

## What is where
| Part | File |
| --- | --- |
| Form on ranked and search-built train pages (EN + DE), last block of the main column | `components/AlertSignup.tsx`, `AlertSignup.module.css`, used in `components/pages/UnitPage.tsx` |
| API: `POST /api/alerts/` | `api/alerts.js` (CommonJS, like `api/live.js`; `require("@vercel/blob")` works) |
| Flag, controller details, privacy version | `lib/privacy.ts` |
| Privacy page `/privacy/`, `/de/datenschutz/` (draft) | `components/pages/PrivacyPage.tsx`, `app/(en)/privacy/`, `app/(de)/de/datenschutz/` |
| Export, erase one person, retention purge | `scripts/alerts-export.mjs` |
| Tests | `tests/unit/alerts.mjs`, `tests/unit/alerts-export.mjs` |
| Strings | `alert.*`, `privacy.*`, `seo.privacy.*` in `lib/dict/{en,de}.ts` |

## Gates (all three must be passed before anything is collected)
1. `NEXT_PUBLIC_ALERTS_ENABLED=1` at build time renders the form (`ALERTS_UI` in `lib/privacy.ts`). Unset: no form,
   no privacy page (the route renders the site's not-found page), nothing links to it.
2. `ALERTS_ENABLED=1` at run time lets `api/alerts.js` write. Unset: `503 {"ok":false,"error":"disabled"}`, no write.
3. A build with the form flag on FAILS while `CONTROLLER` in `lib/privacy.ts` still holds `[NAME]`, `[ADDRESS]` or
   `[CONTACT EMAIL]`, so the privacy page cannot ship with placeholders. For a local look at the draft only:
   `ALERTS_PRIVACY_DRAFT=1 NEXT_PUBLIC_ALERTS_ENABLED=1 npm run build` (page is `noindex` and says "Draft"). Never set
   `ALERTS_PRIVACY_DRAFT` in Vercel.

Cost while off: Turbopack keeps a statically imported client component in the page's script list even when it never
renders, so train pages load the form's small chunk (about 1.4 KB gzipped JS plus 1.2 KB CSS) without using it.
`next/dynamic` did not change that (tried). Acceptable for now; revisit if the waitlist stays off for long.

Why not "unlinked and noindex": an unlinked page is still public at its URL. Rendering it only with the flag on, and
failing the build while placeholders remain, means production can never serve the placeholders.

## What is stored, and what is not
One private blob per signup: `alerts/<yyyy-mm>/<uuid>.json` (UTC month), written with
`put(path, json, { access: "private", contentType: "application/json", addRandomSuffix: false })`:
```json
{"email":"rider@example.de","train":"ice-1541","on":"Köln Hbf","off":"Berlin Hbf","lang":"de","createdAt":"2026-12-05T10:00:00.000Z","consentVersion":"2026-12-05"}
```
- `email` trimmed and lowercased; `train` the page slug; `on`/`off` the page's `?on=&off=` stop names or `null`;
  `consentVersion` is `PRIVACY_VERSION` (`lib/privacy.ts`, equal to `CONSENT_VERSION` in `api/alerts.js`, unit-tested).
  Change both when the privacy text changes in substance.
- Never stored or logged: IP address, user agent, referrer, cookies. On a store error the function logs only the error
  name. Vercel's own platform request logs still exist (see the privacy page, "Hosting").
- The browser remembers the slugs you signed up for in `localStorage` (`gp-alerts-v1`, max 50) so the page shows the
  thanks line again. Nothing else.
- No server-side dedupe (a write cannot cheaply check the list); the export dedupes by email + train.

## API rules (`api/alerts.js`)
Order: flag (503) -> POST only (405, `Allow: POST`) -> same origin (403) -> `Content-Type: application/json` (415) ->
body at most 2 KB (413, by `Content-Length` and by bytes read) -> JSON object (400) -> honeypot `website` non-empty:
`200 {"ok":true}`, nothing written -> validation (400 with `error` email | train | stops | lang) -> per-instance guard
(429) -> write -> `200 {"ok":true}`; store failure `500 {"ok":false,"error":"server"}`. Every answer `Cache-Control: no-store`.
- Email: length 6-254, local part at most 64, dot-atom local part, labelled domain with a 2+ letter (or `xn--`) TLD.
- Train: `^(ice|ic|ec|ece|rj|rjx|tgv|flx|wb|nj|en)-\d{1,5}[a-z]?$` (the shape of every train page slug; the exact set
  lives in 6 MB of search shards, too big to bundle into the function).
- Stops: both or neither, different, at most 80 characters of letters, digits, space and `' ( ) , . / -`.
- Same origin: `Origin` (or `Referer` when there is no Origin) must be the request's own host, zugmonitor.de / www,
  `VERCEL_URL`, `VERCEL_BRANCH_URL` or `VERCEL_PROJECT_PRODUCTION_URL`; `localhost` / `127.0.0.1` only when
  `VERCEL_ENV` is not `production` (so `next dev` and `tests/tools/serve.mjs` work).
- Rate limit: the in-function guard allows 20 writes a minute PER WARM INSTANCE (no IP kept). It is a backstop only.
  The real limit should be a Vercel Firewall rule. Hobby allows 3 custom rules and 2 are used; the owner adds the third
  in Vercel Dashboard -> project `german-punctuality` -> Firewall -> Configure -> New rule:
  name `Rate limit /api/alerts/ per IP`; If Request Path starts with `/api/alerts`; Then Rate Limit, fixed window
  60 s, 5 requests, key IP, action Too Many Requests (429). Not changed by this branch.

## Switching it on (owner's steps)
1. Fill `CONTROLLER` (name, postal address, contact email) in `lib/privacy.ts`. Have the privacy text and the German
   strings reviewed (`docs/notes/german-copy.md`; legal review like the compensation copy). Consider an Impressum and a
   site-wide footer link to the privacy page (not built; owner to decide).
2. Vercel Dashboard -> Storage -> Create -> Blob -> choose **Private** access (and, if a region is offered, Frankfurt
   `fra1`, where the functions run) -> connect it to project `german-punctuality` (Production, and Preview if wanted). Connecting adds
   the store's credentials (`BLOB_READ_WRITE_TOKEN`, or `BLOB_STORE_ID` for OIDC) to the project; the SDK picks either
   up, no code change. A public store will reject `access: "private"` (500).
3. Project -> Settings -> Environment Variables: `ALERTS_ENABLED=1` and `NEXT_PUBLIC_ALERTS_ENABLED=1` (Production).
4. Add the Firewall rule above. Redeploy (the form flag is build-time).
5. Check: sign up on a train page, then `node scripts/alerts-export.mjs` shows the row.

To switch off: remove `NEXT_PUBLIC_ALERTS_ENABLED` and redeploy (form gone), set `ALERTS_ENABLED=0` (writes stop).

## Export, erase, retention
Pull the store token locally (`vercel env pull .env.local` after connecting the store, or copy it from the store's
page; `.env.local` is git-ignored), then:
```bash
node --env-file=.env.local scripts/alerts-export.mjs > waitlist.csv          # one row per email + train
node --env-file=.env.local scripts/alerts-export.mjs --json                  # every raw record
node --env-file=.env.local scripts/alerts-export.mjs --delete-email x@y.de   # dry run; add --yes to erase
node --env-file=.env.local scripts/alerts-export.mjs --delete-older-than-months 12 --yes
```
The privacy text promises deletion if alerts have not launched within 12 months of a signup, and on request: run the
purge monthly (or before launch) and the erase on every request. Keep exported CSVs off shared drives and delete them
after use.

## Launch plan (double opt-in)
When alerts exist: export the list, send ONE email per address (not per train) that names the trains and asks the
person to confirm with a link; only confirmed addresses get alerts, and the confirmation is recorded with its time.
Unconfirmed entries are deleted after a short grace period (e.g. 30 days). Every alert email carries a one-click
unsubscribe. The sending service (free tier) and the alert checker are the "Notifications" item in `docs/ROADMAP.md`.

## Tests
`node tests/unit/alerts.mjs` (55 checks: flag off, method, origin, content type, size, honeypot, every validation,
exact blob path and keys, no IP/UA in the record, 429 guard, generic 500, version sync, the CJS require) and
`node tests/unit/alerts-export.mjs`. No e2e suite covers the form yet (Playwright's Chromium was not available when it
was built): before switching on, check a train page at 320 / 390 / 1280 px in EN and DE in every state (idle, focused,
typing, sending, done, error, invalid) with a build that has the flag on.
