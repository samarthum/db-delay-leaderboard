# Delay alerts: the waitlist and the privacy page (Dec 2026)

Delay alerts by email are not built. What exists: an email waitlist on every train page (one line, a field, a button)
and a privacy page (`/privacy/`, `/de/datenschutz/`). Both are OFF in the shipped build: no form in the HTML, no form
JS or CSS in any page, the privacy routes are real 404s, and the API answers 503 without writing.

The waitlist can NOT be switched on yet, on purpose: German law (UWG §7, BGH case law on double opt-in) needs a
confirmation email sent right after signup before anyone may get a launch or alert email, and there is no email
service. `DOUBLE_OPT_IN = false` in `lib/alerts-config.cjs` makes a build with the form flag fail and keeps the API
closed. The privacy page, in contrast, can (and should) go live on its own once the controller details are set (after
the checks in "Publishing the privacy page alone"): the site already processes personal data (Vercel request logs,
Web Analytics, the live-times function).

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
| Strings | `alert.*` in `lib/dict/alerts-{en,de}.ts` (imported only by the form, so they ship only with it); `privacy.*`, `seo.privacy.*`, `nav.privacy` in `lib/dict/privacy-{en,de}.ts` (server components only: the privacy page, its metadata, the footer link; never in a client chunk). Neither group is in the shared `lib/dict/{en,de}.ts`, so the dictionary chunk every page loads is the same as before this feature. `scripts/check-dict.mjs` checks EN/DE parity per group, keys in the right group, and that no `"use client"` file imports the privacy dictionary |

## Switches
| What | Needs | Off means |
| --- | --- | --- |
| Privacy page published (`PRIVACY_PUBLISHED`) | `NEXT_PUBLIC_CONTROLLER_NAME`, `_ADDRESS`, `_EMAIL` set at build time (Vercel env vars, or `.env`, `.env.production`, `.env.local`, `.env.production.local`: `next build` and `scripts/postbuild.mjs` read the same files, the latter through `@next/env`). NOT set: empty, whitespace, bracketed (`[NAME]`, `<...>`), `TODO`/`TBD`/`xxx`-style values; the usual dummies (`Max`/`Erika Mustermann`, `Musterfrau`, `Musterstraße`, `Musterstadt`, any word starting with `muster`, `Test` as a word, `Teststraße`, `John`/`Jane Doe`); an address without a digit; an email that is malformed, has a scheme (`mailto:`), a dummy local part (`test`, `max.mustermann`, `john.doe`, `noreply`, ...) or an example domain (`example.*`, `beispiel.*`, `muster*.*` labels, `test.*`, `.test` / `.invalid` / `.example` / `.localhost`). Real values such as `jörg@müller.de` (IDN), `Postfach 12 34, 10115 Berlin` or a `c/o` line pass | Route renders not-found, `scripts/postbuild.mjs` deletes `out/privacy/` and `out/de/datenschutz/` (Vercel answers its real 404), `noindex`, no footer link, not in sitemap or llms files |
| Form on train pages (`ALERTS_UI`) | `NEXT_PUBLIC_ALERTS_ENABLED=1` (build time) AND privacy page published AND `DOUBLE_OPT_IN` true | `next.config.mjs` aliases `@/components/AlertSignup` to the stub: no markup, no JS chunk, no CSS chunk on any page |
| Build guard | `NEXT_PUBLIC_ALERTS_ENABLED=1` without controller details, or without double opt-in, throws in `next.config.mjs` before compiling (message names what is missing) | - |
| API writes | `ALERTS_ENABLED=1` AND `NEXT_PUBLIC_ALERTS_ENABLED=1` AND controller details AND `DOUBLE_OPT_IN`, all read at run time | `503 {"ok":false,"error":"disabled"}`, nothing written. So it cannot collect while the form or privacy page is off |

The privacy page is indexable when published but deliberately not in the sitemap (it is linked from every page's
footer except `/change/`, where the footer is hidden). Its JSON-LD `dateModified` is `PRIVACY_VERSION`, and the
waitlist section (and the "trains you signed up for" mention) appear only while the form is on.

## Publishing the privacy page alone (owner's steps)
The privacy page should go live soon, independent of the waitlist: the site already processes personal data and has no
privacy notice today (privacy review round 2).
1. **Reviews.** German review of the changed strings (`docs/notes/german-copy.md`) and a privacy review round that
   returns no must-fix (round 2's three must-fixes are applied in this branch).
2. **DPF check.** Vercel Inc. shows as "Active" on the official Data Privacy Framework list
   (dataprivacyframework.gov/list). If it ever lapses, `privacy.hosting.p3` must change to the Standard Contractual
   Clauses in Vercel's DPA.
3. **DPA on Hobby.** Email privacy@vercel.com asking for written confirmation that Vercel's Data Processing Addendum
   (Art. 28 GDPR) covers this Hobby account, and keep the reply. Its text names Pro and Enterprise only. Publishing the
   privacy page does not wait for the answer; the waitlist does (see below).
4. **Hobby is non-commercial.** Vercel's Hobby terms (section 4) allow only personal or non-commercial use. With any
   income aim (ads, affiliate links, sponsorship) the project belongs on Pro, which also settles step 3.
5. **Impressum.** Needed as soon as there is any income aim, and cheap insurance now: one page with name, postal
   address and email (covers § 5 DDG and the equivalent rule of another EU country of establishment). Built on the
   same gate as this page: see `docs/notes/legal.md`.
6. **Controller details.** Vercel -> project `german-punctuality` -> Settings -> Environment Variables (Production,
   and Preview if previews should show the page): `NEXT_PUBLIC_CONTROLLER_NAME`, `NEXT_PUBLIC_CONTROLLER_ADDRESS`
   (a postal address where you can be reached), `NEXT_PUBLIC_CONTROLLER_EMAIL` (a mailbox you read). They become
   public. Redeploy: the privacy page goes live with a footer link, without the waitlist section.

## Switching the waitlist on (owner's steps, in this order; every step is required)
1. **Privacy page published** (above), and the DPA question answered yes in writing, or the project on Pro. Do not
   store real email addresses on Hobby without one of the two (privacy review round 2).
2. **Private Blob store.** Vercel Dashboard -> Storage -> Create -> Blob -> **Private** access, region **Frankfurt
   (`fra1`)** (the privacy text says Frankfurt; the region cannot be changed later; check it in the dashboard) ->
   connect it to project `german-punctuality` (Production). Connecting adds `BLOB_STORE_ID` (OIDC, the default) or,
   if ticked, `BLOB_READ_WRITE_TOKEN`; the SDK picks either up. A public store rejects `access: "private"` (500,
   `BlobAccessError` in the log). Do not browse the store in the dashboard: every list/view is a billed Advanced
   Operation.
3. **Firewall rate limit.** Rule: name `Rate limit POST /api/alerts per IP`; If Request Path starts with
   `/api/alerts` AND Request Method equals `POST`; Then Rate Limit, Fixed Window, 600 s, 5 requests, key IP, then
   **Deny (403)**. Hobby allows only ONE rate-limit rule per project (3 custom rules in total), and
   `Rate limit /api/live/ per IP` already uses it
   ([Vercel WAF rate limiting, Limits](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)). So the
   owner must pick one before switch-on: (a) Pro plan (costs money; then add the rule as written), or (b) on Hobby,
   give the existing rate-limit rule a second condition group (OR) for `/api/alerts` + `POST`; the two paths then share
   its 30 requests / 60 s per IP, which is much weaker. Optional on top: Vercel BotID Basic, free on all plans
   ([BotID pricing](https://vercel.com/docs/botid)); it needs the `botid` package, a code change and an update of the
   privacy text (it runs checks in the visitor's browser; think about § 25 TDDDG first).
4. **Email service and double opt-in (separate task, needs the owner's account).** Pick a sender with a free tier
   (for example Resend or Brevo; nothing signed up). The task must meet all of these (privacy review round 2):
   - At signup, store the entry unconfirmed and send ONE confirmation email right away. It contains only the confirm
     link, what was signed up for (the train) and that nothing else will come if it is ignored. No promotion, no
     "alerts are coming, here's what's new".
   - No reminders to unconfirmed addresses (a reminder is itself an unsolicited email).
   - Throttle confirmation emails per address (for example one per address per 24 hours): there is no server-side
     dedupe today, so without it anyone could flood a stranger's inbox.
   - Show `alert.done` ("we just emailed you") only when the send actually succeeded.
   - The link confirms the entry: move it to `alerts/confirmed/<same file name>` with `confirmedAt` (the time) in the
     record, and keep the text of the email that was sent (versioned), so consent can be proven (Art. 7(1) GDPR). No IP
     address is needed for that. The retention purge and the export rely on this path (`CONFIRMED_PREFIX` in
     `scripts/alerts-export.mjs`); unconfirmed entries are deleted after `UNCONFIRMED_DAYS` (30).
   - An unsubscribe link in every email; add "or with the link in any of our emails" to the withdrawal sentence
     (`privacy.alerts.p3`, `alert.consent`).
   - Privacy text: name the email service as processor (with its transfer basis), add "the time you confirmed" to the
     stored data (`privacy.alerts.p1`), check `alert.done` / `alert.consent` / `privacy.alerts.p2` against what the
     email really does, and bump `PRIVACY_VERSION` and `CONSENT_VERSION` together. If alerts are ever launched train by
     train, say "for your train" in `privacy.alerts.p3` and make the purge per train.
   - Optional: drop the browser's `gp-alerts-v1` mark after 30 days, or offer "Sign up again", so someone whose
     unconfirmed entry was deleted can rejoin from the same device.
   - Then set `DOUBLE_OPT_IN = true` in `lib/alerts-config.cjs`. Without this step the waitlist stays off: no launch
     email may ever go to an address that was not confirmed at signup.
5. **Scheduled purge.** The privacy text promises deletion of unconfirmed entries after 30 days and of every entry after
   12 months while alerts have not started; nothing may depend on someone remembering. Before the flags go on:
   create a read-write token for the waitlist store (Vercel -> Storage -> the store -> Settings; owner's step, no key
   is created for you), add it to the GitHub repository as the Actions secret `ALERTS_BLOB_READ_WRITE_TOKEN`, then add
   the workflow below as `.github/workflows/alerts-purge.yml` (it is deliberately not in the repo yet, so nothing runs
   without a token). Run it once by hand (Actions -> Waitlist retention purge -> Run workflow) and check its log
   ("deleted N of M entries"). The command it runs, also usable by hand:
   `node --env-file=.env.local scripts/alerts-export.mjs --purge waitlist --yes`.
   Once alerts run, change `waitlist` to `live` in the workflow (confirmed entries are then never purged).
   Schedule: monthly, as below. Note that a monthly run deletes an unconfirmed entry between day 30 and about day 61;
   the commented weekly line keeps it within about 37 days for about 4 list calls a month per 1,000 entries (well
   inside Hobby's 2,000 Advanced Operations). Owner's choice; weekly is closer to the text.
6. **Consent line under the form.** It is open text (one short line, 13 px, muted, with the privacy link), because the
   purpose, the confirmation email and the right to withdraw must be shown where the address is collected. RULES.md
   says rights and legal detail always sit in closed folds; this one line needs the owner's explicit OK as an
   exception (not recorded yet). RULES.md is unchanged.
7. **Flags.** `ALERTS_ENABLED=1` and `NEXT_PUBLIC_ALERTS_ENABLED=1` (Production). Redeploy (the form flag is build
   time). Check: sign up on a train page, confirm, then `node --env-file=.env.local scripts/alerts-export.mjs` shows
   the row. Check a train page at 320 / 390 / 1280 px in EN and DE in every state (idle, focused, typing, sending,
   done, known (reload after signing up), error, invalid); no e2e suite covers the form yet (no Chromium was
   available when it was built).

Workflow template for step 5 (copy to `.github/workflows/alerts-purge.yml` only at switch-on):
```yaml
name: Waitlist retention purge

# Deletes waitlist entries the privacy text says we delete (scripts/alerts-export.mjs --purge, docs/notes/alerts.md).
# Reads no blob: one list call per 1,000 entries (Advanced Operation), deletes are free.
on:
  schedule:
    - cron: "17 4 1 * *" # 04:17 UTC on the 1st of each month
    # - cron: "17 4 * * 1" # weekly alternative: Mondays 04:17 UTC
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: alerts-purge
  cancel-in-progress: false

jobs:
  purge:
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4.2.2
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci --ignore-scripts
      - name: Purge (alerts not live yet; change to "live" once they run)
        env:
          BLOB_READ_WRITE_TOKEN: ${{ secrets.ALERTS_BLOB_READ_WRITE_TOKEN }}
        run: node scripts/alerts-export.mjs --purge waitlist --yes
```

To switch the waitlist off: remove `NEXT_PUBLIC_ALERTS_ENABLED` and redeploy (form gone, API closed by the same
change). The privacy page stays as long as the controller details are set.

## Free-tier limits (Vercel Blob, Hobby)
From [Vercel Blob usage and pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing) (read 5 Dec 2026):
Hobby includes 1 GB storage, **2,000 Advanced Operations** (each upload, copy, `list()` call, store creation, and every
dashboard browse/view of the store) and **10,000 Simple Operations** (each blob read that misses the cache, each
metadata read) a month; deletes are free. Over a limit, Blob is blocked for **30 days, reads included**. Consequences:
- At most about 2,000 signups a month in total, minus list calls. A script that gets past the Firewall can use the
  month up; then signups fail and export / erase / purge are blocked until the 30 days pass (the erase-on-request
  promise could not be kept in that time). That is why waitlist step 3 (Firewall) is required.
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
- `email` in its stored form (`normaliseEmail` in `lib/alerts-config.cjs`): trimmed, NFC, lowercased, the domain
  converted to ASCII with `node:url` `domainToASCII` (IDNA / punycode), the local part kept as typed. So
  `Jörg@Müller.de` is stored as `jörg@xn--mller-kva.de`, and `info@müller.de` and `info@xn--mller-kva.de` are the same
  entry. Every comparison (the export's dedupe, `--delete-email`) uses this form; a confirmation email can be sent to
  it as is. `train` the page slug; `on`/`off` the page's `?on=&off=` stop names or `null`;
  `consentVersion` is `PRIVACY_VERSION` (`lib/privacy.ts`, equal to `CONSENT_VERSION` in `api/alerts.js`,
  unit-tested). Change both when the privacy text changes in substance.
- Never stored or logged by our code: IP address, user agent, referrer, cookies, email. Error logs carry only a short
  label: `alerts: store write failed <ErrorClass>` (e.g. `BlobStoreNotFoundError`, `BlobAccessError`,
  `BlobStoreSuspendedError`; a plain `BlobError` usually means the store is not connected) or
  `alerts: body read failed <ErrorClass>`. Vercel's own request logs still exist (privacy page, "Hosting").
- Confirmed entries (once the double-opt-in task exists) live under `alerts/confirmed/` with the same file name and a
  `confirmedAt` field; the path is how the purge tells them apart without reading any blob.
- The browser remembers the slugs you signed up for in `localStorage` (`gp-alerts-v1`, max 50) so the page shows
  "You've signed up for this train." (`alert.known`) again. It deliberately claims no current list status: the mark
  never expires, but entries can be deleted (unconfirmed after 30 days, all after 12 months without launch, erasure).
  Nothing else.
- No server-side dedupe (a write cannot cheaply check the list); the export dedupes by email + train.

## The form (`components/AlertSignup.tsx`)
- `method="post"` and `action="/api/alerts/"`: even a native submit can never put the address in a URL (which would
  reach the address bar, history, request logs, Web Analytics and Referer). The button is rendered `disabled` and
  enabled only after hydration, so a press before JS runs does nothing (implicit submission is blocked too).
- One live region (`role="status"`, mounted from the start) announces done / invalid / error; after success focus
  moves to the thanks line, after an invalid address back to the field. A returning visitor sees "You've signed up
  for this train." (`alert.known`) quietly (not announced), never the "we just emailed you" line.
- Email check before sending: the same local-part rule as the API (unit-tested to be the same string), a loose
  Unicode domain check; the API converts the domain to ASCII and checks it strictly.
- Copy: `alert.lead` makes no roadmap claim (no "coming soon": there is no date); the consent line is one short muted
  line (see "Switching the waitlist on", step 6).
- Honeypot `gp_hp` (JSON key `website`): off screen, `inert` + `aria-hidden`, `autocomplete="off"` and the
  password-manager ignore attributes, so autofill and assistive tech never fill it (a filled trap is a quiet 200 with
  nothing stored).

## API rules (`api/alerts.js`)
Order: gate (503) -> POST only (405, `Allow: POST`) -> same origin (403) -> `Content-Type: application/json` (415) ->
body at most 2 KB (413, by `Content-Length` and by bytes read) -> JSON object (400 `body`; any other read failure is
also `400 body`, never its message) -> honeypot `website` non-empty: `200 {"ok":true}`, nothing written -> validation
(400 with `error` email | train | stops | lang) -> per-instance guard (429) -> write -> `200 {"ok":true}`; store failure
`500 {"ok":false,"error":"server"}`. Every answer `Cache-Control: no-store`.
- Email (`normaliseEmail`, shared with the controller gate and the erase command): one `@`; local part a dot-atom of
  ASCII atext plus Unicode letters, marks and digits (RFC 6531, e.g. `jörg@`), at most 64 bytes in UTF-8; domain
  converted to ASCII (IDNA), then labels of letters, digits and inner hyphens with a 2+ letter (or `xn--`) TLD; whole
  address 6-254 characters. Stored in that normalised form (see "What is stored"). The local part may start with `=`,
  `+`, `-` (valid addresses); the CSV export defuses them.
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
node --env-file=.env.local scripts/alerts-export.mjs --purge waitlist        # dry run; add --yes (alerts not live)
node --env-file=.env.local scripts/alerts-export.mjs --purge live            # dry run; add --yes (once alerts run)
```
Arguments are parsed strictly before the store is touched: an unknown or repeated argument, a value-taking flag
(`--delete-email`, `--purge`) without a value or with another flag in its place, `--yes` without a deletion, or two
actions at once print the usage on stderr and exit 2, with nothing on stdout. A typo can never fall through to a full
export. `--delete-email` normalises the address like the API, so `Jörg@Müller.de` finds `jörg@xn--mller-kva.de`.

Retention (numbers in `lib/alerts-config.cjs`, shared with the privacy text):
| Mode | Deletes | Never deletes |
| --- | --- | --- |
| `--purge waitlist` (alerts have not started) | unconfirmed entries older than 30 days; every entry older than 12 months | newer entries |
| `--purge live` (alerts run) | unconfirmed entries older than 30 days | confirmed entries (kept until unsubscribe or erasure) |

Confirmed = under `alerts/confirmed/`. Nothing writes there before the double-opt-in task, so today both modes delete
every entry older than 30 days (and the API cannot write at all). The purge reads no blob (time and state are in the
path); entries without a readable date are kept and counted on stderr. Schedule it (switch-on step 5) and run the
erase on every request. CSV cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading `'` so a spreadsheet does
not run them as formulas. Keep exported CSVs off shared drives and delete them after use.

## Tests
`node tests/unit/alerts.mjs` (gates: placeholder detection, build guard incl. a real `next.config.mjs` load, form stub
alias, postbuild prune, form source (POST, disabled until hydrated, live region, inert trap); API: every gate
combination answers 503, method, origin, content type, size, honeypot, every validation, exact blob path with the time,
no IP/UA/email in record or path, 429 guard, generic 500 with class-name-only log, no echo of body-read errors, version
sync, the CJS require; controller dummies refused and IDN / PO box / c/o accepted; IDN normalisation; postbuild
reading `.env.production`, `.env`, `.env.local`, `.env.production.local` in a child process; known state shows
`alert.known`; client and API share the local-part rule; privacy and waitlist strings out of the shared dictionary)
and `node tests/unit/alerts-export.mjs` (CSV dedupe and formula guard, JSON, erase incl. IDN, both purge modes with
zero blob reads and confirmed entries kept in `live`, 18 bad argument lists refused before the store is touched, the
command line exiting 2 with no stdout).

## Open points for the owner
- Vercel's DPA text says it applies to Pro and Enterprise customers; whether a Hobby account has an Art. 28 processor
  contract with Vercel is unconfirmed (ask privacy@vercel.com; "Publishing the privacy page alone", step 3). The
  privacy text names Vercel as processor, says Vercel is its own controller for data it uses for its own purposes
  (running and securing its services) and sets that retention itself, and names the EU-US Data Privacy Framework
  (Vercel Inc. is certified; check the official list) as the transfer basis; it does not claim Standard Contractual
  Clauses.
- Hobby is for non-commercial use only; any income aim means Pro.
- Hobby's single rate-limit rule (waitlist step 3).
- Impressum (§ 5 DDG): built, goes live with this page (`docs/notes/legal.md`).
- The open consent line under the form vs RULES.md's closed folds (waitlist step 6).
- Open, not must-fix (privacy review round 2): cookieless Web Analytics without consent is common but untested under
  § 25 TDDDG / EDPB Guidelines 2/2023; "recently viewed pages" is written to local storage without a user action
  (the weakest of the four device items).
