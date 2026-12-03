// Suites that read the REAL /api/live/ (no mocks) need the DB key. Without it the function answers "disabled" and every
// live check would fail for a reason that has nothing to do with the code, so these suites skip loudly instead.
// Run them with the key: `node --env-file=.env.local tests/tools/serve.mjs &`, or against production with BASE=https://zugmonitor.de.
/** false when the server's live function is switched off (no DB key); true otherwise, including no answer at all
 * (then the suite runs and fails on its own checks). */
export async function realLiveOn(base) {
  try {
    const body = await (await fetch(`${base}/api/live/?train=${encodeURIComponent('ICE 1541')}`)).json();
    return !(body && body.ok === false && body.error === 'disabled');
  } catch {
    return true;
  }
}

/** Whole suites that only test real live data: exit 0 with a loud SKIPPED line when live is off. */
export async function needRealLive(base, name) {
  if (!(await realLiveOn(base))) {
    console.log(`${name}: SKIPPED, live data is off at ${base} (no DB key). Use serve.mjs with --env-file=.env.local, or BASE=https://zugmonitor.de.`);
    process.exit(0);
  }
}
