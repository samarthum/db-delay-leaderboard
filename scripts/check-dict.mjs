// Checks the dictionaries without a build: lib/dict/en.ts against lib/dict/de.ts (the shared dictionary, loaded by
// client components on every page), and each split-off group lib/dict/<group>-en.ts against <group>-de.ts:
//  - every English key has a German string and the other way round
//  - {placeholders} match in both languages
//  - no key is defined twice, in one file or across the shared dictionary and the groups
//  - no empty string, no leftover TODO
//  - claim form (claim.*), waitlist (alert.*) and legal (privacy.*, imprint.*, legal.*, seo.privacy.*, seo.imprint.*, nav.privacy, nav.imprint) keys live only in their groups, so the
//    shared client chunk stays free of them, and no "use client" file imports the server-only privacy dictionary
// Dictionary files hold one `"key": "value",` entry per line, which is what the regex reads.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS, loadDict } from "./dict-load.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vars = (s) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join(",");
const problems = [];
const seen = new Map(); // key -> file, across the shared dictionary and every group
// Which group a key belongs in ("" = the shared dictionary).
const groupOf = (k) => (k.startsWith("alert.") ? "alerts" : k.startsWith("claim.") ? "claim" : /^(?:privacy\.|imprint\.|legal\.|seo\.(?:privacy|imprint)\.|nav\.(?:privacy|imprint)$)/.test(k) ? "privacy" : "");

let shared = [0, 0];
for (const group of ["", ...GROUPS]) {
  const en = loadDict("en", group);
  const de = loadDict("de", group);
  if (!group) shared = [en.map.size, de.map.size];
  problems.push(...en.dups, ...de.dups);
  for (const [k, v] of en.map) {
    if (!de.map.has(k)) problems.push(`missing in German: "${k}" (${en.where.get(k)})`);
    else if (vars(v) !== vars(de.map.get(k))) problems.push(`placeholders differ for "${k}": en {${vars(v)}} vs de {${vars(de.map.get(k))}}`);
    if (v.trim() === "") problems.push(`empty English string: "${k}"`);
    if (seen.has(k)) problems.push(`"${k}" is in ${seen.get(k)} and ${en.where.get(k)}`);
    seen.set(k, en.where.get(k));
    const home = groupOf(k);
    if (home !== group)
      problems.push(`"${k}" belongs in ${home ? `lib/dict/${home}-{en,de}.ts` : "lib/dict/{en,de}.ts"}, not ${en.where.get(k)}`);
  }
  for (const [k, v] of de.map) {
    if (!en.map.has(k)) problems.push(`German key with no English: "${k}" (${de.where.get(k)})`);
    if (v.trim() === "" && !(en.map.get(k) ?? "").includes("{x}")) problems.push(`empty German string: "${k}"`);
    if (/TODO|FIXME|XXX/.test(v)) problems.push(`placeholder text in German: "${k}"`);
  }
  if (group) console.log(`dictionary ${group}: ${en.map.size} English keys, ${de.map.size} German keys`);
}

// The privacy notice must never reach a client bundle: no "use client" module may import the privacy dictionary.
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.(?:tsx?|jsx?|mjs)$/.test(e.name) ? [p] : [];
  });
for (const dir of ["app", "components", "lib"])
  for (const file of walk(path.join(ROOT, dir))) {
    const src = fs.readFileSync(file, "utf8");
    if (/^\s*["']use client["']/.test(src) && /from\s+["'][^"']*dict\/privacy(?:-en|-de)?["']/.test(src))
      problems.push(`${path.relative(ROOT, file)} is a client component and imports the server-only privacy dictionary`);
  }

console.log(`dictionary: ${shared[0]} English keys, ${shared[1]} German keys`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("dictionary: ok");
