import type { AssetSpec, ThemeFile } from "./types";

/** ART-PIPELINE-1: loads and checks an art-direction file (art-pipeline/themes/<theme>.json). */
export function parseTheme(raw: unknown): ThemeFile {
  const t = raw as ThemeFile;
  const fail = (m: string): never => { throw new Error(`theme file: ${m}`); };
  if (!t || typeof t !== "object" || t.format !== "yachtlab-art-pipeline-theme/1") fail('format must be "yachtlab-art-pipeline-theme/1"');
  for (const k of ["theme", "name", "board", "brief"] as const) if (typeof t[k] !== "string" || !t[k]) fail(`"${k}" is required`);
  if (!Array.isArray(t.directions) || t.directions.length < 2) fail("at least two directions are needed to give the OWNER a choice");
  const dids = new Set<string>();
  for (const d of t.directions) {
    if (!/^[A-Z0-9]{1,3}$/.test(d.id) || dids.has(d.id)) fail(`direction id "${d.id}" must be 1-3 capital letters/digits and unique`);
    dids.add(d.id);
    if (!d.style || !d.lighting || !d.avoid || !d.summary) fail(`direction ${d.id}: style, lighting, avoid and summary are required`);
    if (!Array.isArray(d.palette) || d.palette.length < 3 || d.palette.some((c) => !/^#[0-9a-fA-F]{6}$/.test(c))) fail(`direction ${d.id}: palette needs 3+ #RRGGBB colours`);
  }
  if (!Array.isArray(t.baseSize) || t.baseSize.length !== 2) fail("baseSize [w,h] is required");
  if (t.baseSize[0] > 2048 || t.baseSize[1] > 2048) fail("baseSize may not pass 2048 px per side (engine limit)");
  const ids = new Set<string>();
  const bases = (t.assets ?? []).filter((a) => a.kind === "base");
  if (bases.length !== 1) fail("exactly one asset of kind base is required");
  for (const a of t.assets) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(a.id) || ids.has(a.id)) fail(`asset id "${a.id}" must be lowercase letters, digits, hyphens and unique`);
    ids.add(a.id);
    if (!["base", "sprite", "actor", "particle", "overlay"].includes(a.kind)) fail(`asset ${a.id}: unknown kind`);
    if (!a.subject || !Array.isArray(a.size) || a.size[0] < 8 || a.size[1] < 8 || a.size[0] > 2048 || a.size[1] > 2048) fail(`asset ${a.id}: subject and size (8..2048) are required`);
    if (a.key && !/^#[0-9a-fA-F]{6}$/.test(a.key)) fail(`asset ${a.id}: key must be #RRGGBB`);
    if (a.kind === "actor") {
      const f = a.frames;
      if (!f || f.poses.length < 1 || f.poses.length > 4 || f.count < 2 || f.count > 16 || f.cols < 1) fail(`asset ${a.id}: an actor needs frames {count 2..16, cols, fps, poses 1..4}`);
    }
  }
  const m = t.maps;
  if (!m || !["all", "none", "bright"].includes(m.interact) || typeof m.emissiveThreshold !== "number" || typeof m.roughness !== "number") fail("maps {interact, emissiveThreshold, roughness} is required");
  return t;
}

export const assetById = (t: ThemeFile, id: string): AssetSpec | undefined => t.assets.find((a) => a.id === id);
