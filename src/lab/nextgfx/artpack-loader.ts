import { LIMITS, manifestFromNames, parseManifest, type ArtPackManifest, type Issue } from "../../play/nextgfx/artpack/manifest";
import type { ArtPackData, PackImage, PackMaps } from "../../play/nextgfx/artpack/data";

/**
 * ART-RESET-1 (admin lab): reads an art pack into memory. Sources are files the OWNER picks in the lab (a folder or a handful of files named by the
 * convention in docs/art/ART-PACK-SPEC.md, with or without manifest.json) and packs that are committed under `art-packs/` (none yet). Nothing is
 * uploaded anywhere: the pictures are decoded in the browser and stay there.
 */

let counter = 0;
export const nextKey = (id: string) => `${id}#${++counter}`;

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

/** Decodes one picture, shrinking it when its longer side passes the engine's limit (reported as a warning by the caller). */
export async function decodeImage(blob: Blob): Promise<{ img: PackImage; shrunk: boolean }> {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const k = Math.min(1, LIMITS.side / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = canvasOf(w, h);
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return { img: { w, h, src: c }, shrunk: k < 1 };
}

const MAP_SIDE = 1024;
/** Packs the grey maps (R = depth, G = roughness, B = emissive mask, A = interact) into one RGBA8 array, rows flipped for GL. */
export function packMaps(maps: { depth?: PackImage; roughness?: PackImage; emissive?: PackImage; interact?: PackImage }, interactDefault: number): PackMaps | null {
  const given = Object.values(maps).filter(Boolean) as PackImage[];
  if (!given.length) return null;
  const big = Math.max(...given.map((i) => Math.max(i.w, i.h)));
  const k = Math.min(1, MAP_SIDE / big);
  const ref = given[0];
  const w = Math.max(1, Math.round(ref.w * k)), h = Math.max(1, Math.round(ref.h * k));
  const data = new Uint8Array(w * h * 4);
  const defaults = { depth: 128, roughness: 178, emissive: 0, interact: Math.round(Math.max(0, Math.min(1, interactDefault)) * 255) };
  const chans = ["depth", "roughness", "emissive", "interact"] as const;
  chans.forEach((name, ch) => {
    const src = maps[name];
    let px: Uint8ClampedArray | null = null;
    if (src) {
      const c = canvasOf(w, h);
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(src.src, 0, 0, w, h);
      px = g.getImageData(0, 0, w, h).data;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[((h - 1 - y) * w + x) * 4 + ch] = px ? px[(y * w + x) * 4] : defaults[name];
  });
  return { w, h, data, has: { depth: !!maps.depth, roughness: !!maps.roughness, emissive: !!maps.emissive, interact: !!maps.interact } };
}

/** Loads the pictures a manifest names through `read` (a file lookup) and returns the finished pack. */
export async function buildPack(manifest: ArtPackManifest, read: (file: string) => Promise<Blob | null>, issues: Issue[]): Promise<ArtPackData> {
  const images = new Map<string, PackImage>();
  const mapKeys = new Set<string>();
  for (const k of ["depth", "roughness", "emissive", "interact"] as const) { const v = manifest.maps?.[k]; if (v) mapKeys.add(v); }
  const colour: Record<string, PackImage> = {};
  const grey: Record<string, PackImage> = {};
  for (const [key, file] of Object.entries(manifest.images)) {
    const blob = await read(file);
    if (!blob) { issues.push({ level: mapKeys.has(key) || key === manifest.base ? "error" : "warn", msg: `File "${file}" (images.${key}) was not provided.` }); continue; }
    try {
      const { img, shrunk } = await decodeImage(blob);
      if (shrunk) issues.push({ level: "warn", msg: `"${file}" is larger than ${LIMITS.side}px and was shrunk.` });
      (mapKeys.has(key) ? grey : colour)[key] = img;
      if (!mapKeys.has(key)) images.set(key, img);
    } catch {
      issues.push({ level: "error", msg: `"${file}" could not be decoded as a picture.` });
    }
  }
  const m = manifest.maps;
  const maps = packMaps({
    depth: m?.depth ? grey[m.depth] : undefined, roughness: m?.roughness ? grey[m.roughness] : undefined,
    emissive: m?.emissive ? grey[m.emissive] : undefined, interact: m?.interact ? grey[m.interact] : undefined,
  }, m?.interactDefault ?? 0);
  const base = images.get(manifest.base);
  if (base && manifest.aspect && Math.abs(base.w / base.h - manifest.aspect) > 0.02) issues.push({ level: "warn", msg: `The base picture is ${(base.w / base.h).toFixed(2)}:1, the manifest says ${manifest.aspect}:1.` });
  if (!base) issues.push({ level: "error", msg: "The base picture is missing." });
  return { manifest, images, maps, issues, key: nextKey(manifest.id) };
}

const baseName = (n: string) => n.replace(/^.*[\\/]/, "");

/** An art pack from files picked in the lab. With a manifest.json it is read as written; without one the file names decide (see manifestFromNames). */
export async function loadPackFromFiles(files: File[], theme: string, label: string): Promise<ArtPackData> {
  const byName = new Map<string, File>();
  for (const f of files) byName.set(baseName(f.name).toLowerCase(), f);
  const rel = new Map<string, File>();
  for (const f of files) { const r = ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name).split("/").slice(1).join("/"); if (r) rel.set(r.toLowerCase(), f); }
  const lookup = async (file: string) => rel.get(file.toLowerCase()) ?? byName.get(baseName(file).toLowerCase()) ?? null;
  const issues: Issue[] = [];
  const mf = byName.get("manifest.json");
  let manifest: ArtPackManifest | null = null;
  if (mf) {
    let raw: unknown = null;
    try { raw = JSON.parse(await mf.text()); } catch { issues.push({ level: "error", msg: "manifest.json is not valid JSON." }); }
    const p = parseManifest(raw);
    issues.push(...p.issues);
    manifest = p.manifest;
  } else {
    const r = manifestFromNames(files.map((f) => baseName(f.name)), theme, label);
    manifest = r.manifest;
    if (!manifest) issues.push({ level: "error", msg: "No manifest.json and no file named base.png (or background.png)." });
    else {
      issues.push({ level: "warn", msg: "No manifest.json: the pack was assembled from the file names with default motion. Add a manifest.json to set it." });
      for (const n of r.ignored) issues.push({ level: "warn", msg: `"${n}" was ignored (name does not match the convention).` });
    }
  }
  if (!manifest) return { manifest: emptyManifest(theme, label), images: new Map(), maps: null, issues, key: nextKey("invalid") };
  manifest.name = label || manifest.name;
  return buildPack(manifest, lookup, issues);
}

export const emptyManifest = (theme: string, name: string): ArtPackManifest => ({ format: "yachtlab-art-pack/1", id: `${theme}.invalid`, theme, name, license: "n/a", images: {}, base: "base" });

type Glob = Record<string, () => Promise<string>>;
/** Packs committed under art-packs/<theme>/<pack>/ (the folder is empty until the OWNER approves art). */
const COMMITTED = import.meta.glob("../../../art-packs/**/*.{json,png,webp,jpg,jpeg}", { query: "?url", import: "default" }) as Glob;

export function committedPacks(theme: string): { id: string; label: string; manifestPath: string }[] {
  const out: { id: string; label: string; manifestPath: string }[] = [];
  for (const p of Object.keys(COMMITTED)) {
    const m = p.match(/art-packs\/([^/]+)\/([^/]+)\/manifest\.json$/);
    if (m && m[1] === theme) out.push({ id: `${m[1]}/${m[2]}`, label: m[2], manifestPath: p });
  }
  return out;
}

export async function loadCommittedPack(manifestPath: string): Promise<ArtPackData> {
  const dir = manifestPath.replace(/manifest\.json$/, "");
  const url = await COMMITTED[manifestPath]();
  const issues: Issue[] = [];
  const p = parseManifest(await (await fetch(url)).json());
  issues.push(...p.issues);
  if (!p.manifest) return { manifest: emptyManifest("?", "?"), images: new Map(), maps: null, issues, key: nextKey("invalid") };
  return buildPack(p.manifest, async (file) => {
    const loader = COMMITTED[dir + file];
    return loader ? (await fetch(await loader())).blob() : null;
  }, issues);
}
