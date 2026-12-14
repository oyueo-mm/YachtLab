// D-1430: is this a complete stills directory? Used by deploy-site.yml before it reuses the Pages build's stills.
//   node scripts/perf/check-stills-dir.mjs <dir>
// Complete = index.json parses, every file it lists exists, and every WebGL2 board has both fallback floors (src/play/board-fallback-floor.ts) in it.
// Exit code 1 (with the reason) otherwise, so the caller renders the stills itself.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

export function missingFallbackFloors(files, names) {
  const have = new Set(files);
  return names.filter((n) => !have.has(n));
}

const dir = process.argv[2];
if (dir && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fail = (m) => { console.error(`stills not reusable: ${m}`); process.exit(1); };
  const idx = path.join(dir, "index.json");
  if (!existsSync(idx)) fail("no index.json");
  let files;
  try { files = JSON.parse(readFileSync(idx, "utf8")).files; } catch { fail("index.json does not parse"); }
  if (!Array.isArray(files) || !files.length) fail("index.json lists nothing");
  const gone = files.filter((f) => typeof f !== "string" || !existsSync(path.join(dir, f + ".webp")));
  if (gone.length) fail(`${gone.length} listed files are missing`);
  // the expected names come from the same code the page uses (tsx is a dev dependency; the check runs after npm ci)
  const require = createRequire(import.meta.url);
  const { tsImport } = require("tsx/esm/api");
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
  const f = await tsImport(path.join(root, "src/play/board-fallback-floor.ts"), import.meta.url);
  const s = await tsImport(path.join(root, "src/dice3d/static-stills.ts"), import.meta.url);
  const r = await tsImport(path.join(root, "src/play/next-board-rollout.ts"), import.meta.url);
  const names = r.NEXT_BOARD_SCENES.flatMap((id) => Object.keys(f.FALLBACK_SHAPES).map((sh) => s.stillName(f.fallbackFloorKey(id, sh))));
  const miss = missingFallbackFloors(files, names);
  if (miss.length) fail(`${miss.length} of ${names.length} fallback floors are missing`);
  console.log(`stills ok: ${files.length} files, ${names.length} fallback floors`);
}
