// Module hooks that let plain Node run the site's TypeScript in lib/ (with --experimental-strip-types): resolves the
// "@/..." alias and extensionless imports, and loads JSON imports without an import attribute. Used by
// scripts/pages-list.mjs; not part of the Next build.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tryFile = (p) => {
  for (const c of [p, `${p}.ts`, `${p}.tsx`, `${p}.mjs`, `${p}.js`, `${p}.cjs`, path.join(p, "index.ts")])
    if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
};

export async function resolve(spec, ctx, next) {
  let base = null;
  if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
  else if ((spec.startsWith("./") || spec.startsWith("../")) && ctx.parentURL?.startsWith("file:"))
    base = path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), spec);
  const file = base && tryFile(base);
  return file ? { url: pathToFileURL(file).href, shortCircuit: true } : next(spec, ctx);
}

export async function load(url, ctx, next) {
  if (url.startsWith("file:") && url.endsWith(".json"))
    return { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")};`, shortCircuit: true };
  return next(url, ctx);
}
