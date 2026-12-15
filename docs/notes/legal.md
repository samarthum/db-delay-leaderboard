# Legal pages, hosting and email (Dec 2026)

Not legal advice. Researched 6 Dec 2026 from the primary sources named below; points marked "lawyer" need one.
The privacy page itself (`/privacy/`, `/de/datenschutz/`), the waitlist and optional departure, connection and commute push alerts are documented in `docs/notes/alerts.md`.
The push section covers the separate 28-day commuter opt-in, server storage, stopping checks
and the 25-hour upper bound for opaque scheduled job references.

The statistics fold describes the aggregate alert counts including push opens and refocuses,
saved shortcut taps and a per-tab flag for return visits. Train and transfer analytics URLs
drop stop parameters and fragments. See `alerts.md` for the measurement limits.

## What is built
| Part | Where |
| --- | --- |
| Impressum `/imprint/`, `/de/impressum/` (provider, contact, optional KvK number and VAT ID, link to the privacy page) | `components/pages/ImprintPage.tsx`, `Imprint.module.css`, `app/(en)/imprint/`, `app/(de)/de/impressum/` |
| Gate: privacy contact plus postal address, with optional extra values | `lib/alerts-config.cjs` (`IMPRINT_ENV`, `badImprint`, `legalDraft`, `legalProblems`), `lib/privacy.ts` (`IMPRINT_PUBLISHED`, `IMPRINT_DRAFT`, `IMPRINT_SHOWN`, `shownController`) |
| Draft view: on a Vercel preview build (or `LEGAL_DRAFT=1` locally) while the details are unset, both pages render with bracketed placeholders, a "Draft" line and `noindex`, with footer links. Never on production (`VERCEL_ENV=production` wins) | same files; `scripts/postbuild.mjs` keeps the routes in a draft build |
| Build guard: an optional Impressum value that is set but a placeholder or the wrong shape stops the build | `next.config.mjs` |
| Footer: "Privacy" and "Legal notice" ("Datenschutz", "Impressum") on every page except Change trains, only when published or draft | `components/shell/RootShell.tsx` |
| Privacy page additions: affiliate section (shown only while `AFFILIATE_NETWORKS` in `lib/privacy.ts` names a programme), the Dutch Autoriteit Persoonsgegevens as the authority for us; `PRIVACY_VERSION` / `CONSENT_VERSION` 2026-12-15 | `lib/dict/privacy-{en,de}.ts`, `components/pages/PrivacyPage.tsx` |
| Strings: `imprint.*`, `legal.*`, `seo.imprint.*`, `nav.imprint` live in the server-only legal group with the privacy strings | `lib/dict/privacy-{en,de}.ts`, `scripts/check-dict.mjs` |
| Tests | `node tests/unit/legal.mjs` (plus `tests/unit/alerts.mjs`) |

Neither page is in the sitemap or llms files (like the privacy page); both are linked from the footer. The footer is
hidden on Change trains (`/change/`), so those pages carry no link (lawyer: whether "easily reachable" needs one there).
The Impressum shows every line open, with no folds: a deliberate exception to the folds rule in `docs/RULES.md`,
because the law wants the details directly visible.

## Values (Vercel -> project `german-punctuality` -> Settings -> Environment Variables, Production)
Nothing personal is committed. All become public on the pages.
| Name | What | Needed |
| --- | --- | --- |
| `NEXT_PUBLIC_CONTROLLER_NAME` | Full name (as a registered sole trader: the name, optionally "trading as Zugmonitor") | yes |
| `NEXT_PUBLIC_CONTROLLER_ADDRESS` | Postal address where legal papers can be served, with country ("..., Niederlande"). Line breaks allowed (a real line break in the Vercel field, not the characters `\\n`). Not a PO box | yes |
| `NEXT_PUBLIC_CONTROLLER_EMAIL` | A mailbox he reads | yes |
| `NEXT_PUBLIC_IMPRINT_PHONE` | Second fast contact channel, international form (`+31 ...`); digits, spaces, `( ) -` only, no `/` or extension | strongly advised (see below) |
| `NEXT_PUBLIC_IMPRINT_KVK` | KvK number, 8 digits | once registered |
| `NEXT_PUBLIC_IMPRINT_VAT` | btw-id (`NL...B..`), the VAT ID, not the tax-office-only ob-nummer | once he has one |
Then redeploy. The privacy notice and its footer link require the name and email. The address adds the Impressum and its footer link.

## What the law asks (summary)
- **Which law.** He is established in the Netherlands, so under the country-of-origin principle (§ 3(2) DDG,
  Art. 3 Directive 2000/31) Dutch Art. 3:15d BW governs his provider details, not German § 5 DDG. Both implement the
  same article, so one page meets both. German competitors still send § 5 DDG warning letters, so meet both (lawyer).
- **Content.** Name; geographic address where he is established ("adres van vestiging" / "ladungsfähige Anschrift");
  email plus a second fast channel; KvK number if registered; VAT ID if he has one. A phone number is not strictly
  required (CJEU C-298/07: a contact form answered by email also works), but there is no contact form, so the phone
  line is the simple way to meet it.
- **Address.** A PO box is not enough. A c/o or virtual office address works only if papers can really be served
  there (a German appeal court ruling, cited as OLG München 29 U 8/17, refused one where they could not; citation to check) (lawyer). KvK shows a sole trader's business address
  publicly unless he asks KvK to shield it; shielding the register does not remove the Impressum duty.
- **Not needed:** an ODR platform link (Regulation 524/2013 repealed from 20 July 2025 by Regulation 2024/3228), a
  § 36 VSBG statement (10 or fewer staff), a § 18(2) MStV editor line (§ 1(7) MStV: only providers established in
  Germany) (lawyer).
- **Netherlands business side.** With affiliate or ad income KvK expects registration as an eenmanszaak (fee €85.15
  on kvk.nl, page edited 1 Jan 2026; check before paying). VAT status, the KOR (turnover up to €20,000) and VAT on commissions from
  foreign affiliate networks are questions for an accountant.
- **Privacy.** GDPR lead authority: Autoriteit Persoonsgegevens (NL). Cookie rules: German § 25 TDDDG (market
  location) and/or Dutch Telecommunicatiewet 11.7a; meet the stricter German one. Saved trains in local storage are
  user-requested (fine); "recently viewed" is weaker; cookieless Vercel Web Analytics is fine under Dutch guidance and
  disputed under § 25 TDDDG / EDPB Guidelines 2/2023 (lawyer). Display ads need a consent banner (Google requires a
  certified IAB TCF CMP in the EEA).
- **Affiliate links.** Label each one next to the link (EN "affiliate link", DE "Affiliate-Link" or "Anzeige";
  § 5a(4) UWG, § 6 DDG; NL Art. 3:15e BW), use `rel="sponsored"`, and add the network to `AFFILIATE_NETWORKS` in the
  same commit so the privacy section appears.
- **Emails.** Unsolicited commercial email is outside the country-of-origin principle (§ 3(4) No. 3 DDG; numbering to check), so § 7 UWG
  applies: double opt-in (handled by Buttondown for the waitlist). Dutch ACM: keep proof of consent 5 years after
  sending (period to check). Keep affiliate links out of alert emails so they stay non-promotional (lawyer).
- **Data licences.** Transitous (live times abroad, stops abroad) is used under a non-commercial, open-source policy
  (`docs/notes/live-and-international.md`). Any income aim conflicts with it: ask Transitous for permission or stop
  using it before monetising. DB Timetables API and piebro data are CC BY 4.0 (commercial use allowed).

## Hosting and email (prices read 4-6 Dec 2026 on the vendors' own pages)
| Hosting | Price | Notes |
| --- | --- | --- |
| **Vercel Pro (recommended)** | $20/month incl. $20 usage credit; est. ~$20 at 10k sessions, ~$40-45 at 100k | Commercial use allowed (Hobby: "personal or non-commercial use" only). DPA incorporated in the terms. 40 firewall rules (Hobby 3, one rate limit). Nothing to move. Switch right before the first income source goes live |
| Cloudflare Workers Paid | $5/month (free plan possible if under 20,000 files and 100k requests/day) | Commercial use allowed, static traffic free. About a day of migration: port `api/live.js` and `api/alerts.js`, Blob -> KV/D1, WAF rules, analytics, DNS; privacy page rewrite |
| Netlify | ~$9-30/month (credits) | Free plan runs out at ~20 deploys a month (daily data commits) |
| Own VPS + Bunny CDN | ~$1-2/month | Most upkeep (TLS, patching, DDoS) |

| Email | Price | Notes |
| --- | --- | --- |
| **Scaleway Transactional Email (recommended)** | 300/month free, then €0.25 per 1,000, no monthly fee (~€4 at 500/day) | French company, EU data, no branding. Bans marketing email (double opt-in and requested alerts are fine). DPA not checked yet |
| Brevo | 300/day free; Starter $9/month for 5,000 | Paris, EU data; free plan likely adds Brevo branding |
| Amazon SES | $0.10 per 1,000 | Cheapest at scale; US, more setup (sandbox exit) |
| Resend | 100/day free, Pro $20 for 50k | Best developer experience; US data |
| Mailjet, Postmark, Cloudflare Email (beta) | $15-17/month, or $0.35/1k on Workers Paid | Not better for this case |
Nothing was signed up for. Sources: vercel.com/pricing, vercel.com/legal/terms, developers.cloudflare.com/workers/platform/pricing,
netlify.com/pricing, bunny.net/pricing, scaleway.com/en/pricing/managed-services, brevo.com/pricing,
aws.amazon.com/ses/pricing, resend.com/pricing.

## For a lawyer (or accountant)
1. Whether to meet § 5 DDG on top of Art. 3:15d BW, and the page as built.
2. Whether a c/o or virtual office address can replace the home address (German and Dutch practice).
3. § 18 MStV not applying; the privacy text as a whole (EN and DE); no Impressum link on Change trains pages.
4. § 25 TDDDG vs Telecommunicatiewet 11.7a for Vercel Web Analytics and "recently viewed".
5. Alert emails with affiliate links as advertising; double opt-in wording.
6. Accountant: KvK timing, business vs "overig werk", VAT on foreign affiliate commissions, KOR, ICP return.
7. Vercel DPA on Pro and the US transfer basis (Data Privacy Framework status).
