// DEVOPS-9: join the stills folders the parallel halves of deploy.yml's `stills` job rendered (build-dice-stills.mjs) into one, with one index.json.
//   node scripts/perf/merge-stills.mjs --out <dir> <part-dir>...
// A part without a readable index.json is skipped (its pictures are then rendered by the page); only names whose file exists are listed.
// Exit code 1 when nothing at all could be joined, and then <dir> is not created.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function mergeStills(out, parts) {
  const found = new Map();
  for (const dir of parts) {
    let files;
    try { files = JSON.parse(readFileSync(path.join(dir, "index.json"), "utf8")).files; } catch { console.warn(`no stills index in ${dir}`); continue; }
    for (const name of Array.isArray(files) ? files : [])
      // still names are short base-36 hashes (src/dice3d/static-stills.ts); anything else is not a still
      if (typeof name === "string" && /^[0-9a-z]{1,16}$/.test(name) && existsSync(path.join(dir, `${name}.webp`))) found.set(name, path.join(dir, `${name}.webp`));
  }
  if (!found.size) return 0;
  mkdirSync(out, { recursive: true });
  for (const [name, from] of found) copyFileSync(from, path.join(out, `${name}.webp`));
  writeFileSync(path.join(out, "index.json"), JSON.stringify({ v: 1, files: [...found.keys()] }));
  return found.size;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [flag, out, ...parts] = process.argv.slice(2);
  if (flag !== "--out" || !out) { console.error("usage: merge-stills.mjs --out <dir> <part-dir>..."); process.exit(2); }
  const n = mergeStills(out, parts);
  console.log(`stills merged: ${n} files from ${parts.length} part(s)`);
  if (!n) process.exit(1);
}
