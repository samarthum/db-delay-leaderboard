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

Separate from the email list. By default a watch stays in the tab.
On a DB-matched future transfer, the rider selects a destination and starts warnings explicitly. Saving
a pair alone never enables them. One watch lives in sessionStorage per tab and ends at the original
arrival window's cutoff. Both dated scheduled times must match for a tight-change warning. Either
matched cancellation triggers its own warning. The global banner links back to the original pair.
The same walking setting, current destination and direct departure filter drive both views.

Only an explicit request for device notifications asks the browser for permission. The service worker
under `/connection-alerts/` displays notifications and handles taps. It does not intercept site traffic.
In browsers with local notifications only, the watched pair and its relevant replacement board may poll while hidden. The browser may suspend the tab. Page-only warnings refresh on return.
Do not promise delivery while closed. A failure clears the live warning without resetting the notification
for a continuing disruption. A confirmed recovery allows a fresh warning.
Run `node tests/e2e/connection-watch.mjs` on a local export. Production checks use simulated DB events.

### One-journey Web Push

- The checkbox requires a secure browser with PushManager. On iOS/iPadOS 16.4+ open the Home Screen
  app. Desktop delivery after quitting the entire browser depends on the platform. Warnings are best
  effort. Never opt in from a saved item. The fallback stays in the current tab.
- `/api/push/` returns the public VAPID key only in production with a valid controller contact, DB
  access and `PUSH_PRIVATE_KEY` (production Vercel Secret, approved 15 December 2026). Never commit
  the key. Removing the secret and redeploying turns off new registrations. Rotating invalidates old
  subscriptions and encrypted jobs. Check existing deployment consumers during a shutdown.
- The API validates the train pair, scheduled times, destination and subscription. One train or connection per
  browser endpoint, starting only after an explicit request. The browser waits for the queue worker
  to acknowledge the registration before confirming push. The walk and destination are fixed for
  that job. Stop and start again to change them. The browser remembers the confirmed journey and
  stop token under `zm-push-v1` in localStorage. Stopping removes the active record and unsubscribes.
  Expired local records are cleaned on the next visit. Browser permission is a separate setting.
- `api/push-check.js` consumes `connection-check` in fra1. Each AES-GCM encrypted message expires
  after 300 seconds. A new check is scheduled after 120 seconds until one hour after the planned
  arrival, at most five hours. A missing Runtime Cache activation ends the chain. No permanent
  subscription database. For connections, only a new risk or cancellation sends an encrypted notification (90 s TTL).
  Unknown readings do not reset a warning. A replacement board is fetched only for a new alert.
- Hobby includes one million queue operations. Count idempotent sends at double the base rate.
  Function, cache and upstream limits apply separately. Monitor the Vercel usage dashboard.
  See https://vercel.com/docs/queues/pricing. No scheduled cron runs or paid provider.
- Run `node tests/unit/push.mjs`, build, serve, then `node tests/e2e/push.mjs`. The latter loads
  the built worker, closes all site tabs and injects a test event. Verify real device delivery separately.

### Departure alerts on train pages

- `DepartureAlerts` takes the DB departure from `LiveNow` or the boarding stop from `TripEnds`.
  Only future expected departures can be enrolled. A late departure that is still ahead can be
  watched even after the scheduled time. No account or saved star is required. The opt-in is
  independent of the email waitlist. The shared watch slot prevents overwriting a connection.
- `departureStation` validates the train origin or an ordered pair of stops and resolves the
  boarding station from local data. The server verifies the exact dated departure with DB.
  No Transitous polling or arrival prediction is needed. A different scheduled time never matches.
- Every two minutes, send the initial DB delay of at least five minutes and subsequent increases
  of ten minutes or more since the last delay warning. A confirmed reading below five resets that
  threshold. Ignore missing readings. Notify a changed platform, including a return to the original
  one, and departure cancellation at that station. A single message covers simultaneous changes.
- Checks end at the reported departure time, with an upper bound of two hours after the planned
  departure or five hours from starting, whichever comes first. The visible banner checks the
  activation record on return and every two minutes. Tapping the notice restores the selected stops.
- Run `node tests/unit/departure-alerts.mjs` and `node tests/e2e/departure-alerts.mjs` as well as
  both existing push suites. Check a real production watch in a temporary browser profile and stop it.

### Discovery and measurement (15 December 2026)

The bell always opens `#train-alert`. The English and German search tools send users to the
same fragment on the matching train page. That panel consumes the currently visible DB reading,
including a selected pair of stops. Eligible departures show the setup action and the planned
boarding time directly below the live result. The dated confirmation and permission step
stay inside the disclosure. Instructions and a link to the finder remain when
a departure is unavailable. The separate email form is still controlled by the Buttondown flag.
On home only eligible saved trains get the shortcut. Recent views never trigger a permission prompt.

Analytics uses the existing pageview mechanism with fixed paths. Exclude all `/out/` paths
from content pageviews. No train, station, stop parameters, contact or subscription identifier
is appended. These are aggregate interactions and do not support joining events to an individual.

- `/out/alerts/open` counts train, transfer and commute panel opens, including automatic
  opens from the search tool. It includes panels without an eligible service or with an active watch.
- From 22 December, `ready` counts an eligible panel with a push key. A commute still needs a
  valid departure time. The alternatives are `install` for iOS home screen setup, `unsupported`
  for missing browser capabilities and `key-error` for a failed key lookup. All share the
  `/out/alerts/` prefix. A saved shortcut bypasses the panel and sends no readiness event.
- `attempt` counts an explicit push setup request, including a saved shortcut. A denied or
  already blocked permission counts as `blocked`, a prompt returning default as `dismissed`,
  and a technical failure as `failed`. A connection watch in the current tab alone is excluded.
  Setup can be retried. These actions have different denominators.
- `/out/alerts/saved` counts a tap on the home shortcut, which skips the fold.
- `/out/alerts/activated` counts a confirmed push watch after worker acknowledgement and local save.
- `/out/alerts/push-open` counts a landing from a notification. A new window gets the fixed
  fragment parameter `via=push`. Usage removes it immediately, retaining any destination, and
  marks the tab seen. A reload does not replay the event. A copied marker could cause a false count.
- `/out/alerts/push-focus` counts a notification bringing an existing matching tab to the front.
  The worker sends a fixed message after focus succeeds. There is no message on delivery alone.
- `/out/alerts/return` counts a tab with prior saved or recent items before the current page is
  remembered. An unnumbered session flag suppresses repeats on navigation and reload. This is a
  proxy for return use. Cleared storage, duplicated tabs, short visits and blockers affect it.

The sum of push opens and refocuses estimates direct visits from notifications. Some alerts are
read on the lock screen. A watch can trigger several notices. Never interpret the counts as
unique riders, delivery rates, causal uplift or a user retention curve. Older workers and
analytics blocking can cause undercounts. The reporting script lives in `scripts/train-growth.mjs`.

Test with `node tests/e2e/alert-returns.mjs`, `zugalarm.mjs`, `departure-alerts.mjs`, `push.mjs` and `connection-watch.mjs`.
The discovery test intercepts the live feed, analytics and subscription endpoint.

### Commute alerts (15 December 2026)

- A separate explicit opt-in for each saved direction. The rider enters the usual
  scheduled departure (up to five hours before the arrival deadline). Saving alone
  never requests permission. A confirmation push follows activation. Keep consent
  and lock-screen visibility next to the button. Confirmation taps do not increment
  push-open or push-focus. Normal alerts open the saved direction with no itinerary in the URL.
- The same service worker runs under separate scopes `/connection-alerts/out/` and
  `/connection-alerts/back/`. Never fall back to the parent scope for unsubscribe.
  A one-off train or connection can stay active. Local records `zm-commute-alert-v1-out`
  and `zm-commute-alert-v1-back` hold the stop capability and plan. Stop on the saved
  direction or save a change or remove the plan. A failed stop keeps the plan and token.
- The production API validates routes against both history and live coverage. The
  activation record stores the encrypted plan and subscription in fra1 Runtime Cache
  for at most 28 days. A stop removes it. Encrypted queue messages carry only an opaque
  reference, expiry and counter. Never log the body or endpoint. Sleep up to one day
  per hop with one hour of retry headroom. The queue stays on its publishing deployment.
  Do not remove deployments with active consumers without checking their traffic.
  A lost activation ends checks. A separate pulse expires if the chain stops scheduling.
  Delivery is best effort. Cache eviction, browser restrictions and missed queue work
  can end alerts early. Recheck on return and every two minutes while the planner is visible.
- `lib/commutePush.cjs` uses Berlin arrival weekdays, including overnight departures.
  Skip a clock change during the check or trip. Poll every three minutes during the
  45 minutes before scheduled departure minus time to board. A fully active 28-day
  daily plan has 420 scheduled DB checks per direction before retries. No polling
  between windows. Monitor queue operations, function invocations, cache and DB quotas.
  No additional provider or keys. See https://vercel.com/docs/queues/pricing.
- Only a uniquely matched direct departure with a cancelled or removed stop or a DB
  arrival forecast after the deadline triggers a warning. Missing data stays silent.
  The shared `commuteTime.cjs` ranking requires three minutes to act before leaving
  for an alternative. One warning per trip, then sleep until the next eligible date.
  Push TTL at most 90 seconds. Terminal provider errors end the plan.
- Run `node tests/unit/commute-alerts.mjs` and `node tests/e2e/commute-alerts.mjs`
  alongside the planner and existing alert suites. The e2e test injects notifications
  with no tabs open. Verify provider delivery separately with a temporary profile
  and stop the subscription afterwards.
