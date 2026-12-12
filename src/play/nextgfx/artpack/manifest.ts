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

export type MinLevel = 1 | 2 | 3;
export type QualityRank = "low" | "mid" | "high";

export type SpriteDef = {
  id: string;
  /** Lowest level that shows it (default 1: a static object of the theme, in every level). */
  minLevel?: MinLevel;
  /** Hidden below this graphics quality (default: shown on every tier). */
  minQuality?: QualityRank;
  /** Lv.2: a plant bending in the wind, not a rigid rock: the sprite's upper part leans, the base stays. amp in sprite widths. */
  bend?: { amp: number; speed: number; phase?: number };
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
  minLevel?: MinLevel;
  minQuality?: QualityRank;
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
  id?: string;
  image: string;
  minLevel?: MinLevel;
  minQuality?: QualityRank;
  /** A slow sway of the whole layer (foreground kelp, hanging cloth): amplitude in art widths, speed in rad/s. Lv.2 and up. */
  sway?: { x: number; y: number; speed: number };
  blend: "normal" | "add" | "multiply" | "screen";
  opacity?: number;
  /** Art widths per second, Lv.2 and up. */
  scroll?: [number, number];
  scale?: number;
  tile?: boolean;
};

/**
 * A creature that comes and goes: it enters from outside the board, follows a curved path with changing speed, turns smoothly, swims or flaps through its
 * sprite sheet and leaves. A group (a school, a flock) follows the same path with its own spacing. At Lv.3 the dice scare it (it veers away and comes back).
 * Everything is simulated on the CPU from a seeded generator, so the same pack always plays the same sequence (and a test can measure it).
 */
export type ActorDef = {
  id: string;
  image: string;
  rect?: Rect;
  sheet?: Frames;
  /** Width as a fraction of the base picture's width, at depth 1 (nearest). */
  size: number;
  /** Default 2: creatures live in the moving world. */
  minLevel?: 2 | 3;
  minQuality?: QualityRank;
  /** Seconds between two appearances [min, max]. */
  every: [number, number];
  /** Seconds until the first appearance after the level starts (default: a third of the shortest interval; the first one is also pre-played). */
  delay?: number;
  /** How many appearances may be on the board at once (default 1). */
  maxConcurrent?: number;
  group?: { count: [number, number]; spread: number; gap: number };
  path?: { from?: "left" | "right" | "top" | "bottom" | "any"; curve?: number };
  /** Art widths per second at depth 1. */
  speed: [number, number];
  /** 0..1: how much the speed changes along the path. */
  speedVar?: number;
  /** Turning rate in rad/s (default 2.5). */
  turn?: number;
  /** [far, near] 0..1, picked per appearance. */
  depth?: [number, number];
  scaleByDepth?: [number, number];
  opacityByDepth?: [number, number];
  speedByDepth?: [number, number];
  /** "side": drawn facing right and mirrored when it swims left (fish, whales); "heading": rotated to the heading (seen from above: birds). */
  facing?: "side" | "heading";
  /** Drawn behind the sprites (default "front"): a fish behind a kelp stand, a bee among flowers needs the stems in front of it. */
  layer?: "back" | "front";
  /** Insects, butterflies: a quick side-to-side beat across the path (amp in tray heights, freq in Hz), per member out of phase. Not a replacement for the curved path. */
  flutter?: { amp: number; freq: number };
  /** Grasshoppers, ground insects: the group moves only during a hop (an arc of `height` tray heights over `duration` s) and rests between hops (`rest` s [min, max]). */
  hop?: { height: number; duration: number; rest: [number, number] };
  /** Lv.3: veer away from the dice (radius in tray heights, strength 0..3). */
  avoid?: { radius: number; strength: number };
  shadow?: { dx: number; dy: number; blur: number; opacity: number };
};

export type MomentKind = "straight" | "full" | "small" | "bonus" | "yacht" | "win" | "keep";
/** A special moment (Lv.3): for `duration` seconds the world answers a combination. Any part may be left out. */
export type MomentDef = {
  duration: number;
  /** Extra emissive gain at the peak. */
  glow?: number;
  /** Multiplier on the flow-map speed at the peak. */
  flow?: number;
  /** Actors that appear now (they ignore their timers), by id. */
  spawn?: string[];
  /** Overlay (by id) that fades up to its full opacity at the peak, even if it is faint or hidden otherwise. */
  overlay?: string;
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
    /** Flow map: R = direction x, G = direction y (128 = still), B = how strongly this spot flows. */
    flow?: string;
    /** Where no interact map exists: 0 = nothing reacts, 1 = everything does. */
    interactDefault?: number;
  };
  material?: { image: string; scale: number; strength: number };
  /** Lv.2+: flowing parts of the base picture (lava, a river): follows maps.flow. strength in art widths of travel per cycle, cycle in seconds. */
  flow?: { strength: number; cycle: number; minLevel?: MinLevel };
  /** Lv.2+: a gentle refraction of the base picture where the interact map allows (water). amplitude in tray heights. */
  refraction?: { amplitude: number; speed: number; scale: number; minLevel?: MinLevel };
  /** Distance haze for creatures: far ones fade toward `color` (amount 0..1 at depth 0). */
  fog?: { color: Vec3; amount: number };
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
  actors?: ActorDef[];
  moments?: Partial<Record<MomentKind, MomentDef>>;
  /** Sound files of the pack (not played by the lab's picture view; see docs/art/ART-PACK-SPEC.md §4.7). */
  sounds?: {
    ambient?: { file: string; gain?: number; minLevel?: MinLevel };
    events?: Partial<Record<"land" | "impact" | MomentKind, { file: string; gain?: number }>>;
  };
  reactions?: {
    /** Lv.3 ripples through the base picture where the interact map allows. amplitude in tray heights. */
    ripple?: { amplitude: number; speed: number; wavelength: number; decay: number };
    /** Lv.3 emissive boost around impacts. */
    glow?: number;
  };
};

export const LIMITS = { sprites: 48, emitterInstances: 400, emitters: 8, overlays: 4, points: 6, side: 2048, actors: 12, actorInstances: 48 } as const;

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
  for (const k of ["depth", "roughness", "emissive", "interact", "normal", "flow"] as const) if (m.maps?.[k] !== undefined) has(m.maps[k], `maps.${k}`);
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
  const overlayIds = new Set(overlays.map((o) => o.id).filter(Boolean));
  if (m.flow && !m.maps?.flow) warn(`"flow" is set but maps.flow is missing: nothing will flow.`);
  const actors = Array.isArray(m.actors) ? m.actors : [];
  if (actors.length > LIMITS.actors) err(`At most ${LIMITS.actors} actors.`);
  const actorIds = new Set<string>();
  let actorInst = 0;
  for (const a of actors) {
    if (!isObj(a) || typeof a.id !== "string") { err("An actor has no id."); continue; }
    if (actorIds.has(a.id) || ids.has(a.id)) err(`Actor id "${a.id}" is used twice.`);
    actorIds.add(a.id);
    has(a.image, `actor ${a.id}`);
    const rng = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "number" && Number.isFinite(x));
    if (!rng(a.every) || a.every[0] <= 0 || a.every[1] < a.every[0]) err(`actor ${a.id}: "every" must be [min, max] seconds with 0 < min <= max.`);
    if (!rng(a.speed) || a.speed[0] <= 0 || a.speed[1] < a.speed[0]) err(`actor ${a.id}: "speed" must be [min, max] art widths per second with 0 < min <= max.`);
    a.size = clamp(num(a.size, 0.08), 0.01, 1.2);
    a.maxConcurrent = clamp(Math.round(num(a.maxConcurrent, 1)), 1, 8);
    if (a.group) {
      if (!rng(a.group.count) || a.group.count[0] < 1) err(`actor ${a.id}: group.count must be [min, max] with min >= 1.`);
      else actorInst += a.maxConcurrent * a.group.count[1];
    } else actorInst += a.maxConcurrent;
    if (a.sheet && (a.sheet.cols < 1 || a.sheet.rows < 1 || a.sheet.frames < 1 || a.sheet.frames > a.sheet.cols * a.sheet.rows)) err(`actor ${a.id}: sheet frames do not fit the grid.`);
    if (a.layer !== undefined && a.layer !== "back" && a.layer !== "front") err(`actor ${a.id}: layer is "back" or "front".`);
    if (a.flutter) { a.flutter.amp = clamp(num(a.flutter.amp, 0.01), 0, 0.1); a.flutter.freq = clamp(num(a.flutter.freq, 3), 0.2, 12); }
    if (a.hop) { a.hop.height = clamp(num(a.hop.height, 0.05), 0, 0.3); a.hop.duration = clamp(num(a.hop.duration, 0.35), 0.1, 2); if (!rng(a.hop.rest) || a.hop.rest[0] < 0 || a.hop.rest[1] < a.hop.rest[0]) err(`actor ${a.id}: hop.rest must be [min, max] seconds.`); }
    if (a.minLevel !== undefined && a.minLevel !== 2 && a.minLevel !== 3) err(`actor ${a.id}: minLevel is 2 or 3 (creatures live in the moving world).`);
  }
  if (actorInst > LIMITS.actorInstances) err(`Actors can be on screen up to ${actorInst} at once; the limit is ${LIMITS.actorInstances}.`);
  for (const [kind, mo] of Object.entries(m.moments ?? {})) {
    if (!["straight", "full", "small", "bonus", "yacht", "win", "keep"].includes(kind)) { err(`moments.${kind}: unknown moment.`); continue; }
    if (!mo || !(mo.duration > 0) || mo.duration > 12) err(`moments.${kind}: duration is 0..12 seconds.`);
    for (const id of mo?.spawn ?? []) if (!actorIds.has(id)) err(`moments.${kind}: actor "${id}" does not exist.`);
    if (mo?.overlay && !overlayIds.has(mo.overlay)) err(`moments.${kind}: overlay "${mo.overlay}" has no id in "overlays".`);
  }
  for (const [k, v] of Object.entries(m.sounds?.events ?? {})) if (v && !/\.(ogg|mp3|wav|m4a)$/i.test(v.file)) err(`sounds.events.${k}: an .ogg, .mp3, .wav or .m4a file name is required.`);
  if (m.sounds?.ambient && !/\.(ogg|mp3|wav|m4a)$/i.test(m.sounds.ambient.file)) err("sounds.ambient: an .ogg, .mp3, .wav or .m4a file name is required.");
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

export function resolveFlow(m: ArtPackManifest) {
  return m.flow && m.maps?.flow ? { strength: clamp(num(m.flow.strength, 0.03), 0, 0.3), cycle: clamp(num(m.flow.cycle, 6), 1, 40), minLevel: (m.flow.minLevel ?? 2) as MinLevel } : null;
}
export function resolveRefraction(m: ArtPackManifest) {
  const r = m.refraction;
  return r ? { amplitude: clamp(num(r.amplitude, 0.004), 0, 0.03), speed: clamp(num(r.speed, 0.4), 0.05, 3), scale: clamp(num(r.scale, 6), 1, 30), minLevel: (r.minLevel ?? 2) as MinLevel } : null;
}
const QRANK: Record<QualityRank, number> = { low: 0, mid: 1, high: 2 };
/** Whether something with `minLevel` / `minQuality` is shown at `level` on a tier whose simulation grid height is `sim` (the tier tables in core.ts: 72 / 108 / 156). */
export function shownAt(def: { minLevel?: number; minQuality?: QualityRank }, level: number, sim: number): boolean {
  const tier = sim >= 156 ? 2 : sim >= 108 ? 1 : 0;
  return (def.minLevel ?? 1) <= level && QRANK[def.minQuality ?? "low"] <= tier;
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
