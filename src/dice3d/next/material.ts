/**
 * GRAPHICS-METHOD-1: the dice materials (rollout.ts says which are on in the game). The surface comes from scripts/art3d/dice (a solid cut out of a 3D pattern, so grain and veins run over the
 * edges); clear stones are lit from inside: the view ray is bent into the cube, bounced off its far walls and tinted by the distance it travels.
 */
import * as THREE from "three";
import { loadMap } from "./load-map";

const FILES = import.meta.glob("./sheets/*.webp", { query: "?url", import: "default", eager: true }) as Record<string, string>;
type Inside = { /** 0 cut stone, 1 ice, 2 deep space, 3 aurora, 4 cast glass, 5 deep sea */ kind: 0 | 1 | 2 | 3 | 4 | 5; /** cut of a stone: 0 square steps, 1 brilliant (facets fan out), 2 emerald cut (long steps, a garden of inclusions) */ cut?: 0 | 1 | 2; tint: [number, number, number]; absorb: [number, number, number]; ior: number; /** the two colours that flash in the stone at Lv.2 and 3 (glass: the ribbons drawn through it) */ fire?: [number, number] };
type Spec = { clearcoat?: number; coatRough?: number; env: number; masks?: boolean; glow?: { low: number; high: number; k: number }; inside?: Inside; /** plants or coral cast in clear resin: the colour sheet is a view from above, red of the second sheet its height. See bake_botanical.py */ bed?: number; /** how much the flat faces are domed for reflections */ pillow?: number; /** thin-film colour: strength */ film?: number; /** light of the enhanced levels */ aura?: number };
const GLAZE: Spec = { pillow: 0.12, env: 0.6, clearcoat: 0.9, coatRough: 0.06 };
const SPECS: Record<string, Spec> = {
  classic: { pillow: 0.10, env: 0.55, clearcoat: 0.7, coatRough: 0.08 },
  wood_walnut: { env: 0.4, clearcoat: 0.35, coatRough: 0.3 },
  marble_black: { env: 0.75, clearcoat: 0.8, coatRough: 0.05 },
  gold: { pillow: 0.62, env: 1.9, masks: true, aura: 0xffd75e },
  ruby: { env: 1.0, clearcoat: 1, coatRough: 0.03, aura: 0xff5c7a, inside: { kind: 0, cut: 1, tint: [1.6, 0.21, 0.29], absorb: [0.18, 2.4, 1.9], ior: 1.76, fire: [0xff7a1e, 0xff3fb4] } },
  frost: { env: 1.0, masks: true, inside: { kind: 1, tint: [0.80, 0.95, 1.0], absorb: [1.25, 0.42, 0.16], ior: 1.31 } },
  lava: { env: 0.3, masks: true, aura: 0xff7a2a, glow: { low: 0xd01800, high: 0xffc24a, k: 1.5 } },
  galaxy: { env: 0.9, clearcoat: 1, coatRough: 0.03, aura: 0xa48cff, inside: { kind: 2, tint: [0.42, 0.30, 1.0], absorb: [1, 1, 1], ior: 1.45 } },
  heaven_wing: { pillow: 0.12, env: 0.85, clearcoat: 0.6, coatRough: 0.06, masks: true, aura: 0xffe9a0 },
  hell_ember: { env: 0.9, clearcoat: 0.9, coatRough: 0.05, masks: true, aura: 0xff5a2a, glow: { low: 0xc01400, high: 0xffb03c, k: 1.35 } },
  mint: GLAZE, pastel_pink: GLAZE, pastel_sky: GLAZE, pastel_lemon: GLAZE, pastel_lavender: GLAZE, pastel_peach: GLAZE,
  ink: { pillow: 0.34, env: 1.1, clearcoat: 1, coatRough: 0.03, masks: true },
  sunset: { env: 0.6, clearcoat: 0.8, coatRough: 0.06 },
  royal: { pillow: 0.18, env: 1.2, clearcoat: 0.8, coatRough: 0.05, masks: true },
  wood_oak: { env: 0.4, clearcoat: 0.3, coatRough: 0.3 },
  marble_white: { env: 0.6, clearcoat: 0.8, coatRough: 0.05 },
  carbon: { env: 1.0, clearcoat: 1, coatRough: 0.04, masks: true },
  sapphire: { env: 1.0, clearcoat: 1, coatRough: 0.03, aura: 0x6f96ff, inside: { kind: 0, tint: [0.40, 0.62, 1.55], absorb: [2.6, 1.35, 0.12], ior: 1.76, fire: [0x2ff0ff, 0x9a5cff] } },
  emerald: { env: 1.0, clearcoat: 1, coatRough: 0.03, aura: 0x5fe3a4, inside: { kind: 0, cut: 2, tint: [0.42, 1.32, 0.80], absorb: [2.7, 0.22, 1.3], ior: 1.58, fire: [0xd8ff3a, 0x18e8d8] } },
  glass_blue: { env: 1.0, clearcoat: 1, coatRough: 0.02, aura: 0x9fd0ff, inside: { kind: 4, cut: 1, tint: [1.5, 1.9, 2.3], absorb: [2.3, 0.80, 0.10], ior: 1.5, fire: [0x0a24b4, 0x1fa8cc] } },
  glass_amber: { env: 1.0, clearcoat: 1, coatRough: 0.02, aura: 0xffc066, inside: { kind: 4, tint: [2.2, 1.8, 1.3], absorb: [0.10, 0.95, 3.4], ior: 1.5 } },
  silver: { pillow: 0.24, env: 1.7, masks: true, aura: 0xe8f0ff },
  bronze: { pillow: 0.24, env: 1.6, masks: true, aura: 0xffb46b },
  aurora: { env: 0.9, clearcoat: 1, coatRough: 0.03, aura: 0x7af5d0, inside: { kind: 3, tint: [1, 1, 1], absorb: [1, 1, 1], ior: 1.45 } },
  neon_pink: { env: 0.5, masks: true, glow: { low: 0xff1fae, high: 0xff8ae0, k: 1.15 }, aura: 0xff4fcf },
  neon_green: { env: 0.5, masks: true, glow: { low: 0x10e060, high: 0x8dffb8, k: 1.05 }, aura: 0x39ff88 },
  neon_cyan: { env: 0.5, masks: true, glow: { low: 0x08b4ff, high: 0x86ecff, k: 1.05 }, aura: 0x27d7ff },
  hologram: { pillow: 0.5, env: 1.2, clearcoat: 0.6, coatRough: 0.04, masks: true, film: 1.5, aura: 0xc9b6ff },
  thunder: { env: 0.7, clearcoat: 0.9, coatRough: 0.05, masks: true, glow: { low: 0x3a62ff, high: 0xeaf2ff, k: 1.7 }, aura: 0xa9c6ff },
  cookie: { env: 0.4 },
  pebble: { env: 0.35 },
  pixel_cube: { env: 0.6, clearcoat: 0.8, coatRough: 0.08, masks: true, glow: { low: 0x1c4cff, high: 0x58d8ff, k: 0.55 } },
  brass_parchment: { env: 1.2, masks: true },
  ink_hanji: { env: 0.35 },
  gold_ruby: { pillow: 0.55, env: 1.8, masks: true, aura: 0xffb35e },
  sea_pearl: { env: 0.8, clearcoat: 1, coatRough: 0.05, masks: true, film: 0.72, pillow: 0.4, aura: 0x6fe9dc },
  // bed = how deep the scene lies under the resin, in die widths, over the size of the pictured area
  meadow: { env: 0.8, clearcoat: 1, coatRough: 0.03, bed: 0.34 / 0.72, aura: 0xd6ff8a },
  flower: { env: 0.8, clearcoat: 1, coatRough: 0.03, bed: 0.34 / 0.8, aura: 0xffc0d8 },
  sakura: { env: 0.8, clearcoat: 1, coatRough: 0.03, bed: 0.20 / 0.8, aura: 0xffb7cf },
  abyss: { env: 0.9, clearcoat: 1, coatRough: 0.03, aura: 0x5ff5e4, inside: { kind: 5, tint: [1, 1, 1], absorb: [1, 1, 1], ior: 1.4 } },
  christmas: { env: 1.0, clearcoat: 0.7, coatRough: 0.06, masks: true, aura: 0xffe0a0 },
};
/** Edge light of the plainer dice at Lv.2 and 3: the same idea at under half the strength, in the colour of the material. A level shows, a rank is not faked. */
const SOFT: Record<string, number> = { mint: 0x9ff5d3, pastel_pink: 0xffb3cf, pastel_sky: 0xb4dcff, pastel_lemon: 0xffef9c, pastel_lavender: 0xd9c2ff, pastel_peach: 0xffcfae, ink: 0xc7402f, sunset: 0xffa24d, royal: 0xffd77a, wood_oak: 0xffd08a, wood_walnut: 0xe0a066, marble_white: 0xffffff, marble_black: 0xd8c7a0, carbon: 0xff8a3c, frost: 0xc8f0ff, cookie: 0xffd9e4, pebble: 0xb6d98a, ink_hanji: 0x8d8a86 };
/**
 * What a goldsmith adds at the enhanced levels. Lv.2: a domed wire let into every face; Lv.3: fittings over the eight corners as well. Both are lit metal, so a
 * level is told apart in a still picture at table size. Fitting shapes: 0 clipped, 1 round, 2 petals, 3 book corner (runs out along the edges), 4 steps.
 * rail = the material already has a frame of its own, so the wire sits on the rolled edges instead.
 */
type Trim = { metal: number; fit: -2 | -1 | 0 | 1 | 2 | 4; rail?: boolean; rough?: number; bold?: boolean };
const GOLD = 0xffc65a, SILVER = 0xe6ecf5, BRASS = 0xe0a94c;
const TRIM: Record<string, Trim> = {
  wood_oak: { metal: 0x9c4a1c, fit: -2, rough: 0.34 },
  wood_walnut: { metal: BRASS, fit: -2, rough: 0.3 },
  marble_white: { metal: GOLD, fit: -1 },
  marble_black: { metal: GOLD, fit: -1 },
  pixel_cube: { metal: SILVER, fit: 4, rail: true },
  brass_parchment: { metal: BRASS, fit: 1, rail: true },
};
/** Dice whose own material grows with the level instead of being trimmed with metal: lava splits open, a cherry branch reaches along the edges, the aurora deepens. */
const GROWS = new Set(["lava", "sakura", "meadow", "flower", "aurora", "galaxy", "abyss", "frost", "thunder", "neon_pink", "neon_green", "neon_cyan", "hell_ember", "heaven_wing", "cookie", "pebble", "ink_hanji", "sea_pearl", "gold", "silver", "mint", "pastel_pink", "pastel_sky", "pastel_lemon", "pastel_lavender", "pastel_peach", "ink", "sunset", "royal", "carbon", "bronze", "ruby", "sapphire", "emerald", "glass_blue", "glass_amber", "hologram", "gold_ruby", "christmas"]);
/** Second light of the grown sheets, painted where their mask has blue. */
const SECOND: Record<string, number> = { neon_pink: 0x08b4ff, neon_green: 0xff7a10, neon_cyan: 0xff1fae, thunder: 0xb43cff };
/** Stone and wood keep their one inlaid line; at Lv.3 their own veins fill with metal around it (fit -1), or a band of marquetry baked into the sheet takes its place (fit -2). */
const TRIM_GLSL = `
uniform vec3 uTrim;
/** x = how much of the pixel is metal, y = 1 in the seam around it, zw = tilt of the domed surface along the middle and the small axis */
vec4 trimOf(vec3 o){ vec3 a = abs(o); float mx = max(a.x, max(a.y, a.z)), mn = min(a.x, min(a.y, a.z)), md = a.x + a.y + a.z - mx - mn; float w = max(fwidth(md) + fwidth(mn), 1e-4) * 0.6; float d;
#if TRIM_RAIL == 1
  d = 0.449 - md;
#else
  { vec2 q = vec2(md, mn) - 0.305; float r = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.060; d = abs(r) - TRIM_W; }
#endif
  vec2 tilt = vec2(TRIM_RAIL == 1 ? 0.0 : clamp(d / TRIM_W + 1.0, 0.0, 1.0) * 0.5, 0.0); 
#if TRIM_FIT >= 0
  // Lv.3 is drawn into the face like marquetry, never wrapped around the corner: the line turns into a corner figure and a hairline runs outside it
  float L = TRIM_RAIL == 1 ? 0.402 : 0.362; vec2 q = vec2(md, mn), k = q - L; float bx = max(k.x, k.y), c;
  #if TRIM_FIT == 0
  float in0 = max(bx, 0.076 - max(-k.x, -k.y)); c = max(max(-in0, bx - 0.046), 0.019 - (abs(k.x + 0.018) + abs(k.y + 0.018)) * 0.7);
  #elif TRIM_FIT == 1
  float in0 = max(bx, 0.086 - length(k)); c = max(max(-in0, bx - 0.046), 0.021 - length(k + 0.014));
  #elif TRIM_FIT == 2
  c = min(max(abs(bx) - 0.013, 0.120 - length(k)), length(k + 0.012) - 0.022);
  { vec2 v = k + 0.012; for (int i = 0; i < 3; i++) { vec2 dir = i == 0 ? vec2(-0.7071) : i == 1 ? vec2(-1.0, 0.0) : vec2(0.0, -1.0); float al = dot(v, dir) - (i == 0 ? 0.050 : 0.078), ac = abs(dot(v, vec2(-dir.y, dir.x))); float hl = i == 0 ? 0.030 : 0.052; c = min(c, (length(vec2(al, ac + hl * 0.75)) - hl * 1.25)); } }
  #else
  { vec2 s = floor(-k / 0.031); c = max(abs(bx) - 0.012, 0.07 - max(-k.x, -k.y)); vec2 f = abs(fract(-k / 0.031) - 0.5) * 0.031; float on = step(0.0, min(s.x, s.y)) * step(max(s.x, s.y), 2.0) * step(abs(s.x + s.y - 2.0), 0.5); c = min(c, mix(0.02, max(f.x, f.y) - 0.0145, on)); }
  #endif
  #if TRIM_RAIL == 0 && TRIM_FIT == 2
  c = min(c, abs(length(max(q - 0.375, 0.0)) + min(max(q.x, q.y) - 0.375, 0.0) - 0.042) - 0.008);
  d = c;
  #elif TRIM_RAIL == 0
  d = c;
  #else
  d = min(d, c);
  #endif
  tilt = vec2(0.0);
#endif
  return vec4(smoothstep(w, -w, d) , smoothstep(0.012 + w, 0.003, d) * smoothstep(-w, w, d), tilt); }`;
export const NEXT_DICE = Object.keys(SPECS);

/** Random lattice for the noise inside clear dice. One filtered fetch replaces eight hashes, with the same shape of noise. */
function latticeTexture(): THREE.Data3DTexture {
  const n = 32, data = new Uint8Array(n * n * n * 4); let h = 0x2545f491;
  for (let i = 0; i < data.length; i++) { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; data[i] = h >>> 24; }
  const t = new THREE.Data3DTexture(data, n, n, n); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}

const INSIDE_HEAD = /* glsl */ `
#define CUT_W (INSIDE_LEVEL == 3 ? 14.0 : 8.0) // the finest stone has the most facets
uniform vec3 inTint, inAbsorb, inFireA, inFireB; uniform float inIor;
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
uniform mediump sampler3D uLattice;
vec4 vn4(vec3 p){ vec3 i = floor(p), f = fract(p); return texture(uLattice, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0); }
float vn(vec3 p){ return vn4(p).r; }
/** distance to the wall ahead, starting inside the cube */
float exitBox(vec3 o, vec3 d, out vec3 n){ vec3 t = (0.5 * sign(d) - o) / d; float m = min(t.x, min(t.y, t.z)); n = -sign(d) * step(t.xyz, vec3(m + 1e-5)); return max(m, 0.0); }
vec3 studio(vec3 d, float r){ vec3 w = normalize(vWx * d.x + vWy * d.y + vWz * d.z); return textureCubeUV(envMap, w, r).rgb; }
#if INSIDE_KIND == 1
// ice scatters the room into a smooth top-to-bottom gradient, so the sharp studio map is not needed
vec3 seen(vec3 d){ float h = normalize(vWx * d.x + vWy * d.y + vWz * d.z).y; return mix(vec3(0.16, 0.17, 0.19), vec3(0.86, 0.84, 0.82), smoothstep(-0.7, 0.9, h)); }
#elif INSIDE_KIND == 0
// a gem lives on contrast: the lamps flash, the rest of the room falls away
vec3 seen(vec3 d){ vec3 c = studio(d, 0.06); return c * (0.25 + 2.6 * dot(c, vec3(0.333))); }
#else
vec3 seen(vec3 d){ return studio(d, 0.42); }
#endif
vec3 insideOf(){
  vec3 I = normalize(vObj - vObjEye), N = normalize(vObjN); vec3 d = refract(I, N, 1.0 / inIor); vec3 p = vObj * 0.985; vec3 n; vec3 sum = vec3(0.0); float len = 0.0; vec3 fire = vec3(0.0);
#if INSIDE_KIND == 2
  // deep space held in resin: a spiral galaxy hangs in the middle of the die, faint gas around it, stars of every size in front and behind
  float t = min(exitBox(p, d, n), 1.3); vec3 a = vec3(0.004, 0.005, 0.022);
  for (int k = 0; k < 2; k++) { if (uLite > 0.5 && k > 0) break; vec3 q = p + d * t * (0.35 + 0.5 * float(k)); vec4 w = vn4(q * 2.1 + 5.0); vec4 m = vn4(q * 6.0 + w.gba * 1.6); float g = smoothstep(INSIDE_LEVEL == 1 ? 0.48 : INSIDE_LEVEL == 2 ? 0.42 : 0.40, 0.95, w.r * 0.6 + m.r * 0.4); vec3 gas = mix(vec3(0.05, 0.10, 0.50), vec3(0.42, 0.08, 0.42), smoothstep(0.35, 0.65, w.g));
    if (INSIDE_LEVEL == 3) gas = mix(gas * 1.3, mix(vec3(1.0, 0.22, 0.42), vec3(0.05, 0.75, 0.85), smoothstep(0.42, 0.62, w.b)), smoothstep(0.40, 0.62, m.g)); // clouds where stars are born: rose and teal
    a += gas * g * (INSIDE_LEVEL == 1 ? 0.35 : INSIDE_LEVEL == 2 ? 1.6 : 0.80) * (uLite > 0.5 ? 1.7 : 1.0); }
  { vec3 G = normalize(vec3(0.46, 0.72, 0.52)), U = normalize(cross(G, vec3(0.0, 0.0, 1.0))), V = cross(G, U); vec3 at = vec3(0.11, -0.05, -0.12); vec3 p0 = p; p -= at; float dn = dot(d, G); dn = abs(dn) < 0.16 ? (dn < 0.0 ? -0.16 : 0.16) : dn;
    float near = -dot(p, d); vec3 cp = p + d * near; float bulge = exp(-dot(cp, cp) * 95.0); // the round core is seen from every side
    for (int k = 0; k < 3; k++) { if (uLite > 0.5 && k != 1) continue; float off = (float(k) - 1.0) * 0.022; float th = (off - dot(p, G)) / dn; if (th < 0.0 || th > t + 0.05) continue; vec3 q = p + d * th; vec2 u = vec2(dot(q, U), dot(q, V)); float r = length(u); if (r > 0.62) continue;
      float an = atan(u.y, u.x); vec4 f1 = vn4(vec3(u * 9.0, 3.0 + off * 40.0)), f2 = vn4(vec3(u * 27.0 + f1.gb * 2.0, 9.0 + off * 90.0)); float ph = 2.0 * an + 6.2 * log(r + 0.035) + (f1.r - 0.5) * 1.7 - uTime * 0.05;
      float arm = pow(0.5 + 0.5 * cos(ph), 2.2); float lane = smoothstep(0.35, 0.95, 0.5 + 0.5 * cos(ph + 1.15)) * smoothstep(0.35, 0.65, f2.g); float fall = exp(-r * (INSIDE_LEVEL == 1 ? 5.2 : 3.6)) * smoothstep(0.62, 0.36, r); float grain = 0.35 + 1.1 * smoothstep(0.25, 0.85, f2.r * 0.6 + f1.g * 0.4);
      vec3 hue = mix(vec3(1.0, 0.74, 0.50), vec3(0.34, 0.50, 1.0), smoothstep(0.05, 0.24, r)); hue = mix(hue, vec3(1.0, 0.26, 0.58), smoothstep(0.62, 0.80, f2.b) * smoothstep(0.10, 0.2, r));
      a = a * (1.0 - 0.45 * lane * fall * 2.0) + hue * fall * grain * (0.12 + 1.05 * arm) * (1.0 - 0.75 * lane) * (uLite > 0.5 ? 1.7 : 0.78); }
    a += vec3(1.0, 0.82, 0.62) * (bulge * 0.20 + 0.06 * exp(-dot(cp, cp) * 18.0)) * step(0.0, near); p = p0; }
  for (int k = 0; k < 4; k++) { float fk = float(k); vec3 q = p + d * t * (0.04 + 0.27 * fk); float cs = k == 0 ? 7.0 : 13.0 + 7.0 * fk; vec3 s = q * cs, i = floor(s); float hs = h31(i + 7.0 + fk), lim = k == 0 ? 0.95 : 0.88; if (hs > lim) {
    vec3 r = i + 0.5 + 0.5 * (vec3(h31(i + 1.0), h31(i + 2.0), h31(i + 3.0)) - 0.5) - s; r -= d * dot(r, d); float l = length(r) / cs, mag = pow(h31(i + 4.0), 5.0); float rad = 0.0032 + 0.011 * mag; float tw = 0.75 + 0.25 * sin(uTime * (1.0 + 2.0 * mag) + hs * 90.0);
    vec3 tint = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.80, 0.60), h31(i + 9.0)); a += tw * tint * (smoothstep(rad, rad * 0.25, l) * (0.35 + 1.5 * mag) + mag * 0.35 * exp(-l * 70.0) * smoothstep(0.42 / cs, 0.1 / cs, l)); } }
  a /= 1.0 + 3.2 * max(0.0, dot(a, vec3(0.3, 0.5, 0.2)) - 0.14); // nothing in the sky comes near the white of a pip
  return a;
#elif INSIDE_KIND == 3
  // northern lights in resin: every face looks into the same night from its own side. Three curtains hang at different depths; each follows one winding hem,
  // sharp and green below, thinning to violet above, so a band never folds back on itself
  float t = min(exitBox(p, d, n), 0.9); vec3 ap = abs(vObj); bool sx = ap.x > ap.y && ap.x > ap.z, sy = !sx && ap.y > ap.z; vec3 a = vec3(0.0); float side = sx ? 1.0 + step(0.0, vObj.x) : sy ? 3.0 + step(0.0, vObj.y) : 5.0 + step(0.0, vObj.z);
  for (int k = 0; k < INSIDE_LEVEL; k++) { if (INSIDE_LEVEL == 3 && uLite > 0.5 && k == 1) continue; float fk = float(k); vec3 q = p + d * t * (0.10 + 0.22 * fk); vec2 c = sx ? vec2(-q.z * sign(vObj.x), q.y) : sy ? vec2(q.x, -q.z * sign(vObj.y)) : vec2(q.x * sign(vObj.z), q.y); if (k == 0) a = mix(vec3(0.003, 0.012, 0.036), vec3(0.008, 0.034, 0.078), smoothstep(0.5, -0.5, c.y));
    float x = c.x + 0.07 * sin(c.y * 3.0 + fk * 2.0 + side); vec4 w = vn4(vec3(x * 1.9 + uTime * 0.05, side * 5.3 + fk * 2.7, uTime * 0.06)); float hem = (INSIDE_LEVEL == 1 ? -0.10 : INSIDE_LEVEL == 2 ? -0.24 : -0.36) + 0.22 * fk + 0.42 * (w.r - 0.5) + 0.05 * sin(x * 9.0 + w.g * 5.0 + uTime * 0.25);
    float up = c.y - hem; float ray = 0.42 + 0.85 * smoothstep(0.28, 0.80, vn(vec3(x * 17.0 + w.b * 2.0, side + fk * 3.0, uTime * 0.12))); float glow = smoothstep(-0.018, 0.022, up) * exp(-max(up, 0.0) * (INSIDE_LEVEL == 1 ? 6.5 : INSIDE_LEVEL == 2 ? 3.6 : 2.4) * (1.0 + 0.5 * w.b)) + 0.10 * exp(-abs(up) * 9.0); float gate = mix(INSIDE_LEVEL == 1 ? 0.55 : 0.0, 1.0, smoothstep(0.25, 0.55, w.a + 0.12));
    vec3 tint = mix(vec3(0.10, 1.0, 0.52), INSIDE_LEVEL == 1 ? vec3(0.04, 0.42, 0.50) : vec3(0.50, 0.17, 0.95), smoothstep(0.06, 0.46, up)); if (INSIDE_LEVEL == 3) tint = mix(tint, vec3(1.0, 0.16, 0.50), smoothstep(0.20, 0.55, up + 0.12 * fk)); a += tint * glow * ray * gate * (0.95 - 0.22 * fk); }
  vec3 g = floor(vObj * 34.0); a += vec3(0.8, 0.9, 1.0) * step(0.992, h31(g)) * 0.35;
  float md = ap.x + ap.y + ap.z - max(ap.x, max(ap.y, ap.z)) - min(ap.x, min(ap.y, ap.z)); return mix(vec3(0.006, 0.024, 0.058), a, smoothstep(0.478, 0.385, md)); // each face is a window of its own: the light sinks before the corner
#elif INSIDE_KIND == 5
  // the deep: light sinks from above and is gone by the floor; three jellyfish hang at different depths and pulse out of step, sparks drift between them
  float t = min(exitBox(p, d, n), 1.3); vec3 a = vec3(0.0);
  for (int k = 0; k < 3; k++) { vec3 q = p + d * t * (float(k) + 0.5) / 3.0; float down = smoothstep(-0.5, 0.5, q.y); vec4 w = vn4(vec3(q.xz * 3.2 + uTime * 0.05, 1.0)); a += mix(vec3(0.001, 0.008, 0.028) * (INSIDE_LEVEL == 3 ? vec3(95.0, 2.0, 5.5) : INSIDE_LEVEL == 2 ? vec3(4.0, 5.0, 3.0) : vec3(1.0)), vec3(0.010, 0.115, 0.170) * (INSIDE_LEVEL == 1 ? 1.0 : INSIDE_LEVEL == 2 ? 1.7 : 2.6), down * down) / 3.0 * (1.0 + 1.3 * down * smoothstep(0.55, 0.85, w.r)); }
  const mat3 JM = mat3(0.707, -0.707, 0.0, 0.577, 0.577, 0.577, 0.408, 0.408, -0.816); // they swim along the diagonal: no face ever looks straight down on a bell and sees a disc as round as a pip
  for (int j = 0; j < 1 + 2 * INSIDE_LEVEL; j++) { float fj = float(j); vec3 C = j == 0 ? vec3(-0.17, 0.14, 0.17) : j == 1 ? vec3(0.26, -0.10, -0.24) : j == 2 ? vec3(-0.27, -0.16, -0.25) : j == 3 ? vec3(0.24, 0.22, 0.10) : j == 4 ? vec3(0.10, -0.12, 0.30) : j == 5 ? vec3(-0.05, 0.26, -0.22) : vec3(0.30, -0.24, 0.24); float R = j == 0 ? (INSIDE_LEVEL == 3 ? 0.215 : 0.165) : j == 1 ? 0.115 : j == 2 ? 0.09 : j == 3 ? 0.13 : 0.08; if (uLite > 0.5 && j > 2) break; float beat = sin(uTime * (1.3 + 0.25 * fj) + fj * 2.1); C.y += 0.018 * beat;
    vec3 hue = j == 0 ? (INSIDE_LEVEL == 3 ? vec3(1.0, 0.42, 0.62) : vec3(0.22, 0.88, 1.0)) : j == 3 ? vec3(1.0, 0.70, 0.30) : j > 3 ? vec3(0.40, 0.80, 1.0) : j == 1 ? vec3(0.72, 0.42, 1.0) : vec3(0.25, 1.0, 0.72); vec3 sq = vec3(1.0 - 0.07 * beat, 1.25 + 0.15 * beat, 1.0 - 0.07 * beat); vec3 o = ((p - C) * JM) / R * sq, e = (d * JM) / R * sq; float A = dot(e, e), B = dot(o, e), D = B * B - A * (dot(o, o) - 1.0);
    if (D > 0.0) { float sD = sqrt(D); for (int h = 0; h < 2; h++) { float th = (h == 0 ? -B - sD : -B + sD) / A; if (th < 0.0) continue; vec3 q = o + e * th; float an = atan(q.z, q.x); float hem = -0.12 + 0.05 * sin(an * 8.0); if (q.y < hem) continue; float face = abs(dot(normalize(q), normalize(e))); float rib = pow(0.5 + 0.5 * cos(an * 12.0), 6.0) * smoothstep(1.0, 0.55, q.y);
      a += (INSIDE_LEVEL == 1 ? 1.6 : 1.0) * hue * (0.05 + 0.75 * pow(1.0 - face, 2.2) + 0.20 * rib + 0.55 * smoothstep(0.09, 0.0, q.y - hem)) * (h == 0 ? 1.0 : 0.55); } }
    vec3 cp = o - e * (B / A); a += hue * 0.55 * exp(-dot(cp - vec3(0.0, 0.30, 0.0), cp - vec3(0.0, 0.30, 0.0)) * 14.0) + hue * 0.05 * exp(-dot(cp, cp) * 1.3); // the lit heart, and the water it lights
    // arms: threads on two sleeves below the bell, swaying more the lower they hang
    for (int h = 0; h < 2; h++) { if (uLite > 0.5 && h > 0) break; float rr = h == 0 ? 0.70 : 0.30; vec2 sway = vec2(0.0); vec2 oo = o.xz, ee = e.xz; float a2 = dot(ee, ee), b2 = dot(oo, ee), d2 = b2 * b2 - a2 * (dot(oo, oo) - rr * rr); if (d2 < 0.0 || a2 < 1e-4) continue; float s2 = sqrt(d2);
      for (int g = 0; g < 2; g++) { float th = (g == 0 ? -b2 - s2 : -b2 + s2) / a2; if (th < 0.0 || th > t) continue; vec3 q = o + e * th; float lo = -0.12 - q.y; if (lo < 0.0 || lo > (h == 0 ? 2.6 : 1.7)) continue; float an = atan(q.z, q.x) + 0.35 * sin(lo * 2.4 - uTime * 1.2 + fj) * lo * 0.5; float th2 = pow(0.5 + 0.5 * cos(an * (h == 0 ? 11.0 : 5.0)), h == 0 ? 26.0 : 7.0); a += hue * th2 * (h == 0 ? 0.55 : 0.38) * exp(-lo * 1.15); } } }
  for (int k = 0; k < 3; k++) { float fk = float(k); vec3 q = p + d * t * (0.08 + 0.34 * fk); q.y -= uTime * 0.012; float cs = 9.0 + 6.0 * fk; vec3 s = q * cs, i = floor(s); float hs = h31(i + 7.0 + fk); if (hs > 0.80) { vec3 r = i + 0.5 + 0.5 * (vec3(h31(i + 1.0), h31(i + 2.0), h31(i + 3.0)) - 0.5) - s; r -= d * dot(r, d); float l = length(r) / cs, mag = pow(h31(i + 4.0), 4.0); a += (INSIDE_LEVEL == 1 ? 1.0 : 1.8) * mix(vec3(0.25, 0.95, 0.90), vec3(0.45, 0.60, 1.0), h31(i + 9.0)) * (0.55 + 0.45 * sin(uTime * 1.5 + hs * 70.0)) * (smoothstep(0.004 + 0.007 * mag, 0.001, l) * (0.35 + mag) + 0.3 * mag * exp(-l * 60.0) * smoothstep(0.42 / cs, 0.1 / cs, l)); } }
  return a;
#else
  float amp = 1.0;
  for (int k = 0; k < (INSIDE_KIND == 1 ? 2 : 3); k++) { if (uLite > 0.5 && k > (INSIDE_KIND == 0 ? 1 : 0)) break;
    float t = exitBox(p, d, n); len += t; p += d * t;
  #if INSIDE_KIND == 0
    // cut stone: each far wall is a step-cut pavilion, rings of flat facets leaning toward its middle
    vec3 w = p * (1.0 - abs(n)); vec3 aw = abs(w); float mx = max(aw.x, max(aw.y, aw.z)); vec3 lean = sign(w) * step(vec3(mx - 1e-5), aw);
    #if INSIDE_CUT == 1
    // brilliant: eight wedges turn round the middle of each wall and split again further out, no two leaning alike
    vec2 b = abs(n.x) > 0.5 ? w.yz : abs(n.y) > 0.5 ? w.zx : w.xy; float br = length(b), wedge = floor((atan(b.y, b.x) / 6.2832 + 0.5) * (br < 0.24 ? CUT_W : 2.0 * CUT_W) + (br < 0.24 ? 0.0 : 0.5)); float az = (wedge + (br < 0.24 ? 0.5 : 0.0)) / (br < 0.24 ? CUT_W : 2.0 * CUT_W) * 6.2832 - 3.1416;
    vec2 tilt = vec2(cos(az), sin(az)) * (br < 0.09 ? 0.05 : br < 0.24 ? 0.52 : 0.30 + 0.30 * mod(wedge, 2.0)); vec3 fn = normalize(n + (abs(n.x) > 0.5 ? vec3(0.0, tilt) : abs(n.y) > 0.5 ? vec3(tilt.y, 0.0, tilt.x) : vec3(tilt, 0.0)));
    #elif INSIDE_CUT == 2
    // emerald cut: a long table with narrow steps falling away on its long sides, corners cut off
    vec2 b = abs(n.x) > 0.5 ? w.zy : abs(n.y) > 0.5 ? w.xz : w.xy; vec2 ab = abs(b) - vec2(0.0, 0.14); float cut = max(max(ab.x, ab.y), (ab.x + ab.y) * 0.74); float st = floor(max(0.0, cut) * (INSIDE_LEVEL == 3 ? 17.0 : 11.0)); vec2 dir = ab.x + ab.y > 1.5 * max(ab.x, ab.y) ? sign(b) * 0.7 : ab.x > ab.y ? vec2(sign(b.x), 0.0) : vec2(0.0, sign(b.y));
    vec2 tilt = dir * (st < 1.0 ? 0.0 : 0.20 + 0.13 * st); vec3 fn = normalize(n + (abs(n.x) > 0.5 ? vec3(0.0, tilt.y, tilt.x) : abs(n.y) > 0.5 ? vec3(tilt.x, 0.0, tilt.y) : vec3(tilt, 0.0)));
    #else
    float ring = floor(mx * 8.0); vec3 fn = normalize(n + lean * (0.26 + 0.44 * mod(ring, 2.0) + 0.06 * ring));
    #endif
  #elif INSIDE_KIND == 4
    vec3 fn = normalize(n + (vn4(p * 2.0).gba - 0.5) * 0.10);
  #else
    vec3 fn = normalize(n + (vn4(p * 3.0).gba - 0.5) * 0.35);
  #endif
    vec3 tr = exp(-inAbsorb * len); vec3 o = refract(d, fn, inIor); 
  #if INSIDE_KIND == 4
    float leak = 0.06 + 0.60 * smoothstep(0.0, 0.55, 1.0 - inIor * inIor * (1.0 - pow(dot(d, fn), 2.0))); // glass lets go of the light gradually, without the hard window a gem shows
    sum += amp * tr * mix(0.10 * seen(reflect(d, fn)), leak * seen(dot(o, o) > 0.01 ? o : d), smoothstep(0.06, 0.30, leak));
  #else
    float leak = dot(o, o) > 0.01 ? 0.75 : 0.06;
    vec3 view = seen(leak > 0.1 ? o : reflect(d, fn)); if (INSIDE_CUT == 2) view = min(view, vec3(1.1)); sum += amp * leak * tr * view;
    #if INSIDE_KIND == 0 && INSIDE_LEVEL > 1
    // dispersion: some facets throw their light back in another colour, more of them the higher the level
    float fh = h31(floor(fn * 9.0) + floor(p * 1.7 + 0.5) * 0.37); fire += amp * (0.20 + dot(view, vec3(0.333))) * mix(inFireA, inFireB, step(0.5, fract(fh * 13.0))) * step(INSIDE_LEVEL == 2 ? 0.74 : INSIDE_CUT == 0 ? 0.70 : INSIDE_CUT == 2 ? 0.74 : 0.72, fh);
    #endif
  #endif
    amp *= 1.0 - leak * 0.8; d = reflect(d, fn); p -= n * 0.002;
  }
  sum += amp * exp(-inAbsorb * len) * (INSIDE_KIND == 0 ? 0.10 : 0.35);
  #if INSIDE_KIND == 0 && INSIDE_LEVEL > 1
  { // the lit heart of the stone: a soft glow deep in the middle that moves against the facets
    vec3 e = refract(I, N, 1.0 / inIor); vec3 c = vObj - e * dot(vObj, e); fire += mix(inFireA, inFireB, 0.5 + 0.5 * sin(vObj.x * 5.0 + vObj.y * 4.0)) * exp(-dot(c, c) * 16.0) * (INSIDE_LEVEL == 2 ? 0.10 : INSIDE_CUT == 0 ? 0.0 : 0.18); }
  #if INSIDE_CUT == 0 && INSIDE_LEVEL == 3
  { // star stone: silk in the crystal gathers the lamp into six rays that glide under the surface as the die turns; the middle stays dark, or it would count as a pip
    vec3 a3 = abs(vObj); vec2 b = a3.x > a3.y && a3.x > a3.z ? vObj.zy : a3.y > a3.z ? vObj.xz : vObj.xy; vec2 lean = a3.x > a3.y && a3.x > a3.z ? I.zy : a3.y > a3.z ? I.xz : I.xy; b += lean * 0.12; float br = length(b), ba = atan(b.y, b.x) + 0.26; float off = abs(fract(ba / 1.0472 + 0.5) - 0.5) * 1.0472 * br;
    float ray = smoothstep(0.020 - 0.022 * br, 0.0, off) * smoothstep(0.54, 0.10, br) * smoothstep(0.02, 0.17, br); fire += vec3(0.42, 0.66, 1.0) * ray * 1.15 + inFireA * 0.10 * exp(-off * 26.0) * smoothstep(0.5, 0.1, br); }
  #endif
  return sum * inTint + fire * (INSIDE_LEVEL == 2 ? 0.42 : 0.85);
  #endif
  #if INSIDE_KIND == 4
  // molten colour left standing in the glass, and the light it gathers low on the far side. The panes seen through the walls stay faint behind it
  { vec3 e = refract(I, N, 1.0 / inIor); float T = exitBox(vObj * 0.985, e, n), dens = 0.0, w0 = 0.0; float st = uLite > 0.5 ? 2.0 : 4.0; for (int k = 0; k < 4; k++) { if (float(k) >= st) break; vec3 q = vObj + e * T * (float(k) + 0.5) / st; vec4 w = vn4(q * 2.2 + 2.0); float v = vn(vec3(q.x * 3.0, q.y * 7.0, q.z * 3.0) + w.gba * 3.4); dens += v; w0 += exp(-dot(q - vec3(0.10, -0.24, 0.10), q - vec3(0.10, -0.24, 0.10)) * 9.0); }
    w0 *= 4.0 / st; dens = smoothstep(0.30, 0.70, dens / st); vec3 a3 = abs(vObj); float rim = smoothstep(0.30, 0.49, a3.x + a3.y + a3.z - max(a3.x, max(a3.y, a3.z)) - min(a3.x, min(a3.y, a3.z))); // thick glass is darkest where it curves away
    vec3 body = exp(-inAbsorb * (0.50 + 0.18 * dens + 0.85 * rim)) * (0.24 + 0.50 * w0); sum = mix(sum * 1.15, body, 0.50); }
  #if INSIDE_CUT == 1 && INSIDE_LEVEL > 1
  // ribbons of coloured glass folded through the clear one, as a glassblower pulls them; at Lv.3 a thread of gold runs with them
  { vec3 e = refract(I, N, 1.0 / inIor); float T = exitBox(vObj * 0.985, e, n), see = 1.0; vec3 a = vec3(0.0); for (int k = 0; k < 7; k++) { if (see < 0.08 || (uLite > 0.5 && k > 3)) break; vec3 q = vObj + e * T * (float(k) + 0.3) / 7.0; vec4 w = vn4(q * 1.9 + 7.0); float f = vn(vec3(q.x * 1.6 + q.y * 1.4, q.y * 1.2 - q.z * 1.5, q.z * 1.4) + w.gba * 1.9 + 3.0);
      float g = abs(f - 0.50), r1 = smoothstep(INSIDE_LEVEL == 2 ? 0.055 : 0.085, 0.01, g); vec3 hue = mix(inFireA, inFireB, smoothstep(0.35, 0.65, w.r)); a += see * r1 * hue * (0.95 - 0.09 * float(k)); see *= 1.0 - 0.62 * r1;
      if (INSIDE_LEVEL == 3 && k < 2) { float lane = (dot(q, vec3(1.0, 1.35, -0.8)) + 0.75 * (w.r - 0.5) + 0.30 * float(k)) * 1.75; float wide = 0.055 * smoothstep(0.30, 0.62, w.g) + 0.012; float leaf = smoothstep(wide, wide * 0.5, abs(fract(lane) - 0.5)) * smoothstep(0.02, 0.035, wide); // sheets swept one way, so the thread flows across the face and never closes into a ring
        a += see * leaf * vec3(1.0, 0.60, 0.16) * (0.50 + 1.2 * smoothstep(0.32, 0.72, w.b)); see *= 1.0 - 0.92 * leaf; } }
    sum = sum * see + a / inTint; }
  #endif
  // cast glass is never empty: small round bubbles hang at a few depths, each with a dark rim and a bright spot
  { vec3 e = refract(I, N, 1.0 / inIor); for (int k = 0; k < 3; k++) { if (uLite > 0.5 && k > 0) break; vec3 s = (vObj + e * (0.12 + 0.2 * float(k))) * (5.0 + float(k)); vec3 i = floor(s); float h = h31(i + 3.0); if (h > 0.72) { vec3 r = i + 0.5 + 0.25 * (vec3(h31(i + 1.0), h31(i + 2.0), h31(i + 5.0)) - 0.5) - s; r -= e * dot(r, e); float q = length(r) / (0.07 + 0.12 * fract(h * 37.0)); float in1 = smoothstep(1.0, 0.86, q), low = dot(r, vec3(0.35, 0.65, 0.35)) / (0.07 + 0.12 * fract(h * 37.0)); sum *= 1.0 + in1 * (0.55 * low - 0.30 * q * q); sum += in1 * vec3(0.55) * smoothstep(0.42, 0.10, length(r / (0.07 + 0.12 * fract(h * 37.0)) + vec3(0.30, -0.38, -0.30))); } } }
  #endif
  #if INSIDE_KIND == 1
  // ice: a milky core with trapped air and a few fracture sheets
  vec3 q = vObj * 0.98; vec3 e = refract(I, N, 1.0 / inIor); float m = 0.0;
  for (int k = 0; k < 3; k++) { vec3 s = q + e * (0.10 + 0.26 * float(k)); float core = exp(-dot(s, s) * 5.0); m += core * (0.03 + 0.26 * smoothstep(0.62, 0.8, vn(s * 9.0))); m += 0.14 * smoothstep(0.016, 0.0, abs(vn(s * 3.1 + 4.0) - 0.5)) * (1.0 - 0.2 * float(k)); }
  return mix(sum * inTint * 0.85 + vec3(0.03, 0.17, 0.27), vec3(0.74, 0.91, 1.0), clamp(m, 0.0, 0.85));
  #endif
  return sum * inTint;
#endif
}`;

const PIPS: Record<string, string> = { sakura: "#3d0a1e" };
export type NextDie = {
  material: THREE.MeshPhysicalMaterial;
  /** the same die turned down (dice that did not make the hand); made on first use, shares every picture */
  dimmed: () => THREE.MeshPhysicalMaterial;
  textures: THREE.Texture[];
  tick: (t: number) => void;
  /** fewer steps inside clear dice, same colours and pips: for a device that cannot keep up. Switches without a recompile */
  lite: (on: boolean) => void;
  /** strength of the die's own light (1 = at rest) */
  power: (k: number) => void;
  dispose: () => void;
};
/** One material for the whole die (one draw call; the painted dice need six materials). */
export async function loadDieMaterial(name: string, env: THREE.Texture, level = 1): Promise<NextDie> {
  const s = SPECS[name], trim = level > 1 && !GROWS.has(name) && !(level > 2 && TRIM[name]?.fit === -2) ? TRIM[name] : undefined, aura = s.aura ?? SOFT[name] ?? 0; const grows = level > 1 && GROWS.has(name), second = grows ? SECOND[name] ?? 0 : 0; const url = (k: string) => (level > 1 && FILES[`./sheets/${name}-${level}.${k}.webp`]) || FILES[`./sheets/${name}.${k}.webp`]; const masks = s.masks || !!url("m"); // a plain material can gain metal or carving at a level
  const [map, surf, mask] = await Promise.all([loadMap(url("c"), true, 1), loadMap(url("s"), false, 1), masks ? loadMap(url("m"), false, 1) : null]);
  // the sheets are stored top row first
  if (s.bed) surf.anisotropy = 1; // walked many times per pixel
  for (const t of [map, surf, mask]) if (t) { t.repeat.set(1, -1); t.offset.set(0, 1); }
  const time = { value: 0 }, lite = { value: 0 }, power = { value: 1 };
  const inside = s.inside, lattice = inside && inside.kind > 0 ? latticeTexture() : null;
  const make = (dim: number) => {
  const m = new THREE.MeshPhysicalMaterial({ map, normalMap: s.bed ? null : surf, roughnessMap: s.bed ? null : surf, roughness: s.bed ? 0.6 : 1, metalness: masks ? 1 : 0, metalnessMap: mask, envMap: env, envMapIntensity: s.env, clearcoat: s.clearcoat ?? 0, clearcoatRoughness: s.coatRough ?? 0.1, vertexColors: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: time, uLite: lite, uPower: power, uDim: { value: dim }, uLattice: { value: lattice }, gLow: { value: new THREE.Color(s.glow?.low ?? 0) }, gHigh: { value: new THREE.Color(s.glow?.high ?? 0) }, gSecond: { value: new THREE.Color(second) }, gK: { value: (s.glow?.k ?? 0) * (level > 2 ? 1.35 : level > 1 ? 1.15 : 1) }, uAura: { value: new THREE.Color(aura).multiplyScalar(s.aura ? 1 : 0.42) }, uTrim: { value: new THREE.Color(trim?.metal ?? 0).multiplyScalar(1.15 / Math.min(1.15, s.env)) }, inTint: { value: new THREE.Vector3(...(inside?.tint ?? [1, 1, 1])) }, inAbsorb: { value: new THREE.Vector3(...(inside?.absorb ?? [0, 0, 0])) }, inIor: { value: inside?.ior ?? 1.5 }, inFireA: { value: new THREE.Color(inside?.fire?.[0] ?? 0) }, inFireB: { value: new THREE.Color(inside?.fire?.[1] ?? 0) } });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aPip; varying vec3 vObj, vObjN, vObjEye, vWx, vWy, vWz; varying float vPip;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj = position; vObjN = normal; vObjEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; vWx = modelMatrix[0].xyz; vWy = modelMatrix[1].xyz; vWz = modelMatrix[2].xyz; vPip = aPip;");
    let f = sh.fragmentShader;
    // surface sheet: r, g = normal, b = roughness; mask sheet: r = metal, g = glow or frost cover
    f = f.replace("#include <roughnessmap_fragment>", s.bed ? "float roughnessFactor = roughness;" : "float roughnessFactor = roughness * texture2D(roughnessMap, vRoughnessMapUv).b;").replace("#include <metalnessmap_fragment>", masks ? "vec3 masks = texture2D(metalnessMap, vMetalnessMapUv).rgb; float metalnessFactor = masks.r;" : "float metalnessFactor = 0.0;")
      .replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replace("vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;", "vec3 mapN; mapN.xy = texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0; mapN.z = sqrt(max(0.0, 1.0 - dot(mapN.xy, mapN.xy)));"));
    if (s.bed) {
      sh.uniforms.uBed = { value: surf }; const pip = new THREE.Color(PIPS[name] ?? "#fffdf2");
      f = f.replace("#include <common>", `#include <common>\nuniform sampler2D uBed;
vec2 cellUv(vec2 c, vec2 q){ q = 1.0 - abs(1.0 - mod(q, 2.0)); return (c + clamp(q, 0.004, 0.996)) / vec2(3.0, 2.0); }`)
        .replace("#include <map_fragment>", `{ // walk the bent view ray down through the resin until it meets the scene
        vec3 I = normalize(vObj - vObjEye), a = abs(vObj); vec3 N0 = a.x > a.y && a.x > a.z ? vec3(sign(vObj.x), 0.0, 0.0) : a.y > a.z ? vec3(0.0, sign(vObj.y), 0.0) : vec3(0.0, 0.0, sign(vObj.z));
        vec3 r = refract(I, N0, 0.667); vec3 L = (r / max(0.6, -dot(r, N0))) * ${(s.bed * 0.62).toFixed(3)}; L -= N0 * dot(L, N0); { vec3 sd = a * (1.0 - abs(N0)); L *= 1.0 - smoothstep(0.40, 0.475, max(sd.x, max(sd.y, sd.z))); } // the scene comes up to the surface at the rounded edge
        // how the picture runs over this face comes from the surface itself, so the six faces need no table of directions
        vec2 g = vMapUv * vec2(3.0, 2.0); vec3 X = dFdx(vObj), Y = dFdy(vObj); X -= N0 * dot(X, N0); Y -= N0 * dot(Y, N0); float xx = dot(X, X), yy = dot(Y, Y), xy = dot(X, Y), lx = dot(L, X), ly = dot(L, Y), det = max(1e-12, xx * yy - xy * xy);
        vec2 dq = dFdx(g) * (lx * yy - ly * xy) / det + dFdy(g) * (ly * xx - lx * xy) / det; vec2 c = floor(g), q = g - c, gx = dFdx(vMapUv), gy = dFdy(vMapUv); vec2 ts = vec2(textureSize(uBed, 0)); float lod = max(0.0, 0.5 * log2(max(dot(gx * ts, gx * ts), dot(gy * ts, gy * ts)))); float z = 0.0, h = 1.0, pz = 0.0;
        for (int i = 0; i < 7; i++) { if (uLite > 0.5) { z = 0.0; break; } h = 1.0 - textureLod(uBed, cellUv(c, q + dq * z), lod).r; if (h <= z) break; pz = z; z += 0.1667; }
        for (int i = 0; i < 3; i++) { if (uLite > 0.5) break; float mz = 0.5 * (pz + z); if (1.0 - textureLod(uBed, cellUv(c, q + dq * mz), lod).r <= mz) z = mz; else pz = mz; }
        vec2 e = cellUv(c, q + dq * z); vec4 sc = textureGrad(map, e, gx, gy); sc.rgb *= 1.0 - 0.72 * smoothstep(0.06, 0.34, z - (1.0 - textureLod(uBed, e, lod).r)) * (1.0 - step(0.5, uLite)); // under a petal: the picture has no side view, so it goes to shade
       
        diffuseColor.rgb *= mix(sc.rgb, vec3(${pip.r.toFixed(3)}, ${pip.g.toFixed(3)}, ${pip.b.toFixed(3)}), smoothstep(0.4, 0.6, vPip)); }`);
    }
    if (trim) f = f.replace("#include <clearcoat_normal_fragment_begin>", `vec4 trimV = trimOf(vObj) * vec4(1.0 - smoothstep(0.02, 0.4, vPip)); // set into the material: a dark seam, then lit metal
        { vec3 ta = abs(vObj); float tm = max(ta.x, max(ta.y, ta.z)), tn = min(ta.x, min(ta.y, ta.z)); vec3 mdA = step(tn + 1e-5, ta) * step(ta, vec3(tm - 1e-5)), mnA = step(ta, vec3(tn)); vec3 to = (mdA * trimV.z + mnA * trimV.w) * sign(vObj); vec3 tN = normalize(vObjN + to); vec3 tw = normalize(mat3(viewMatrix) * (vWx * tN.x + vWy * tN.y + vWz * tN.z));
        normal = normalize(mix(normal, tw, trimV.x)); diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.55 * trimV.y), uTrim, trimV.x); metalnessFactor = mix(metalnessFactor, 1.0, trimV.x); roughnessFactor = mix(roughnessFactor, ${(trim.rough ?? 0.22).toFixed(2)}, trimV.x); }\n#include <clearcoat_normal_fragment_begin>`);
    if (s.glow) f = f.replace("#include <common>", "#include <common>\nuniform vec3 gLow, gHigh, gSecond; uniform float gK;")
      .replace("#include <emissivemap_fragment>", "float gl = masks.g; gl *= 0.86 + 0.14 * sin(uTime * 1.7 + vObj.x * 5.0 + vObj.y * 4.0); vec3 gc = mix(gLow, gHigh, smoothstep(0.25, 0.95, gl));" + (second ? " gc = mix(gc, mix(gSecond, vec3(1.0), 0.35 * smoothstep(0.45, 0.95, gl)), masks.b * (1.0 - smoothstep(0.4, 0.6, vPip)));" : "") + " totalEmissiveRadiance += uPower * gK * gl * gc" + (trim ? " * (1.0 - trimV.x);" : ";"));
    if (inside) f = f.replace("#include <envmap_physical_pars_fragment>", `#include <envmap_physical_pars_fragment>\n#define INSIDE_KIND ${inside.kind}\n#define INSIDE_CUT ${inside.cut ?? 0}\n#define INSIDE_LEVEL ${level}\n${INSIDE_HEAD}`)
      .replace("#include <opaque_fragment>", `float cover = max(smoothstep(0.4, 0.6, vPip), ${masks ? "masks.g" : "0.0"});${trim ? " cover = max(cover, trimV.x);" : ""} float fr = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 5.0);
        if (cover < 0.98) outgoingLight = mix(insideOf()${inside.kind === 2 || inside.kind === 3 || inside.kind === 5 ? " * diffuseColor.g" : ""} * (1.0 - 0.6 * fr) * vColor.r + totalSpecular${s.clearcoat ? " + clearcoatSpecularDirect * material.clearcoat + clearcoatSpecularIndirect * material.clearcoat" : ""}, outgoingLight, cover);\n#include <opaque_fragment>`);
    if (s.film) f = f.replace("#include <opaque_fragment>", `float nv = saturate(dot(normal, normalize(vViewPosition))); vec3 film = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + 1.7 * (1.0 - nv) + 1.5 * dot(normal.xy, vec2(0.6, 0.8)) + 0.55 * dot(vObj, vec3(0.8, 0.6, -0.7)) + 0.27)); float keep = 1.0 - smoothstep(0.4, 0.6, vPip);${trim ? " keep *= 1.0 - trimV.x;" : ""} outgoingLight = mix(outgoingLight, outgoingLight * (0.72 + 0.62 * film) + 0.10 * film, ${s.film.toFixed(2)} * keep);\n#include <opaque_fragment>`);
    // enhanced levels: 2 = a gleam crosses the material now and then, 3 = it is stronger, carries the die's own light and kindles a hairline on the edges.
    // It brightens what is there instead of painting over it, so the material stays the same material; pips keep their contrast
    if (aura && level > 1 && !grows) f = f.replace("#include <opaque_fragment>", `{ vec3 ao3 = abs(vObj); float mx = max(ao3.x, max(ao3.y, ao3.z)), mn = min(ao3.x, min(ao3.y, ao3.z)), md = ao3.x + ao3.y + ao3.z - mx - mn;
        float sweep = dot(vObj, vec3(0.62, 0.50, 0.60)) - mod(uTime * 0.55, 3.4) + 1.1; float gleam = exp(-sweep * sweep * ${level > 2 ? "42.0" : "90.0"}) * (1.0 - 0.8 * smoothstep(0.4, 0.6, vPip));
        outgoingLight *= 1.0 + gleam * ${level > 2 ? "0.7" : "0.5"}; outgoingLight += uAura * gleam * ${level > 2 ? "0.12" : "0.06"}; }\n#include <opaque_fragment>`);
    if (s.pillow) f = f.replace("#include <clearcoat_normal_fragment_begin>", `{ // a barely domed face: a dead flat one mirrors a single spot of the room and looks painted
        vec3 ap = abs(vObj); vec3 tv = vObj * (1.0 - step(max(ap.x, max(ap.y, ap.z)) - 1e-4, ap)); normal = normalize(normal + mat3(viewMatrix) * (vWx * tv.x + vWy * tv.y + vWz * tv.z) * ${s.pillow.toFixed(2)}); }\n#include <clearcoat_normal_fragment_begin>`);
    f = f.replace("#include <common>", "#include <common>\nuniform float uTime, uLite, uPower, uDim; uniform vec3 uAura; varying vec3 vObj, vObjN, vObjEye, vWx, vWy, vWz; varying float vPip;" + (trim ? `\n#define TRIM_RAIL ${trim.rail ? 1 : 0}\n#define TRIM_W ${trim.bold ? "0.0185" : "0.0125"}\n#define TRIM_FIT ${level > 2 ? trim.fit : -1}\n${TRIM_GLSL}` : ""));
    sh.fragmentShader = f.replace("#include <opaque_fragment>", "outgoingLight *= uDim;\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => `die-${masks ? 1 : 0}-${s.glow ? (second ? 2 : 1) : 0}-${inside ? `${inside.kind}${inside.cut ?? 0}` : "x"}-${s.film ?? 0}-${s.pillow ?? 0}-${s.bed ? name : 0}-${aura ? level : 1}${grows ? "g" : ""}-${trim ? `${trim.fit}${trim.rail ? 1 : 0}${trim.rough ?? 0}` : 0}-${s.clearcoat ? 1 : 0}`;
  return m;
  };
  const material = make(1); let dim: THREE.MeshPhysicalMaterial | null = null;
  return {
    material, dimmed: () => (dim ??= make(0.4)), textures: [map, surf, mask].filter((x): x is THREE.Texture => !!x),
    tick: (t) => { time.value = t; }, lite: (on) => { lite.value = on ? 1 : 0; }, power: (k) => { power.value = k; },
    dispose: () => { material.dispose(); dim?.dispose(); map.dispose(); surf.dispose(); mask?.dispose(); lattice?.dispose(); },
  };
}
