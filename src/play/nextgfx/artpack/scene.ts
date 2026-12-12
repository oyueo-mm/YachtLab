import { FULLSCREEN_VS, GLSL_COMMON, Prog, drawFullscreen, type GL } from "../gl";
import { STEP, STILL_T, type Level, type NextScene, type Rt } from "../core";
import { GLSL_COVER } from "../kit";
import { packTextureMB, type ArtPackData, type PackImage } from "./data";
import { resolveLighting, resolveRipple, type EmitterDef, type OverlayDef, type Rect, type SpriteDef } from "./manifest";

/**
 * ART-RESET-1: the scene that shows an art pack. The pictures are finished work made outside this code; this scene only places them, lights them
 * from the pack's maps, and lets them move and answer the dice by the pack's own manifest. Nothing here paints a theme.
 *
 *  Lv.1  the pack exactly as drawn: the same base, sprites and particles every level has, frozen (one frame, redrawn only on change).
 *  Lv.2  + the environment moves: sprites sway, sprite sheets play, light drifts and flickers, emissive pulses, particles flow, overlays scroll.
 *  Lv.3  + the dice act on it: ripples through the base where the interact map allows, sprites pushed and tilted, emissive flares, burst particles.
 *
 * Several packs / levels can be shown at once as vertical strips of the same composition (the lab compares packs or levels that way).
 */
export type PackView = { data: ArtPackData; level: Level };
export type ArtPackStats = { drawCalls: number; textureMB: number; sprites: number; emitters: number; overlays: number };

const MAXI = 8;
const MAXD = 6;

const BASE_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${GLSL_COVER}
in vec2 vUv; out vec4 o;
uniform sampler2D uBase, uMaps, uNormal, uMat;
uniform float uA, uArt, uT, uMove, uReact, uHasNormal, uHasMat, uMatScale, uMatStr;
uniform vec2 uTexel;
uniform vec4 uImp[${MAXI}]; uniform vec4 uDice[${MAXD}];
uniform vec4 uRip; uniform float uGlowGain;
uniform float uLS, uAmb, uKeyAz, uKeyH, uKeyI, uSpec, uEmis, uDrift;
uniform vec3 uKeyCol;
uniform vec4 uPL[6]; uniform vec4 uPLc[6];
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  float inter = texture(uMaps, coverUV(vUv, uA, uArt)).a;
  vec2 disp = vec2(0.);
  float glowB = 0.;
  for (int i = 0; i < ${MAXI}; i++) {
    vec4 im = uImp[i];
    vec2 dv = p - im.xy; float d = length(dv) + 1e-4; float r = im.z * uRip.y;
    float e = exp(-pow((d - r) / (.05 + .035 * im.z), 2.));
    disp += dv / d * sin((d - r) * 6.2832 / uRip.z) * e * exp(-im.z * uRip.w) * im.w;
    glowB += exp(-im.z * 2.2) * exp(-dot(dv, dv) / .03) * im.w;
  }
  for (int i = 0; i < ${MAXD}; i++) {
    vec4 dd = uDice[i];
    if (dd.w < .5) continue;
    vec2 dv = p - dd.xy; float d = length(dv) + 1e-4;
    disp += dv / d * sin(d * 6.2832 / uRip.z - uT * 7.) * exp(-d * 10.) * clamp(dd.z, 0., 3.) * .22;
  }
  disp *= uRip.x * uReact * inter;
  glowB *= uGlowGain * uReact;
  vec2 a = coverUV(vUv + disp / vec2(uA, 1.), uA, uArt);
  vec3 alb = texture(uBase, a).rgb;
  if (uHasMat > .5) { vec3 mt = texture(uMat, a * vec2(uArt, 1.) * uMatScale).rgb; alb *= mix(vec3(1.), mt * 2., uMatStr); }
  vec4 m = texture(uMaps, a);
  vec3 n = vec3(0., 0., 1.);
  if (uHasNormal > .5) n = normalize(texture(uNormal, a).xyz * 2. - 1.);
  else {
    float dl = texture(uMaps, a - vec2(uTexel.x, 0.)).r, dr = texture(uMaps, a + vec2(uTexel.x, 0.)).r;
    float dd = texture(uMaps, a - vec2(0., uTexel.y)).r, du = texture(uMaps, a + vec2(0., uTexel.y)).r;
    n = normalize(vec3((dl - dr) * 6., (dd - du) * 6., 1.));
  }
  float az = uKeyAz + sin(uT * .21) * uDrift * uMove;
  vec3 L = normalize(vec3(cos(az), sin(az), uKeyH));
  float diff = max(dot(n, L), 0.) / L.z;
  vec3 H = normalize(L + vec3(0., 0., 1.));
  float spec = pow(max(dot(n, H), 0.), mix(90., 6., m.g)) * (1. - m.g) * uSpec;
  vec3 gain = (vec3(uAmb) + uKeyCol * uKeyI * diff) / (uAmb + uKeyI);
  vec3 col = alb * mix(vec3(1.), gain, uLS) + uKeyCol * spec * uLS;
  for (int i = 0; i < 6; i++) {
    vec4 pl = uPL[i];
    if (pl.w <= 0.) continue;
    float fl = 1. + uPLc[i].w * sin(uT * 7. + float(i) * 2.3) * uMove * (.6 + .4 * sin(uT * 13. + float(i) * 5.));
    vec2 dv = pl.xy - p; float att = smoothstep(pl.z, 0., length(dv)); att *= att;
    float df = .6 + .4 * max(dot(n, normalize(vec3(dv, .12))), 0.);
    col += alb * uPLc[i].rgb * pl.w * att * df * fl;
  }
  col += alb * m.b * uEmis * (1. + .25 * sin(uT * 1.7) * uMove + glowB * 2.);
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

const SPRITE_VS = `#version 300 es
precision highp float;
uniform vec2 uCenter, uSize, uPivot, uOff; uniform float uRot, uA, uScale; uniform vec4 uRect;
out vec2 vT;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 w = (q - uPivot) * uSize * uScale; w.x *= uA;
  float c = cos(uRot), s = sin(uRot);
  w = vec2(c * w.x - s * w.y, s * w.x + c * w.y);
  vec2 pos = uCenter + vec2(w.x / uA, w.y) + uOff;
  gl_Position = vec4(pos * 2. - 1., 0., 1.);
  vT = uRect.xy + q * uRect.zw;
}`;
const SPRITE_FS = `#version 300 es
precision highp float;
in vec2 vT; out vec4 o;
uniform sampler2D uTex; uniform float uMode, uOpacity, uLod, uGain;
void main(){
  if (uMode < .5) o = texture(uTex, vT) * uOpacity;
  else if (uMode < 1.5) o = vec4(0., 0., 0., textureLod(uTex, vT, uLod).a * uOpacity);
  else o = vec4(texture(uTex, vT).rgb * uGain * uOpacity, 0.);
}`;

const EMIT_VS = `#version 300 es
precision highp float;
${GLSL_COMMON}
uniform float uA, uT, uKind, uSpeed, uSizeVar, uSway, uWind, uSpin, uOpacity;
uniform vec2 uSizeUv; uniform vec4 uArea; uniform vec4 uRect; uniform vec4 uImp[${MAXI}];
out vec2 vT; out float vAlpha;
void main(){
  float fi = float(gl_InstanceID);
  float h1 = hash11(fi * 1.13 + 1.), h2 = hash11(fi * 2.71 + 7.), h3 = hash11(fi * 3.37 + 3.), h4 = hash11(fi * 5.11 + 11.);
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 pos; float alpha = 1.; float rot = 0.;
  float k = uKind;
  if (k < 1.5) {
    float ph = fract(uT * uSpeed * (.6 + .8 * h1) + h2);
    float y = k < .5 ? mix(uArea.w, uArea.y, ph) : mix(uArea.y, uArea.w, ph);
    pos = vec2(mix(uArea.x, uArea.z, h3) + sin(ph * 12.566 + h2 * 20.) * uSway + uWind * ph / uA, y);
    alpha = smoothstep(0., .08, ph) * smoothstep(1., .85, ph);
    rot = uSpin * (ph * 6.283 * (h1 - .5) * 2. + sin(ph * 9. + h1 * 6.));
  } else if (k < 2.5) {
    pos = vec2(mix(uArea.x, uArea.z, .5 + .5 * sin(uT * uSpeed * .6 * (h1 + .3) + h2 * 20.)), mix(uArea.y, uArea.w, .5 + .5 * cos(uT * uSpeed * .5 * (h3 + .3) + h4 * 20.)));
    alpha = .5 + .5 * sin(uT * uSpeed * 3. * (h1 + .5) + h4 * 30.);
    rot = uSpin * sin(uT * uSpeed + h2 * 9.);
  } else if (k < 3.5) {
    pos = vec2(mix(uArea.x, uArea.z, h3), mix(uArea.y, uArea.w, h4));
    alpha = pow(.5 + .5 * sin(uT * uSpeed * 6. * (.5 + h1) + h2 * 40.), 2.);
  } else {
    int slot = gl_InstanceID & 7;
    vec4 im = uImp[slot];
    float ang = h1 * 6.2832, sp = (.12 + .4 * h2) * im.w;
    pos = vec2(im.x / uA, im.y) + vec2(cos(ang), sin(ang)) * sp * (1. - exp(-im.z * 3.)) / vec2(uA, 1.);
    pos.y -= .1 * im.z * im.z * h3;
    alpha = im.w > 0. ? smoothstep(0., .04, im.z) * pow(max(0., 1. - im.z / 1.8), 1.5) : 0.;
    rot = uSpin * im.z * (h4 - .5) * 8.;
  }
  vec2 sz = uSizeUv * (1. + uSizeVar * (h4 * 2. - 1.));
  vec2 w = (q - .5) * sz; w.x *= uA;
  float c = cos(rot), s = sin(rot);
  w = vec2(c * w.x - s * w.y, s * w.x + c * w.y);
  gl_Position = vec4((pos + vec2(w.x / uA, w.y)) * 2. - 1., 0., 1.);
  vT = uRect.xy + q * uRect.zw;
  vAlpha = alpha * uOpacity;
}`;
const EMIT_FS = `#version 300 es
precision highp float;
in vec2 vT; in float vAlpha; out vec4 o;
uniform sampler2D uTex; uniform vec3 uTint; uniform float uAdd;
void main(){
  vec4 t = texture(uTex, vT);
  o = vec4(t.rgb * uTint * vAlpha, t.a * vAlpha * (1. - uAdd));
}`;

const OVERLAY_FS = `#version 300 es
precision highp float;
${GLSL_COVER}
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform float uA, uArt, uOpacity, uMode, uScale; uniform vec2 uScroll;
void main(){
  vec4 t = texture(uTex, coverUV(vUv, uA, uArt) * uScale + uScroll);
  if (uMode < .5) o = t * uOpacity;                                   // normal: premultiplied over
  else if (uMode < 1.5) o = vec4(t.rgb * uOpacity, 0.);               // add
  else if (uMode < 2.5) o = vec4(mix(vec3(1.), t.rgb + (1. - t.a), uOpacity), 1.); // multiply (DST_COLOR, ZERO)
  else o = vec4(t.rgb * uOpacity, 0.);                                // screen (ONE, ONE_MINUS_SRC_COLOR)
}`;

type GTex = { tex: WebGLTexture; w: number; h: number };

function uploadImage(gl: GL, img: PackImage, o: { premul: boolean; repeat?: boolean }): GTex {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, o.premul);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img.src);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const wrap = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return { tex, w: img.w, h: img.h };
}
function uploadBytes(gl: GL, w: number, h: number, data: Uint8Array): GTex {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { tex, w, h };
}

/** uv rectangle (GL, y up) of one frame of a picture: the rect inside the image, the frame inside the rect. */
function frameRect(t: { w: number; h: number }, rect: Rect | undefined, sheet: { cols: number; rows: number; frames: number } | undefined, frame: number): [number, number, number, number] {
  const r = rect ?? [0, 0, t.w, t.h];
  const cols = sheet?.cols ?? 1, rows = sheet?.rows ?? 1;
  const fw = r[2] / cols, fh = r[3] / rows;
  const px = r[0] + (frame % cols) * fw, py = r[1] + Math.floor(frame / cols) * fh;
  return [px / t.w, 1 - (py + fh) / t.h, fw / t.w, fh / t.h];
}
const frameAspect = (t: { w: number; h: number }, rect: Rect | undefined, sheet: { cols: number; rows: number } | undefined) => {
  const r = rect ?? [0, 0, t.w, t.h];
  return (r[2] / (sheet?.cols ?? 1)) / (r[3] / (sheet?.rows ?? 1));
};

type SpriteRt = { def: SpriteDef; tex: GTex; em: GTex | null; ox: number; oy: number; vx: number; vy: number; aspect: number };
type EmitRt = { def: EmitterDef; tex: GTex; aspect: number };
type OverlayRt = { def: OverlayDef; tex: GTex };
type Imp = { x: number; y: number; born: number; s: number };

/** The GPU side of one pack: its textures, the springs of its sprites and the ring of recent impacts. */
class PackGpu {
  readonly base: GTex;
  readonly maps: GTex;
  readonly normal: GTex | null;
  readonly mat: GTex | null;
  readonly sprites: SpriteRt[] = [];
  readonly emitters: EmitRt[] = [];
  readonly overlays: OverlayRt[] = [];
  readonly artAspect: number;
  readonly imps: (Imp | null)[] = new Array(MAXI).fill(null);
  private impCount = 0;
  readonly impArr = new Float32Array(MAXI * 4);
  readonly diceArr = new Float32Array(MAXD * 4);
  readonly light;
  readonly ripple;
  private tex: WebGLTexture[] = [];

  constructor(private gl: GL, readonly data: ArtPackData) {
    const m = data.manifest;
    const track = (t: GTex) => { this.tex.push(t.tex); return t; };
    const img = (k: string) => { const i = data.images.get(k); if (!i) throw new Error(`Picture "${k}" is missing from the pack.`); return i; };
    const color = new Map<string, GTex>();
    const prem = (k: string, repeat = false) => { let t = color.get(k + (repeat ? "#r" : "")); if (!t) { t = track(uploadImage(gl, img(k), { premul: true, repeat })); color.set(k + (repeat ? "#r" : ""), t); } return t; };
    this.base = track(uploadImage(gl, img(m.base), { premul: false }));
    this.artAspect = this.base.w / this.base.h;
    const def = (m.maps?.interactDefault ?? 0) * 255;
    this.maps = data.maps ? track(uploadBytes(gl, data.maps.w, data.maps.h, data.maps.data)) : track(uploadBytes(gl, 1, 1, new Uint8Array([128, 178, 0, Math.round(def)])));
    this.normal = m.maps?.normal && data.images.has(m.maps.normal) ? track(uploadImage(gl, img(m.maps.normal), { premul: false })) : null;
    this.mat = m.material ? track(uploadImage(gl, img(m.material.image), { premul: false, repeat: true })) : null;
    for (const d of [...(m.sprites ?? [])].sort((a, b) => (a.z ?? 0) - (b.z ?? 0))) {
      const tex = prem(d.image);
      this.sprites.push({ def: d, tex, em: d.emissive ? prem(d.emissive) : null, ox: 0, oy: 0, vx: 0, vy: 0, aspect: frameAspect(tex, d.rect, d.sheet) });
    }
    for (const d of m.emitters ?? []) { const tex = prem(d.image); this.emitters.push({ def: d, tex, aspect: frameAspect(tex, d.rect, d.sheet) }); }
    for (const d of m.overlays ?? []) this.overlays.push({ def: d, tex: track(uploadImage(gl, img(d.image), { premul: true, repeat: !!d.tile })) });
    this.light = resolveLighting(m);
    this.ripple = resolveRipple(m);
  }

  addImpact(x: number, y: number, s: number, now: number) {
    this.imps[this.impCount++ % MAXI] = { x, y, born: now, s };
  }
  /** Writes the impact ring as (x, y, age, strength); empty and expired slots read as strength 0. */
  fillImpacts(now: number, react: boolean) {
    for (let i = 0; i < MAXI; i++) {
      const p = this.imps[i];
      const age = p ? now - p.born : 99;
      if (p && age > 6) this.imps[i] = null;
      const live = react && p && age <= 6;
      this.impArr[i * 4] = live ? p!.x : 0; this.impArr[i * 4 + 1] = live ? p!.y : 0; this.impArr[i * 4 + 2] = live ? age : 99; this.impArr[i * 4 + 3] = live ? p!.s : 0;
    }
  }
  fillDice(rt: Rt, react: boolean) {
    this.diceArr.fill(0);
    if (!react) return;
    let i = 0;
    for (const d of rt.input.dice.values()) {
      if (i >= MAXD) break;
      this.diceArr[i * 4] = d.x; this.diceArr[i * 4 + 1] = d.y; this.diceArr[i * 4 + 2] = d.resting ? 0 : d.speed; this.diceArr[i * 4 + 3] = 1;
      i++;
    }
  }
  clearSprings() { for (const s of this.sprites) s.ox = s.oy = s.vx = s.vy = 0; }
  dispose() { for (const t of this.tex) this.gl.deleteTexture(t); this.tex = []; }
  get textureMB() { return packTextureMB(this.data); }
}

/** Art space (x right, y DOWN, 0..1 over the base) → tray uv (y up) for a tray of aspect A. */
export function coverK(A: number, art: number) { const aa = A / art; return aa > 1 ? { kx: 1, ky: aa } : { kx: 1 / aa, ky: 1 }; }
export function artToTray(ax: number, ay: number, A: number, art: number): [number, number] {
  const { kx, ky } = coverK(A, art);
  return [(ax - 0.5) * kx + 0.5, (1 - ay - 0.5) * ky + 0.5];
}

export class ArtPackScene implements NextScene {
  readonly id = "artpack";
  private rt: Rt | null = null;
  private views: PackView[] = [];
  private gpus = new Map<string, PackGpu>();
  private progs: { base: Prog; sprite: Prog; emit: Prog; overlay: Prog } | null = null;
  private calls = 0;
  private lastStats: ArtPackStats = { drawCalls: 0, textureMB: 0, sprites: 0, emitters: 0, overlays: 0 };
  /** Set when a pack cannot be shown (a missing picture); the lab reads it. */
  error = "";

  setViews(v: PackView[]) {
    this.views = v;
    this.error = "";
    this.rt?.invalidate();
  }
  stats(): ArtPackStats { return this.lastStats; }

  init(rt: Rt) {
    this.rt = rt;
    const gl = rt.gl;
    this.progs = {
      base: new Prog(gl, FULLSCREEN_VS, BASE_FS, "artpack-base"),
      sprite: new Prog(gl, SPRITE_VS, SPRITE_FS, "artpack-sprite"),
      emit: new Prog(gl, EMIT_VS, EMIT_FS, "artpack-emit"),
      overlay: new Prog(gl, FULLSCREEN_VS, OVERLAY_FS, "artpack-overlay"),
    };
  }
  resize(rt: Rt) { for (const g of this.gpus.values()) g.clearSprings(); rt.invalidate(); }

  /** Builds the GPU side of the packs in view and drops the ones no longer shown. */
  private sync(rt: Rt) {
    const want = new Set(this.views.map((v) => v.data.key));
    for (const [k, g] of this.gpus) if (!want.has(k)) { g.dispose(); this.gpus.delete(k); }
    for (const v of this.views) {
      if (this.gpus.has(v.data.key)) continue;
      try { this.gpus.set(v.data.key, new PackGpu(rt.gl, v.data)); } catch (e) { this.error = e instanceof Error ? e.message : String(e); }
    }
  }

  private reactive(g: PackGpu) { return this.views.some((v) => v.data === g.data && v.level >= 3); }

  update(rt: Rt, _dt: number, n: number) {
    this.sync(rt);
    const impacts = rt.input.takeImpacts();
    for (const g of this.gpus.values()) {
      const react = this.reactive(g);
      if (!react) { g.clearSprings(); continue; }
      for (const im of impacts) {
        g.addImpact(im.x, im.y, im.s, rt.t);
        for (const s of g.sprites) {
          const r = s.def.react;
          if (!r) continue;
          const [u, v] = artToTray(s.def.x, s.def.y, rt.A, g.artAspect);
          const dx = u * rt.A - im.x, dy = v - im.y, d = Math.hypot(dx, dy) + 1e-4;
          const reach = r.radius * 1.5;
          if (d < reach) { const f = r.push * im.s * (1 - d / reach) * 18; s.vx += (dx / d) * f; s.vy += (dy / d) * f; }
        }
      }
      for (let i = 0; i < n; i++) for (const s of g.sprites) {
        const r = s.def.react;
        if (!r) continue;
        const [u, v] = artToTray(s.def.x, s.def.y, rt.A, g.artAspect);
        const wx = u * rt.A + s.ox, wy = v + s.oy;
        for (const d of rt.input.dice.values()) {
          const dx = wx - d.x, dy = wy - d.y, dist = Math.hypot(dx, dy) + 1e-4;
          if (dist < r.radius) { const f = r.push * (1 - dist / r.radius) ** 2 * (d.resting ? 0.5 : 1 + Math.min(2, d.speed * 0.2)) * 14; s.vx += (dx / dist) * f * STEP; s.vy += (dy / dist) * f * STEP; }
        }
        s.vx += (-60 * s.ox - 7 * s.vx) * STEP; s.vy += (-60 * s.oy - 7 * s.vy) * STEP;
        s.ox += s.vx * STEP; s.oy += s.vy * STEP;
      }
    }
  }

  draw(rt: Rt) {
    this.sync(rt);
    const gl = rt.gl;
    this.calls = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, rt.w, rt.h);
    gl.clearColor(0.02, 0.02, 0.03, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const n = this.views.length;
    gl.enable(gl.SCISSOR_TEST);
    for (let i = 0; i < n; i++) {
      const v = this.views[i];
      const g = this.gpus.get(v.data.key);
      if (!g) continue;
      const x0 = Math.floor((rt.w * i) / n), x1 = Math.floor((rt.w * (i + 1)) / n);
      // a 2 px dark seam between strips, so the comparison reads as separate halves of one composition
      gl.scissor(x0 + (i > 0 ? 1 : 0), 0, x1 - x0 - (i > 0 ? 1 : 0) - (i < n - 1 ? 1 : 0), rt.h);
      this.drawPack(rt, g, v.level);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    let mb = 0, sp = 0, em = 0, ov = 0;
    for (const g of this.gpus.values()) { mb += g.textureMB; sp += g.sprites.length; em += g.emitters.length; ov += g.overlays.length; }
    this.lastStats = { drawCalls: this.calls, textureMB: mb, sprites: sp, emitters: em, overlays: ov };
  }

  private drawPack(rt: Rt, g: PackGpu, level: Level) {
    const gl = rt.gl, P = this.progs!;
    const move = level >= 2 ? 1 : 0, react = level >= 3 ? 1 : 0;
    const t = level >= 2 ? rt.t : STILL_T;
    const L = g.light, rip = g.ripple ?? { amplitude: 0, speed: 0.5, wavelength: 0.09, decay: 1.6 };
    const now = rt.t;
    g.fillImpacts(now, !!react);
    g.fillDice(rt, !!react);
    const { kx, ky } = coverK(rt.A, g.artAspect);

    // 1. the base picture, lit by the pack's maps, rippled where the interact map allows
    gl.disable(gl.BLEND);
    const maps = g.data.maps;
    P.base.use()
      .tex("uBase", 0, g.base.tex).tex("uMaps", 1, g.maps.tex).tex("uNormal", 2, g.normal?.tex ?? g.maps.tex).tex("uMat", 3, g.mat?.tex ?? g.base.tex)
      .f("uA", rt.A).f("uArt", g.artAspect).f("uT", t).f("uMove", move).f("uReact", react)
      .f("uHasNormal", g.normal ? 1 : 0).f("uHasMat", g.mat ? 1 : 0)
      .f("uMatScale", g.data.manifest.material?.scale ?? 4).f("uMatStr", g.data.manifest.material?.strength ?? 0)
      .v2("uTexel", 1 / (maps?.w ?? 1), 1 / (maps?.h ?? 1))
      .v4a("uImp", g.impArr).v4a("uDice", g.diceArr)
      .v4("uRip", rip.amplitude, rip.speed, rip.wavelength, rip.decay).f("uGlowGain", g.data.manifest.reactions?.glow ?? 0)
      .f("uLS", L.strength).f("uAmb", L.ambient).f("uKeyAz", L.keyAngle).f("uKeyH", L.keyHeight).f("uKeyI", L.keyIntensity)
      .f("uSpec", L.specular).f("uEmis", L.emissive).f("uDrift", L.drift).v3("uKeyCol", ...L.keyColor);
    const pl = new Float32Array(24), plc = new Float32Array(24);
    L.points.forEach((p, i) => {
      const [u, v] = artToTray(p.x, p.y, rt.A, g.artAspect);
      pl.set([u * rt.A, v, p.radius, p.intensity], i * 4);
      plc.set([p.color[0], p.color[1], p.color[2], p.flicker ?? 0], i * 4);
    });
    P.base.v4a("uPL", pl).v4a("uPLc", plc);
    drawFullscreen(gl, rt.vao);
    this.calls++;

    // 2. sprites, back to front: contact shadow, the picture, its emissive glow
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const sp = P.sprite.use().f("uA", rt.A);
    for (const s of g.sprites) {
      const d = s.def;
      const frame = d.sheet && move ? Math.floor(t * d.sheet.fps) % d.sheet.frames : 0;
      const rect = frameRect(s.tex, d.rect, d.sheet, frame);
      const [cu, cv] = artToTray(d.x, d.y, rt.A, g.artAspect);
      const sw = d.w * kx, sh = d.w * (g.artAspect / s.aspect) * ky;
      const pv = d.pivot ?? [0.5, 1];
      const sway = d.sway ? ((d.sway.amp * Math.PI) / 180) * Math.sin(t * d.sway.speed + (d.sway.phase ?? 0)) * move : 0;
      const tilt = react && d.react ? -s.ox * (d.react.tilt ?? 3) * 0.6 : 0;
      const rot = -((d.rot ?? 0) * Math.PI) / 180 - sway - tilt;
      const op = d.opacity ?? 1;
      const off = [react ? s.ox / rt.A : 0, react ? s.oy : 0];
      sp.v2("uCenter", cu, cv).v2("uSize", sw, sh).v2("uPivot", pv[0], 1 - pv[1]).f("uRot", rot).f("uScale", 1).v4("uRect", ...rect);
      if (d.shadow) {
        sp.v2("uOff", off[0] + (d.shadow.dx * sw), off[1] - d.shadow.dy * sw * rt.A).f("uMode", 1).f("uOpacity", d.shadow.opacity).f("uLod", d.shadow.blur).tex("uTex", 0, s.tex.tex);
        drawQuad(gl); this.calls++;
      }
      sp.v2("uOff", off[0], off[1]).f("uMode", 0).f("uOpacity", op).tex("uTex", 0, s.tex.tex);
      drawQuad(gl); this.calls++;
      if (s.em) {
        const gl2 = d.glow ?? { gain: 1 };
        const pulse = 1 + (gl2.pulse ?? 0) * Math.sin(t * 1.9 + (d.sway?.phase ?? 0)) * move;
        gl.blendFunc(gl.ONE, gl.ONE);
        sp.f("uMode", 2).f("uGain", gl2.gain * pulse).tex("uTex", 0, s.em.tex);
        drawQuad(gl); this.calls++;
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
    }

    // 3. particles (burst ones only answer the dice)
    const ep = P.emit.use().f("uA", rt.A).f("uT", t).v4a("uImp", g.impArr);
    for (const e of g.emitters) {
      const d = e.def;
      if (d.kind === "burst" && !react) continue;
      const rect = frameRect(e.tex, d.rect, d.sheet, d.sheet && move ? Math.floor(t * d.sheet.fps) % d.sheet.frames : 0);
      const area = d.area ?? [0, 0, 1, 1];
      const [u0, v0] = artToTray(area[0], area[3], rt.A, g.artAspect), [u1, v1] = artToTray(area[2], area[1], rt.A, g.artAspect);
      const kind = { fall: 0, rise: 1, drift: 2, twinkle: 3, burst: 4 }[d.kind];
      const q = rt.q.particles;
      const count = d.kind === "burst" ? Math.max(8, Math.ceil((d.count * q) / 8) * 8) : Math.max(1, Math.round(d.count * q));
      const add = d.blend === "add";
      gl.blendFunc(add ? gl.ONE : gl.ONE, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      const tint = d.tint ?? [1, 1, 1];
      ep.f("uKind", kind).f("uSpeed", d.speed ?? 0.12).f("uSizeVar", d.sizeVar ?? 0.3).f("uSway", d.sway ?? 0.02).f("uWind", d.wind ?? 0).f("uSpin", d.spin ?? 1)
        .f("uOpacity", d.opacity ?? 1).v2("uSizeUv", d.size * kx, d.size * (g.artAspect / e.aspect) * ky)
        .v4("uArea", u0, v0, u1, v1).v4("uRect", ...rect).v3("uTint", tint[0], tint[1], tint[2]).f("uAdd", add ? 1 : 0).tex("uTex", 0, e.tex.tex);
      gl.bindVertexArray(rt.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.bindVertexArray(null);
      this.calls++;
    }

    // 4. overlays: fog, light shafts, vignette painted by the artist
    for (const o of g.overlays) {
      const d = o.def;
      const mode = { normal: 0, add: 1, multiply: 2, screen: 3 }[d.blend];
      if (mode === 0) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      else if (mode === 1) gl.blendFunc(gl.ONE, gl.ONE);
      else if (mode === 2) gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      const sc = d.scale ?? 1;
      const scroll = d.scroll && move ? [(d.scroll[0] * t) % 1, (d.scroll[1] * t) % 1] : [0, 0];
      P.overlay.use().tex("uTex", 0, o.tex.tex).f("uA", rt.A).f("uArt", g.artAspect).f("uOpacity", d.opacity ?? 1).f("uMode", mode).f("uScale", sc).v2("uScroll", scroll[0], scroll[1]);
      drawFullscreen(gl, rt.vao);
      this.calls++;
    }
    gl.disable(gl.BLEND);
  }

  dispose() {
    for (const g of this.gpus.values()) g.dispose();
    this.gpus.clear();
    if (this.progs) for (const p of Object.values(this.progs)) p.dispose();
    this.progs = null;
  }
}

function drawQuad(gl: GL) { gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
