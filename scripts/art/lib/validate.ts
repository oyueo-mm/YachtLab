import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { LIMITS, estimateTextureMB, parseManifest } from "../../../src/play/nextgfx/artpack/manifest";
import type { Limits } from "./limits";
import type { Codec } from "./codec";
import { MAP_SIDE } from "./pixels";

export type Validation = { ok: boolean; errors: string[]; warnings: string[]; textureMB: number; bytes: number; images: number };

/**
 * ART-PIPELINE-1: checks a finished pack folder against the pack spec (docs/art/ART-PACK-SPEC.md): the engine's own manifest parser, that every
 * named file exists and decodes, sizes inside the engine limit, the aspect ratio, overlay/base resolution, decoded texture memory against the proposed
 * 48 MB, and the file size of the folder (candidates are committed until the OWNER chooses, so they are kept small).
 */
export async function validatePack(dir: string, codec: Codec, limits: Limits): Promise<Validation> {
  const errors: string[] = [], warnings: string[] = [];
  const mpath = join(dir, "manifest.json");
  if (!existsSync(mpath)) return { ok: false, errors: ["manifest.json is missing"], warnings, textureMB: 0, bytes: 0, images: 0 };
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(mpath, "utf8")); } catch { return { ok: false, errors: ["manifest.json is not valid JSON"], warnings, textureMB: 0, bytes: 0, images: 0 }; }
  const parsed = parseManifest(raw);
  for (const i of parsed.issues) (i.level === "error" ? errors : warnings).push(i.msg);
  const m = (parsed.manifest ?? raw) as { images?: Record<string, string>; maps?: Record<string, unknown>; base?: string; aspect?: number; overlays?: { image: string }[] };
  const sizes: Record<string, [number, number]> = {};
  let bytes = statSync(mpath).size;
  const mapKeys = new Set(["depth", "roughness", "emissive", "interact", "normal", "flow"].map((k) => m.maps?.[k]).filter((v): v is string => typeof v === "string"));
  for (const [key, file] of Object.entries(m.images ?? {})) {
    const p = join(dir, file);
    if (!existsSync(p)) { errors.push(`image "${file}" (images.${key}) does not exist`); continue; }
    bytes += statSync(p).size;
    try {
      const img = await codec.decode(new Uint8Array(readFileSync(p)));
      sizes[key] = [img.w, img.h];
      if (Math.max(img.w, img.h) > LIMITS.side) errors.push(`${file}: ${img.w}x${img.h} passes ${LIMITS.side}px per side`);
    } catch { errors.push(`${file} cannot be decoded`); }
  }
  const baseSize = m.base ? sizes[m.base] : undefined;
  if (!baseSize) errors.push("base picture is missing or unreadable");
  else {
    if (baseSize[0] < 1024) warnings.push(`base is ${baseSize[0]}px wide; 1600-2048 is recommended`);
    if (m.aspect && Math.abs(baseSize[0] / baseSize[1] - m.aspect) > 0.02) warnings.push(`base is ${(baseSize[0] / baseSize[1]).toFixed(2)}:1 but the manifest says ${m.aspect}:1`);
    for (const k of ["depth", "roughness", "emissive", "interact"]) { const key = m.maps?.[k]; const s = typeof key === "string" ? sizes[key] : undefined; if (s && Math.abs(s[0] / s[1] - baseSize[0] / baseSize[1]) > 0.02) warnings.push(`map ${k} has a different aspect ratio than base`); }
  }
  for (const o of m.overlays ?? []) { const s = sizes[o.image]; if (s && (s[0] < 512 || s[1] < 320)) warnings.push(`overlay ${o.image} is ${s[0]}x${s[1]}; 512x320 or more is recommended`); }
  // memory: colour pictures one texture each, the four maps packed into one texture of at most 1024 px
  const colour = Object.entries(sizes).filter(([k]) => !mapKeys.has(k)).map(([, s]) => s);
  const mapSizes = Object.entries(sizes).filter(([k]) => mapKeys.has(k)).map(([, s]) => s);
  const maps: [number, number][] = [];
  if (mapSizes.length) { const big = Math.max(...mapSizes.map((s) => Math.max(s[0], s[1]))), k = Math.min(1, MAP_SIDE / big); maps.push([Math.round(mapSizes[0][0] * k), Math.round(mapSizes[0][1] * k)]); }
  const textureMB = Math.round(estimateTextureMB([...colour, ...maps]) * 10) / 10;
  if (textureMB > limits.budget.textureMB) errors.push(`texture memory ${textureMB} MB passes the proposed limit of ${limits.budget.textureMB} MB`);
  if (bytes / 1048576 > limits.budget.candidateMB) errors.push(`pack folder is ${(bytes / 1048576).toFixed(1)} MB, over the ${limits.budget.candidateMB} MB limit for committed candidates`);
  return { ok: errors.length === 0, errors, warnings, textureMB, bytes, images: Object.keys(sizes).length };
}
