// Reads lib/dict/{en,de}.ts (and the split-off groups lib/dict/<group>-{en,de}.ts) into plain maps without a
// TypeScript loader.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENTRY = /^\s*(?:"([^"]+)"|([A-Za-z_][\w]*))\s*:\s*"((?:[^"\\]|\\.)*)"\s*,?\s*$/;

/** Dictionaries kept out of the shared client dictionary: "alerts" (the waitlist form), "privacy" (server only),
 * "claim" (the claim form page). */
export const GROUPS = ["alerts", "privacy", "claim"];

export function loadDict(lang, group = "") {
  const name = group ? `${group}-${lang}.ts` : `${lang}.ts`;
  const file = path.join(ROOT, "lib", "dict", name);
  const map = new Map(),
    where = new Map(),
    dups = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = ENTRY.exec(line);
    if (!m) continue;
    const key = m[1] ?? m[2];
    if (map.has(key)) dups.push(`${lang}: "${key}" duplicated in ${name}`);
    map.set(key, m[3].replace(/\\"/g, '"').replace(/\\\\/g, "\\"));
    where.set(key, name);
  }
  return { map, where, dups };
}

export const fill = (template, vars = {}) =>
  template.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

export function makeT(lang) {
  const { map } = loadDict(lang);
  return (key, vars) => {
    if (!map.has(key)) throw new Error(`missing ${lang} string: ${key}`);
    return fill(map.get(key), vars);
  };
}
