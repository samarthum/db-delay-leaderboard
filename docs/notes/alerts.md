# Delay-alert signup

Train pages offer one email field for a launch notice. Buttondown sends the confirmation email and manages the list.
The browser posts directly to Buttondown. The site has no recurring delay or post-trip claim emails yet.

## Production switches

- `NEXT_PUBLIC_CONTROLLER_NAME` and `NEXT_PUBLIC_CONTROLLER_EMAIL` publish the privacy notice in both languages.
  The Impressum additionally needs `NEXT_PUBLIC_CONTROLLER_ADDRESS` (see `docs/notes/legal.md`).
- Set `NEXT_PUBLIC_ALERTS_BUTTONDOWN_USERNAME` to the public username of the owner's Buttondown list. Set
  `NEXT_PUBLIC_ALERTS_ENABLED=1` and deploy. `next.config.mjs` checks the privacy contact and username before building.
  Remove the flag and redeploy to stop site signups.
- Use the standard embedded signup with double opt-in. The form posts `email`, `embed=1`, `metadata__train` and
  `metadata__language` to Buttondown's embed endpoint. Buttondown handles form errors and bot checks.
  The form adds no third-party script or browser storage.
- Keep the confirmation email about the signup and leave confirmation reminders off. Send the launch email only
  to confirmed subscribers. Close and clear the waitlist when that rollout ends or is abandoned.
- The privacy notice discloses Buttondown as a processor under its
  [data processing agreement](https://buttondown.com/legal/data-processing-agreement).

`components/AlertSignup.tsx` contains the form. `lib/alerts-config.cjs` defines the build checks,
`lib/privacy.ts` supplies the signup URL and legal-page flags, and `scripts/postbuild.mjs` prunes unpublished
legal routes. The legacy Blob endpoint `/api/alerts/` stays disabled and is independent of the hosted list.

## Verification

Run the normal release checks. On an enabled build run `ALERTS_TEST_USERNAME=<username> node tests/e2e/alert-signup.mjs`.
The suite intercepts the external POST and checks that valid form submissions carry the correct fields. Complete
a confirmation with a test address you control to verify delivery in Buttondown.

## Opt-in connection warnings (15 December 2026)

This is separate from the email list. No email, push subscription or server-side journey storage.
On a DB-matched future transfer, the rider selects a destination and starts warnings explicitly. Saving
a pair alone never enables them. One watch lives in sessionStorage per tab and ends at the original
arrival window's cutoff. Both dated scheduled times must match for a tight-change warning. Either
matched cancellation triggers its own warning. The global banner links back to the original pair.
The same walking setting, current destination and direct departure filter drive both views.

Only an explicit request for device notifications asks the browser for permission. The service worker
under `/connection-alerts/` displays notifications and handles taps. It does not intercept site traffic.
Only the watched pair and its relevant replacement board may poll while the tab is hidden with device
notifications enabled. The browser may suspend the tab. Page-only warnings refresh on return.
Do not promise delivery while closed. A failure clears the live warning without resetting the notification
for a continuing disruption. A confirmed recovery allows a fresh warning.
Run `node tests/e2e/connection-watch.mjs` on a local export. Production checks use simulated DB events.
