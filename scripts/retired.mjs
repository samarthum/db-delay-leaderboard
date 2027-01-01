// Keeps data/retired.json: the train, line and route pages that the build no longer makes.
//
// Pages come and go with the data: a monthly refresh moves the 12-month window and a train under 20 measured runs, a
// line under 1,000 or a route under its trip line (4,000 for a new page, 3,500 to keep one) leaves the build; the weekly data abroad can drop a
// cross-border route. Their addresses stay in search engines, bookmarks and "Your trains", so the build keeps a quiet,
// noindex page for each one (components/pages/RetiredPage.tsx) instead of a 404 (Search Console flagged 536 such
// addresses on 7 Dec 2026).
//
//   node scripts/retired.mjs [--since "8 days ago"] [--commit <rev>]... [--out data/retired.json]
//
// It lists the pages that each commit on HEAD since --since (and every --commit) built, with that commit's own data and
// lib/ (scripts/pages-list.mjs runs the site's code, so the rules match the build), adds every page the working tree no
// longer builds, and drops entries the working tree builds again or that ended more than KEEP_MONTHS ago. It stops
// without writing when the working tree suddenly builds far fewer pages or too many would be added (a broken lister). Idempotent: run it as often as you like. Names and
// end stations come from the latest commit that built the page; nothing else is kept. GitHub Actions: retired.yml.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KINDS = ["trains", "lines", "routes"];

function args(argv) {
  const out = { since: "8 days ago", commits: [], out: path.join(REPO, "data/retired.json") };
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i],
      v = argv[i + 1];
    if (v === undefined) throw new Error(`${k} needs a value`);
    if (k === "--since") out.since = v;
    else if (k === "--commit") out.commits.push(v);
    else if (k === "--out") out.out = v;
    else throw new Error(`unknown argument ${k}; usage: [--since <git date>] [--commit <rev>]... [--out <file>]`);
  }
  return out;
}

const git = (...a) => execFileSync("git", a, { cwd: REPO, maxBuffer: 1 << 28 }).toString();

/** The pages a tree (a folder with data/, lib/ and scripts/) builds: { lastMonth, trains, lines, routes } (Maps by slug). */
export function pagesOfTree(root) {
  const out = execFileSync(
    process.execPath,
    ["--experimental-strip-types", "--no-warnings", "--import", "./scripts/ts/register.mjs", "scripts/pages-list.mjs"],
    { cwd: root, maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] },
  ).toString();
  const j = JSON.parse(out);
  return Object.fromEntries([["lastMonth", j.lastMonth], ...KINDS.map((k) => [k, new Map(Object.entries(j[k]))])]);
}

/** The pages a commit built: its data/ and lib/, listed with today's scripts/pages-list.mjs. When that commit's lib/ is
 *  too old for the lister, today's lib/ reads its data instead (the data-driven pages come out the same). */
export function pagesAt(rev) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zm-pages-"));
  try {
    const tar = execFileSync("git", ["archive", rev, "data", "lib"], { cwd: REPO, maxBuffer: 1 << 30 });
    execFileSync("tar", ["-x", "-C", dir], { input: tar, maxBuffer: 1 << 30 });
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.cpSync(path.join(REPO, "scripts/ts"), path.join(dir, "scripts/ts"), { recursive: true });
    fs.copyFileSync(path.join(REPO, "scripts/pages-list.mjs"), path.join(dir, "scripts/pages-list.mjs"));
    try {
      return pagesOfTree(dir);
    } catch {
      fs.rmSync(path.join(dir, "lib"), { recursive: true, force: true });
      fs.cpSync(path.join(REPO, "lib"), path.join(dir, "lib"), { recursive: true });
      return pagesOfTree(dir);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Months from "YYYY-MM" a to b. */
const months = (a, b) => {
  const [ya, ma] = a.split("-").map(Number),
    [yb, mb] = b.split("-").map(Number);
  return (yb - ya) * 12 + (mb - ma);
};
/** An entry whose figures ended this many months before the current window's last month is dropped (a 404 again):
 *  by then search engines and bookmarks have moved on. */
export const KEEP_MONTHS = 18;

/** Adds what `before` (oldest first) built and `now` does not; drops entries `now` builds again and entries older
 *  than KEEP_MONTHS. */
export function update(current, before, now) {
  const out = {},
    changes = { added: 0, back: 0, expired: 0 };
  for (const kind of KINDS) {
    const keep = { ...(current[kind] ?? {}) };
    for (const pages of before)
      for (const [slug, info] of pages[kind])
        if (!now[kind].has(slug)) {
          if (!keep[slug]) changes.added++;
          // The latest commit that built the page names it.
          keep[slug] = { ...info, until: pages.lastMonth };
        }
    for (const slug of Object.keys(keep))
      if (now[kind].has(slug)) {
        delete keep[slug];
        changes.back++;
      } else if (now.lastMonth && months(keep[slug].until, now.lastMonth) > KEEP_MONTHS) {
        delete keep[slug];
        changes.expired++;
      }
    out[kind] = Object.fromEntries(Object.keys(keep).sort().map((slug) => [slug, keep[slug]]));
  }
  return { out, changes };
}

/** Pages in a listing, all kinds. */
const size = (p) => KINDS.reduce((n, k) => n + p[k].size, 0);
/** A safety stop: a broken lister or data folder must not mark the whole site as retired. */
export const MAX_ADDED = 600;
export function sanity(before, now, changes) {
  // The most any commit read built (the newest one is usually the working tree itself, so it proves nothing).
  const most = Math.max(0, ...before.map(size));
  if (most && size(now) < 0.8 * most)
    return `the working tree builds ${size(now)} pages, under 80% of the ${most} a commit in the window built`;
  if (changes.added > MAX_ADDED) return `${changes.added} pages would be added (more than ${MAX_ADDED})`;
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = args(process.argv.slice(2));
  // Main line only (a branch's commits were never deployed), plus the last commit before the window as the baseline,
  // so a page the window's first commit drops is still seen.
  const log = (...x) => git("log", "--first-parent", "--format=%H", ...x, "HEAD", "--", "data", "lib").split("\n").filter(Boolean);
  const revs = [...log("-1", `--before=${a.since}`), ...log("--reverse", `--since=${a.since}`), ...a.commits];
  const before = [];
  let skipped = 0;
  for (const rev of revs) {
    try {
      before.push(pagesAt(rev));
    } catch (e) {
      skipped++;
      const why = String(e.stderr ?? e.message).split("\n").find((l) => /Error/.test(l)) ?? "lister failed";
      console.warn(`::warning::retired: skipped ${rev.slice(0, 7)}: ${why.trim()}`);
    }
  }
  if (revs.length && !before.length) {
    console.error(`retired: none of the ${revs.length} commits could be listed; nothing written`);
    process.exit(1);
  }
  const current = fs.existsSync(a.out) ? JSON.parse(fs.readFileSync(a.out, "utf8")) : {};
  const now = pagesOfTree(REPO);
  const { out, changes } = update(current, before, now);
  const stop = sanity(before, now, changes);
  if (stop) {
    console.error(`retired: stopped, nothing written: ${stop}`);
    process.exit(1);
  }
  fs.writeFileSync(a.out, `${JSON.stringify(out, null, 1)}\n`);
  const n = (k) => Object.keys(out[k]).length;
  console.log(
    `retired: ${revs.length} commits read (${skipped} skipped), ${changes.added} pages added, ${changes.back} back in the data, ` +
      `${changes.expired} expired; now ${n("trains")} trains, ${n("lines")} lines, ${n("routes")} routes`,
  );
}
