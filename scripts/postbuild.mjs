// After `next build`: while the privacy page and the Impressum are unpublished (controller details unset or placeholders, see
// lib/alerts-config.cjs), remove its routes from out/ so Vercel answers a real 404 instead of a soft 404
// (an empty prerendered page). Nothing links to these paths then, and they are not in the sitemap or llms files.
// It reads the same env as `next build`: the process env plus .env, .env.production, .env.local and
// .env.production.local, loaded with Next's own loader (@next/env), so a value that only sits in an env file
// (e.g. after `vercel env pull .env.local`) is seen here exactly as the page saw it.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const config = require("../lib/alerts-config.cjs");
// @next/env is a dependency of next (next/package.json), so resolve it from next's own location: that works whether
// npm hoisted it to node_modules/@next/env (as today) or nested it under node_modules/next/node_modules.
const { loadEnvConfig } = createRequire(require.resolve("next/package.json"))("@next/env");
export const PRIVACY_DIRS = ["privacy", "de/datenschutz", "imprint", "de/impressum"];

/** The env `next build` sees for the project at root: process.env plus its .env files (production mode). */
export function buildEnv(root = ROOT) {
  const quiet = { info() {}, error: (...a) => console.error(...a) };
  return { ...loadEnvConfig(root, false, quiet, true).combinedEnv };
}

export function prunePrivacy(outDir, env = process.env) {
  const missing = config.missingController(config.controllerFrom(env));
  if (!missing.length) return { published: true, removed: [] };
  // Preview builds keep the draft view (bracketed placeholders, noindex); production never has one.
  if (config.legalDraft(env)) return { published: false, draft: true, removed: [] };
  const removed = [];
  for (const d of PRIVACY_DIRS) {
    const p = path.join(outDir, d);
    if (fs.existsSync(p)) {
      fs.rmSync(p, { recursive: true, force: true });
      removed.push(d);
    }
  }
  return { published: false, removed };
}

/** The npm postbuild step for the project at root; returns null when root has no out/. */
export function postbuild(root = ROOT) {
  const out = path.join(root, "out");
  if (!fs.existsSync(out)) return null;
  return prunePrivacy(out, buildEnv(root));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const r = postbuild();
  if (!r) {
    console.error("postbuild: out/ not found");
    process.exit(1);
  }
  console.log(
    r.published
      ? "postbuild: privacy page and Impressum published (controller details set)"
      : r.draft
      ? "postbuild: privacy page and Impressum kept as a draft with placeholders (preview build, controller details unset)"
      : `postbuild: privacy page and Impressum not published (controller details unset), removed ${r.removed.map((d) => `/${d}/`).join(", ") || "nothing"}`,
  );
}
