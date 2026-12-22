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

/** The card sizes build-dice-stills.mjs renders by default (--sizes). */
export const DICE_STILL_SIZES = [152, 192, 108];
/** A WebP file: RIFF....WEBP header and more than a stub. */
export function isWebp(buf) {
  return buf.length > 100 && buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP";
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
  // Every sold dice look has its three card sizes (the generator's defaults) and every file is a real, non-trivial WebP: a missing or
  // truncated still is what makes a shop card show a broken image (the 천사·악마 report, 12-22), so it stops the reuse and the page renders it itself.
  const cat = await tsImport(path.join(root, "src/economy/live/catalog.ts"), import.meta.url);
  const th = await tsImport(path.join(root, "src/dice3d/thumbnail.ts"), import.meta.url);
  const have = new Set(files);
  const wantDice = [];
  for (const item of cat.ITEMS.filter((i) => i.category === "dice"))
    for (let lv = 1; lv <= item.maxLevel; lv++)
      for (const px of DICE_STILL_SIZES) wantDice.push([item.id, lv, px, s.stillName(th.diceThumbnailKey(cat.lookAt(item, lv).dice ?? null, px))]);
  const missDice = wantDice.filter((w) => !have.has(w[3]));
  if (missDice.length) fail(`${missDice.length} of ${wantDice.length} dice stills are missing (e.g. ${missDice.slice(0, 3).map((w) => `${w[0]} Lv.${w[1]} ${w[2]}px`).join(", ")})`);
  const bad = files.filter((f) => !isWebp(readFileSync(path.join(dir, f + ".webp"))));
  if (bad.length) fail(`${bad.length} still files are not valid WebP images (e.g. ${bad.slice(0, 3).join(", ")})`);
  console.log(`stills ok: ${files.length} files, ${names.length} fallback floors`);
}
