#!/usr/bin/env node
// LANG-1: blocks NEW hard-coded Hangul in player-facing code. Existing text is frozen in
// scripts/i18n/hangul-baseline.json (lines per file); a file may only shrink. New user-facing text goes
// through src/i18n (t()). `--update` rewrites the baseline (use only after migrating text away).
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { extractAll } from "./extract.mjs";

const root = join(fileURLToPath(import.meta.url), "..", "..", "..");
const baselineFile = join(root, "scripts/i18n/hangul-baseline.json");
const SKIP = [/^src\/admin\//, /^src\/lab\//, /^src\/testlab\//, /^src\/i18n\//, /^worker\/src\/admin\//, /^worker\/src\/lab\//, /\.generated\.ts$/, /\.d\.ts$/];
const HANGUL = /[가-힣]/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}
const isComment = (l) => /^\s*(\/\/|\/\*|\*)/.test(l);

export function measure() {
  const counts = {};
  // src/: AST count of Korean literals that are not yet inside tr()/t() (comments and translated text do not count).
  for (const f of extractAll()) counts[f.file] = (counts[f.file] || 0) + 1;
  for (const top of ["worker/src"]) {
    for (const file of walk(join(root, top))) {
      const rel = relative(root, file).split(sep).join("/");
      if (SKIP.some((re) => re.test(rel))) continue;
      const n = readFileSync(file, "utf8").split("\n").filter((l) => HANGUL.test(l) && !isComment(l)).length;
      if (n > 0) counts[rel] = n;
    }
  }
  return counts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const now = measure();
  if (process.argv.includes("--update")) {
    writeFileSync(baselineFile, JSON.stringify(Object.fromEntries(Object.entries(now).sort()), null, 1) + "\n");
    console.log(`baseline written: ${Object.keys(now).length} files`);
    process.exit(0);
  }
  const base = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, "utf8")) : {};
  const bad = Object.entries(now).filter(([f, n]) => n > (base[f] ?? 0));
  if (bad.length) {
    console.error("New hard-coded Hangul lines (use t() from src/i18n; see docs/research/LANG-1.md):");
    for (const [f, n] of bad) console.error(`  ${f}: ${n} lines (baseline ${base[f] ?? 0})`);
    process.exit(1);
  }
  const total = Object.values(now).reduce((a, b) => a + b, 0);
  console.log(`ok: ${total} Hangul lines in ${Object.keys(now).length} files (baseline respected)`);
}
