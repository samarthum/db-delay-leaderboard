// After `next build`: while the privacy page is unpublished (controller details unset or placeholders, see
// lib/alerts-config.cjs), remove its routes from out/ so Vercel answers a real 404 instead of a soft 404
// (an empty prerendered page). Nothing links to these paths then, and they are not in the sitemap or llms files.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = createRequire(import.meta.url)("../lib/alerts-config.cjs");
export const PRIVACY_DIRS = ["privacy", "de/datenschutz"];

export function prunePrivacy(outDir, env = process.env) {
  const missing = config.missingController(config.controllerFrom(env));
  if (!missing.length) return { published: true, removed: [] };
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

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const out = path.join(ROOT, "out");
  if (!fs.existsSync(out)) {
    console.error("postbuild: out/ not found");
    process.exit(1);
  }
  const r = prunePrivacy(out);
  console.log(
    r.published
      ? "postbuild: privacy page published (controller details set)"
      : `postbuild: privacy page not published (controller details unset), removed ${r.removed.map((d) => `/${d}/`).join(", ") || "nothing"}`,
  );
}
