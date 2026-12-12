/**
 * ART-RESET-1: the art pack, the unit of art this engine takes in. A pack is a folder of finished pictures (made outside the code, by the OWNER's
 * image tools or an artist) plus a small `manifest.json` that says which picture is which and how the engine may move or light it.
 * The engine adds motion and reaction to the finished picture; it does not paint the board. Spec: docs/art/ART-PACK-SPEC.md.
 *
 * Coordinates in the manifest are art space: x, y in 0..1 over the base picture, y DOWN (the way an artist reads an image).
 */
export const ART_PACK_FORMAT = "yachtlab-art-pack/1" as const;

export type Vec3 = [number, number, number];

export type Frames = { cols: number; rows: number; frames: number; fps: number };
export type Rect = [number, number, number, number];

export type SpriteDef = {
  id: string;
  /** Key of `images`. */
  image: string;
  /** Optional second picture (same size and rect): colour that is added on top, for lit windows, eyes, embers. */
  emissive?: string;
  /** Pixel rectangle [x, y, w, h] inside `image` (an atlas), y down. */
  rect?: Rect;
  /** A grid of animation frames inside the rect; frame 0 is the still pose. */
  sheet?: Frames;
  x: number;
  y: number;
  /** Width as a fraction of the base picture's width. */
  w: number;
  /** Degrees, clockwise. */
  rot?: number;
  /** Pivot inside the sprite, 0..1, y down. Default: bottom centre. */
  pivot?: [number, number];
  /** Draw order, low first. */
  z?: number;
  opacity?: number;
  /** Lv.2: a gentle rock around the pivot. amp in degrees, speed in radians per second. */
  sway?: { amp: number; speed: number; phase?: number };
  /** Lv.3: pushed away by dice (strength in tray heights, radius in tray heights). */
  react?: { push: number; radius: number; tilt?: number };
  /** A soft contact shadow cast from the picture's own alpha. dx, dy in sprite widths, blur in mip levels (0..4). */
  shadow?: { dx: number; dy: number; blur: number; opacity: number };
  /** Gain and slow pulse of the emissive picture. */
  glow?: { gain: number; pulse?: number };
};

export type EmitterKind = "fall" | "rise" | "drift" | "twinkle" | "burst";
export type EmitterDef = {
  id: string;
  image: string;
  rect?: Rect;
  sheet?: Frames;
  kind: EmitterKind;
  /** Instances at full quality (burst: shared by the 8 most recent impacts). */
  count: number;
  /** Width as a fraction of the base picture's width. */
  size: number;
  sizeVar?: number;
  speed?: number;
  /** Region in art space [x0, y0, x1, y1]. */
  area?: Rect;
  sway?: number;
  wind?: number;
  spin?: number;
  opacity?: number;
  tint?: Vec3;
  blend?: "normal" | "add";
};

export type OverlayDef = {
  image: string;
  blend: "normal" | "add" | "multiply" | "screen";
  opacity?: number;
  /** Art widths per second, Lv.2 and up. */
  scroll?: [number, number];
  scale?: number;
  tile?: boolean;
};

export type PointLight = { x: number; y: number; radius: number; color: Vec3; intensity: number; flicker?: number };

export type ArtPackManifest = {
  format: typeof ART_PACK_FORMAT;
  id: string;
  theme: string;
  name: string;
  /** Where the pictures come from and under what terms (required: no pack without a stated origin). */
  license: string;
  credit?: string;
  /** Optional: width / height of the base picture; a mismatch with the real picture is reported. */
  aspect?: number;
  /** Image key → file name inside the pack. */
  images: Record<string, string>;
  base: string;
  maps?: {
    depth?: string;
    roughness?: string;
    emissive?: string;
    interact?: string;
    /** OpenGL-style normal map (green = up in the picture). */
    normal?: string;
    /** Where no interact map exists: 0 = nothing reacts, 1 = everything does. */
    interactDefault?: number;
  };
  material?: { image: string; scale: number; strength: number };
  lighting?: {
    /** 0 = the picture exactly as drawn, 1 = fully lit by the maps. */
    strength?: number;
    key?: { angle: number; height: number; color?: Vec3; intensity?: number; drift?: number };
    ambient?: number;
    specular?: number;
    emissive?: number;
    points?: PointLight[];
  };
  sprites?: SpriteDef[];
  emitters?: EmitterDef[];
  overlays?: OverlayDef[];
  reactions?: {
    /** Lv.3 ripples through the base picture where the interact map allows. amplitude in tray heights. */
    ripple?: { amplitude: number; speed: number; wavelength: number; decay: number };
    /** Lv.3 emissive boost around impacts. */
    glow?: number;
  };
};

export const LIMITS = { sprites: 48, emitterInstances: 400, emitters: 8, overlays: 4, points: 6, side: 2048 } as const;

export type Issue = { level: "error" | "warn"; msg: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Checks a manifest read from JSON. Returns the manifest with numbers clamped to what the engine supports (or null on an error) and the list of
 * issues: errors stop the pack, warnings are shown in the lab and the pack still loads.
 */
export function parseManifest(raw: unknown): { manifest: ArtPackManifest | null; issues: Issue[] } {
  const issues: Issue[] = [];
  const err = (msg: string) => issues.push({ level: "error", msg });
  const warn = (msg: string) => issues.push({ level: "warn", msg });
  if (!isObj(raw)) { err("manifest.json is not an object."); return { manifest: null, issues }; }
  if (raw.format !== ART_PACK_FORMAT) err(`format must be "${ART_PACK_FORMAT}".`);
  for (const k of ["id", "theme", "name", "base"] as const) if (typeof raw[k] !== "string" || !raw[k]) err(`"${k}" is required.`);
  if (typeof raw.license !== "string" || raw.license.trim().length < 3) err(`"license" is required: say where the pictures come from and under what terms.`);
  const images = isObj(raw.images) ? (raw.images as Record<string, unknown>) : null;
  if (!images) err(`"images" is required.`);
  else for (const [k, v] of Object.entries(images)) if (typeof v !== "string" || !/\.(png|webp|jpg|jpeg)$/i.test(v)) err(`images.${k}: a .png, .webp or .jpg file name is required.`);
  if (issues.some((i) => i.level === "error")) return { manifest: null, issues };
  const m = raw as unknown as ArtPackManifest;
  const has = (key: unknown, where: string) => {
    if (typeof key !== "string" || !(key in m.images)) { err(`${where}: image "${String(key)}" is not listed in "images".`); return false; }
    return true;
  };
  has(m.base, "base");
  for (const k of ["depth", "roughness", "emissive", "interact", "normal"] as const) if (m.maps?.[k] !== undefined) has(m.maps[k], `maps.${k}`);
  if (m.material) has(m.material.image, "material");

  const sprites = Array.isArray(m.sprites) ? m.sprites : [];
  if (sprites.length > LIMITS.sprites) err(`At most ${LIMITS.sprites} sprites (got ${sprites.length}); pack small objects into one sprite or bake them into the base.`);
  const ids = new Set<string>();
  for (const s of sprites) {
    if (!isObj(s) || typeof s.id !== "string") { err("A sprite has no id."); continue; }
    if (ids.has(s.id)) err(`Sprite id "${s.id}" appears twice.`);
    ids.add(s.id);
    has(s.image, `sprite ${s.id}`);
    if (s.emissive !== undefined) has(s.emissive, `sprite ${s.id} emissive`);
    s.x = clamp(num(s.x, 0.5), -0.2, 1.2);
    s.y = clamp(num(s.y, 0.5), -0.2, 1.2);
    s.w = clamp(num(s.w, 0.1), 0.005, 1.5);
    if (s.shadow) s.shadow.blur = clamp(num(s.shadow.blur, 2), 0, 4);
    if (s.sheet && (s.sheet.cols < 1 || s.sheet.rows < 1 || s.sheet.frames < 1 || s.sheet.frames > s.sheet.cols * s.sheet.rows)) err(`sprite ${s.id}: sheet frames do not fit the grid.`);
  }
  const emitters = Array.isArray(m.emitters) ? m.emitters : [];
  if (emitters.length > LIMITS.emitters) err(`At most ${LIMITS.emitters} emitters.`);
  let inst = 0;
  for (const e of emitters) {
    if (!isObj(e) || typeof e.id !== "string") { err("An emitter has no id."); continue; }
    has(e.image, `emitter ${e.id}`);
    e.count = clamp(Math.round(num(e.count, 20)), 1, LIMITS.emitterInstances);
    e.size = clamp(num(e.size, 0.02), 0.002, 0.3);
    inst += e.count;
    if (!["fall", "rise", "drift", "twinkle", "burst"].includes(e.kind)) err(`emitter ${e.id}: unknown kind "${String(e.kind)}".`);
  }
  if (inst > LIMITS.emitterInstances) err(`Emitters add up to ${inst} instances; the limit is ${LIMITS.emitterInstances}.`);
  const overlays = Array.isArray(m.overlays) ? m.overlays : [];
  if (overlays.length > LIMITS.overlays) err(`At most ${LIMITS.overlays} overlays.`);
  for (const o of overlays) has(o.image, "overlay");
  if ((m.lighting?.points?.length ?? 0) > LIMITS.points) err(`At most ${LIMITS.points} point lights.`);
  if (m.lighting && m.lighting.strength !== undefined && m.lighting.strength > 0 && !m.maps?.normal && !m.maps?.depth) warn("lighting.strength > 0 without a normal or depth map lights a flat picture; add a map or set the strength to 0.");
  if (m.maps?.interactDefault === undefined && !m.maps?.interact && m.reactions?.ripple) warn("A ripple is set but no interact map and no interactDefault: nothing will ripple.");
  if (!m.credit) warn(`"credit" is empty (author or tool, and the date).`);
  return { manifest: issues.some((i) => i.level === "error") ? null : m, issues };
}

/** The fixed look of a pack's lighting once the optional parts are filled in. */
export function resolveLighting(m: ArtPackManifest) {
  const l = m.lighting ?? {};
  const key = l.key ?? { angle: 135, height: 0.8 };
  return {
    strength: clamp(num(l.strength, 0), 0, 1),
    ambient: clamp(num(l.ambient, 0.55), 0, 1),
    keyAngle: (num(key.angle, 135) * Math.PI) / 180,
    keyHeight: clamp(num(key.height, 0.8), 0.15, 2),
    keyColor: (key.color ?? [1, 0.97, 0.9]) as Vec3,
    keyIntensity: clamp(num(key.intensity, 0.45), 0, 2),
    drift: clamp(num(key.drift, 0), 0, 1),
    specular: clamp(num(l.specular, 0.25), 0, 2),
    emissive: clamp(num(l.emissive, 1), 0, 3),
    points: (l.points ?? []).slice(0, LIMITS.points),
  };
}

export function resolveRipple(m: ArtPackManifest) {
  const r = m.reactions?.ripple;
  return r ? { amplitude: clamp(num(r.amplitude, 0.01), 0, 0.05), speed: clamp(num(r.speed, 0.5), 0.05, 2), wavelength: clamp(num(r.wavelength, 0.09), 0.02, 0.4), decay: clamp(num(r.decay, 1.6), 0.2, 8) } : null;
}

/** A pack's own picture of what was loaded: file sizes are not known here, so the estimate is from decoded sizes (RGBA8 + a third more for mipmaps). */
export function estimateTextureMB(sizes: Array<[number, number]>): number {
  return sizes.reduce((s, [w, h]) => s + w * h * 4 * 1.34, 0) / (1024 * 1024);
}

/**
 * The names the lab accepts when a folder has no manifest.json (the quick path for pictures straight from an image tool): base, depth, roughness,
 * emissive, interact, normal, material, overlay-*, sprite-*, particle-*. Everything else is ignored and said so.
 */
export function manifestFromNames(names: string[], theme: string, name: string): { manifest: ArtPackManifest | null; ignored: string[] } {
  const ext = /\.(png|webp|jpg|jpeg)$/i;
  const images: Record<string, string> = {};
  const ignored: string[] = [];
  const maps: NonNullable<ArtPackManifest["maps"]> = {};
  const sprites: SpriteDef[] = [];
  const emitters: EmitterDef[] = [];
  const overlays: OverlayDef[] = [];
  let base = "";
  let material: ArtPackManifest["material"];
  let si = 0;
  for (const n of [...names].sort()) {
    const stem = n.replace(/^.*\//, "").replace(ext, "").toLowerCase();
    if (!ext.test(n)) { ignored.push(n); continue; }
    images[stem] = n;
    if (stem === "base" || stem === "background") base = stem;
    else if (["depth", "roughness", "emissive", "interact", "normal"].includes(stem)) maps[stem as "depth"] = stem;
    else if (stem === "material") material = { image: stem, scale: 4, strength: 0.5 };
    else if (stem.startsWith("overlay")) overlays.push({ image: stem, blend: /add|glow|ray/.test(stem) ? "add" : "normal", opacity: 1 });
    else if (stem.startsWith("particle")) emitters.push({ id: stem, image: stem, kind: /rise/.test(stem) ? "rise" : /twinkle/.test(stem) ? "twinkle" : /drift|float/.test(stem) ? "drift" : "fall", count: 24, size: 0.02, speed: 0.12, area: [0, 0, 1, 1], sway: 0.03 });
    else if (stem.startsWith("sprite")) {
      sprites.push({ id: stem, image: stem, x: 0.2 + 0.15 * (si % 5), y: 0.75 - 0.1 * Math.floor(si / 5), w: 0.12, z: si, sway: { amp: 2, speed: 1.2, phase: si }, react: { push: 0.06, radius: 0.18, tilt: 3 }, shadow: { dx: 0.05, dy: -0.04, blur: 2, opacity: 0.35 } });
      si++;
    } else { delete images[stem]; ignored.push(n); }
  }
  if (!base) return { manifest: null, ignored };
  if (maps.interact || maps.depth || maps.normal) maps.interactDefault = 0;
  return {
    manifest: {
      format: ART_PACK_FORMAT, id: `${theme}.files`, theme, name, license: "OWNER-provided files (terms not stated)", images, base,
      maps: Object.keys(maps).length ? maps : undefined, material, sprites, emitters, overlays,
      lighting: maps.normal || maps.depth ? { strength: 0.6 } : undefined,
      reactions: { ripple: { amplitude: 0.012, speed: 0.5, wavelength: 0.09, decay: 1.6 }, glow: 0.8 },
    },
    ignored,
  };
}
