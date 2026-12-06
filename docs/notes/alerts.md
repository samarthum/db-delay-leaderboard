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
