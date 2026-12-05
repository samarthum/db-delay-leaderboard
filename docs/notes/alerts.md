# Delay alerts: the waitlist and the privacy page (Dec 2026)

Delay alerts by email are not built. What exists: an email waitlist on every train page (one line, a field, a button)
and a privacy page (`/privacy/`, `/de/datenschutz/`). Both are OFF in the shipped build: no form in the HTML, no form
JS or CSS in any page, the privacy routes are real 404s, and the API answers 503 without writing.

The waitlist can NOT be switched on yet, on purpose: German law (UWG §7, BGH case law on double opt-in) needs a
confirmation email sent right after signup before anyone may get a launch or alert email, and there is no email
service. `DOUBLE_OPT_IN = false` in `lib/alerts-config.cjs` makes a build with the form flag fail and keeps the API
closed. The privacy page, in contrast, can (and should) go live on its own as soon as the controller details are set:
the site already processes personal data (Vercel request logs, Web Analytics, the live-times function).

## What is where
| Part | File |
| --- | --- |
| Gates shared by build, postbuild, API and pages (controller details, double opt-in) | `lib/alerts-config.cjs` |
| Flags and values for pages (`CONTROLLER`, `PRIVACY_PUBLISHED`, `ALERTS_UI`, `PRIVACY_VERSION`, retention numbers) | `lib/privacy.ts` |
| Build guard (throws) and the form stub alias | `next.config.mjs` |
| Removes the privacy routes from `out/` while unpublished | `scripts/postbuild.mjs` (npm `postbuild`, runs after `npm run build`, also on Vercel) |
| Form on ranked and search-built train pages (EN + DE), last block of the main column | `components/AlertSignup.tsx`, `AlertSignup.module.css`, used in `components/pages/UnitPage.tsx` via `@/components/AlertSignup` |
| Stub used while the form flag is off | `components/AlertSignupOff.tsx` |
| Privacy page | `components/pages/PrivacyPage.tsx`, `app/(en)/privacy/`, `app/(de)/de/datenschutz/`; footer link in `components/shell/RootShell.tsx` (only when published) |
| API: `POST /api/alerts/` | `api/alerts.js` (CommonJS, like `api/live.js`) |
| Export, erase one person, retention purge | `scripts/alerts-export.mjs` |
| Tests | `tests/unit/alerts.mjs`, `tests/unit/alerts-export.mjs` |
| Strings | `alert.*`, `privacy.*`, `seo.privacy.*`, `nav.privacy` in `lib/dict/{en,de}.ts` |

## Switches
| What | Needs | Off means |
| --- | --- | --- |
| Privacy page published (`PRIVACY_PUBLISHED`) | `NEXT_PUBLIC_CONTROLLER_NAME`, `_ADDRESS`, `_EMAIL` set at build time. Empty, whitespace, bracketed (`[NAME]`, `<...>`), `TODO`/`TBD`/`xxx`-style values, an address without a digit, or an email that is malformed or at `example.com` / `.test` / `.invalid` count as NOT set | Route renders not-found, `scripts/postbuild.mjs` deletes `out/privacy/` and `out/de/datenschutz/` (Vercel answers its real 404), `noindex`, no footer link, not in sitemap or llms files |
| Form on train pages (`ALERTS_UI`) | `NEXT_PUBLIC_ALERTS_ENABLED=1` (build time) AND privacy page published AND `DOUBLE_OPT_IN` true | `next.config.mjs` aliases `@/components/AlertSignup` to the stub: no markup, no JS chunk, no CSS chunk on any page |
| Build guard | `NEXT_PUBLIC_ALERTS_ENABLED=1` without controller details, or without double opt-in, throws in `next.config.mjs` before compiling (message names what is missing) | - |
| API writes | `ALERTS_ENABLED=1` AND `NEXT_PUBLIC_ALERTS_ENABLED=1` AND controller details AND `DOUBLE_OPT_IN`, all read at run time | `503 {"ok":false,"error":"disabled"}`, nothing written. So it cannot collect while the form or privacy page is off |

The privacy page is indexable when published but deliberately not in the sitemap (it is linked from every page's
footer except `/change/`, where the footer is hidden). Its JSON-LD `dateModified` is `PRIVACY_VERSION`, and the
waitlist section (and the "trains you signed up for" mention) appear only while the form is on.

## Switching it on (owner's steps, in this order)
1. **Controller details.** Vercel -> project `german-punctuality` -> Settings -> Environment Variables (Production,
   and Preview if previews should show the page): `NEXT_PUBLIC_CONTROLLER_NAME`, `NEXT_PUBLIC_CONTROLLER_ADDRESS`
   (postal address), `NEXT_PUBLIC_CONTROLLER_EMAIL`. Redeploy: the privacy page goes live with a footer link, without
   the waitlist section. Before that: legal and German review of the privacy text (`docs/notes/german-copy.md`), and
   ask Vercel (privacy@vercel.com) whether its Data Processing Addendum covers a Hobby account (its text names Pro and
   Enterprise only; see "Open points"). Consider an Impressum (not built).
2. **Private Blob store.** Vercel Dashboard -> Storage -> Create -> Blob -> **Private** access, region **Frankfurt
   (`fra1`)** (the privacy text says Frankfurt; the region cannot be changed later) -> connect it to project
   `german-punctuality` (Production). Connecting adds `BLOB_STORE_ID` (OIDC, the default) or, if ticked,
   `BLOB_READ_WRITE_TOKEN`; the SDK picks either up. A public store rejects `access: "private"` (500,
   `BlobAccessError` in the log). Do not browse the store in the dashboard: every list/view is a billed Advanced
   Operation.
3. **Firewall rate limit (required).** Rule: name `Rate limit POST /api/alerts per IP`; If Request Path starts with
   `/api/alerts` AND Request Method equals `POST`; Then Rate Limit, Fixed Window, 600 s, 5 requests, key IP, then
   **Deny (403)**. Hobby allows only ONE rate-limit rule per project (3 custom rules in total), and
   `Rate limit /api/live/ per IP` already uses it
   ([Vercel WAF rate limiting, Limits](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)). So the
   owner must pick one before switch-on: (a) Pro plan (costs money; then add the rule as written), or (b) on Hobby,
   give the existing rate-limit rule a second condition group (OR) for `/api/alerts` + `POST`; the two paths then share
   its 30 requests / 60 s per IP, which is much weaker. Optional on top: Vercel BotID Basic, free on all plans
   ([BotID pricing](https://vercel.com/docs/botid)); it needs the `botid` package and a code change (separate task).
4. **Email service and confirmation (separate task, needs the owner's account).** Pick a sender with a free tier
   (for example Resend or Brevo; nothing signed up). Build: at signup, store the entry as unconfirmed and send ONE
   confirmation email with a link (no promotion in it); the link marks the entry confirmed with its time; unconfirmed
   entries are deleted after `UNCONFIRMED_DAYS` (30). Then set `DOUBLE_OPT_IN = true` in `lib/alerts-config.cjs`.
   The same task must: name the email service as a processor in the privacy text (and any transfer basis), check
   `alert.done` / `alert.consent` / `privacy.alerts.p2` against what the email really does, bump `PRIVACY_VERSION`
   and `CONSENT_VERSION` together, and extend the purge to unconfirmed entries. Without this step, keep the waitlist
   off: no launch email may ever go to an address that was not confirmed at signup.
5. **Flags.** `ALERTS_ENABLED=1` and `NEXT_PUBLIC_ALERTS_ENABLED=1` (Production). Redeploy (the form flag is build
   time). Check: sign up on a train page, confirm, then `node --env-file=.env.local scripts/alerts-export.mjs` shows
   the row. Check a train page at 320 / 390 / 1280 px in EN and DE in every state (idle, focused, typing, sending,
   done, error, invalid); no e2e suite covers the form yet (no Chromium was available when it was built).

To switch the waitlist off: remove `NEXT_PUBLIC_ALERTS_ENABLED` and redeploy (form gone, API closed by the same
change). The privacy page stays as long as the controller details are set.

## Free-tier limits (Vercel Blob, Hobby)
From [Vercel Blob usage and pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing) (read 5 Dec 2026):
Hobby includes 1 GB storage, **2,000 Advanced Operations** (each upload, copy, `list()` call, store creation, and every
dashboard browse/view of the store) and **10,000 Simple Operations** (each blob read that misses the cache, each
metadata read) a month; deletes are free. Over a limit, Blob is blocked for **30 days, reads included**. Consequences:
- At most about 2,000 signups a month in total, minus list calls. A script that gets past the Firewall can use the
  month up; then signups fail and export / erase / purge are blocked until the 30 days pass (the erase-on-request
  promise could not be kept in that time). That is why step 3 is required.
- The purge reads no blob: the signup time is in the pathname, so it costs one `list()` per 1,000 entries and free
  deletes. Export and `--delete-email` read every blob (one Simple Operation each), because the email is deliberately
  not in the path. `ttlDays` on upload would automate deletion but costs 7 extra Advanced Operations per signup for
  12 months, so it is not used.
- The in-function guard (20 writes a minute per warm instance, no IP kept) is a backstop only.

## What is stored, and what is not
One private blob per signup: `alerts/<yyyy-mm>/<yyyymmddThhmmssZ>-<uuid>.json` (UTC), written with
`put(path, json, { access: "private", contentType: "application/json", addRandomSuffix: false })`:
```json
{"email":"rider@example.de","train":"ice-1541","on":"Köln Hbf","off":"Berlin Hbf","lang":"de","createdAt":"2026-12-05T10:00:00.000Z","consentVersion":"2026-12-05"}
```
- `email` trimmed and lowercased; `train` the page slug; `on`/`off` the page's `?on=&off=` stop names or `null`;
  `consentVersion` is `PRIVACY_VERSION` (`lib/privacy.ts`, equal to `CONSENT_VERSION` in `api/alerts.js`,
  unit-tested). Change both when the privacy text changes in substance.
- Never stored or logged by our code: IP address, user agent, referrer, cookies, email. Error logs carry only a short
  label: `alerts: store write failed <ErrorClass>` (e.g. `BlobStoreNotFoundError`, `BlobAccessError`,
  `BlobStoreSuspendedError`; a plain `BlobError` usually means the store is not connected) or
  `alerts: body read failed <ErrorClass>`. Vercel's own request logs still exist (privacy page, "Hosting").
- The browser remembers the slugs you signed up for in `localStorage` (`gp-alerts-v1`, max 50) so the page shows
  "You're on the list" again. Nothing else.
- No server-side dedupe (a write cannot cheaply check the list); the export dedupes by email + train.

## The form (`components/AlertSignup.tsx`)
- `method="post"` and `action="/api/alerts/"`: even a native submit can never put the address in a URL (which would
  reach the address bar, history, request logs, Web Analytics and Referer). The button is rendered `disabled` and
  enabled only after hydration, so a press before JS runs does nothing (implicit submission is blocked too).
- One live region (`role="status"`, mounted from the start) announces done / invalid / error; after success focus
  moves to the thanks line, after an invalid address back to the field. A returning visitor sees "You're on the
  list for this train" quietly (not announced).
- Honeypot `gp_hp` (JSON key `website`): off screen, `inert` + `aria-hidden`, `autocomplete="off"` and the
  password-manager ignore attributes, so autofill and assistive tech never fill it (a filled trap is a quiet 200 with
  nothing stored).

## API rules (`api/alerts.js`)
Order: gate (503) -> POST only (405, `Allow: POST`) -> same origin (403) -> `Content-Type: application/json` (415) ->
body at most 2 KB (413, by `Content-Length` and by bytes read) -> JSON object (400 `body`; any other read failure is
also `400 body`, never its message) -> honeypot `website` non-empty: `200 {"ok":true}`, nothing written -> validation
(400 with `error` email | train | stops | lang) -> per-instance guard (429) -> write -> `200 {"ok":true}`; store failure
`500 {"ok":false,"error":"server"}`. Every answer `Cache-Control: no-store`.
- Email: length 6-254, local part at most 64, dot-atom local part, labelled domain with a 2+ letter (or `xn--`) TLD.
  The local part may start with `=`, `+`, `-` (valid addresses); the CSV export defuses them.
- Train: `^(ice|ic|ec|ece|rj|rjx|tgv|flx|wb|nj|en)-\d{1,5}[a-z]?$` (the shape of every train page slug).
- Stops: both or neither, different, at most 80 characters of letters, digits, space and `' ( ) , . / -`.
- Same origin: `Origin` (or `Referer` when there is no Origin) must be the request's own host, zugmonitor.de / www,
  `VERCEL_URL`, `VERCEL_BRANCH_URL` or `VERCEL_PROJECT_PRODUCTION_URL`; `localhost` / `127.0.0.1` only when
  `VERCEL_ENV` is not `production`. This stops cross-site form posts, not scripts (they can send any Origin).

## Export, erase, retention
Pull the store credentials locally (`vercel env pull .env.local` after connecting the store; `.env.local` is
git-ignored), then:
```bash
node --env-file=.env.local scripts/alerts-export.mjs > waitlist.csv          # one row per email + train
node --env-file=.env.local scripts/alerts-export.mjs --json                  # every raw record
node --env-file=.env.local scripts/alerts-export.mjs --delete-email x@y.de   # dry run; add --yes to erase
node --env-file=.env.local scripts/alerts-export.mjs --delete-older-than-months 12 --yes
```
CSV cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading `'` so a spreadsheet does not run them as
formulas. The privacy text promises: unconfirmed entries deleted after 30 days (needs the confirmation task), all
entries deleted if alerts have not started within 12 months of signup, confirmed entries kept until unsubscribe, and
erasure on request. Run the purge monthly (calendar reminder) and the erase on every request. Keep exported CSVs off
shared drives and delete them after use.

## Tests
`node tests/unit/alerts.mjs` (gates: placeholder detection, build guard incl. a real `next.config.mjs` load, form stub
alias, postbuild prune, form source (POST, disabled until hydrated, live region, inert trap); API: every gate
combination answers 503, method, origin, content type, size, honeypot, every validation, exact blob path with the time,
no IP/UA/email in record or path, 429 guard, generic 500 with class-name-only log, no echo of body-read errors, version
sync, the CJS require) and `node tests/unit/alerts-export.mjs` (CSV dedupe and formula guard, JSON, erase, list-only
purge with zero blob reads, argument checks).

## Open points for the owner
- Vercel's DPA text says it applies to Pro and Enterprise customers; whether a Hobby account has an Art. 28 processor
  contract with Vercel is unconfirmed. The privacy text names Vercel as processor and the EU-US Data Privacy Framework
  (Vercel Inc. is certified) as the transfer basis; it does not claim Standard Contractual Clauses.
- Hobby's single rate-limit rule (step 3).
- Impressum (§ 5 DDG) if the site is run with an income aim; not built.
