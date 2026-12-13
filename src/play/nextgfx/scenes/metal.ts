import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";
import { GLSL_COVER } from "../kit";
import { solidTexture, textureFromCanvas, type Prog } from "../gl";
import type { Rt } from "../core";

/**
 * 실버·브론즈 플레이트 (COLLECTION-4, POLISH-1 트랙 B 재설계). Two different pieces of metalwork, each a drawn colour map + height map (board-art/metal-art.ts) that the shader lights as real relief,
 * on the stiff-metal simulation (a hit presses the sheet and it rebounds as a slow ripple).
 *  bronze = an old ritual vessel: dark cast bronze, a 雷紋 frieze and studs in relief, verdigris in the grooves, one warm lamp drifting slowly over it (matte patina, bright metal on the ridges).
 *  silver = fine silverwork: a polished mirror sheet with engraved scrollwork, a guilloché rosette and a pearl border; it reflects a studio (two soft boxes that turn), so every engraved line flashes in turn.
 *  - Lv.1 the still sheet. Lv.2 the same sheet moving (bronze: the lamp; silver: the soft boxes turn). Lv.3 a landing dents it and the dent shades the relief.
 *  - Big moments: straight/small = a band of light sweeps; full house/bonus = rings run out of the middle; yacht/win = the sheet flares from the middle.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float h = c.r, v = c.g, glow = c.b;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).r, r = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).r, u = texture(uS, vUv + vec2(0., uTexel.y)).r;
  v += (l + r + d + u - 4. * h) * .3 - h * .02;
  v *= .985;
  h = (h + v) * .999;
  glow = max(0., glow - .004);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * 1.5);
    h = min(h, -sa.w * k);
    v += sb.x * k;
    glow = max(glow, sb.y * exp(-dot(q, q) * .6));
  }
  o = vec4(clamp(h, -.6, .6), clamp(v, -.3, .3), clamp(glow, 0., 1.), 1.);
}`;
const PRE = `${DRAW_HEAD}
uniform sampler2D uAlb, uHgt; uniform float uReady;
${GLSL_COVER}
vec2 relief(vec2 au, out float h){
  vec2 e = 1.2 / vec2(textureSize(uHgt, 0));
  h = texture(uHgt, au).r;
  return vec2(texture(uHgt, au + vec2(e.x, 0.)).r - texture(uHgt, au - vec2(e.x, 0.)).r, texture(uHgt, au + vec2(0., e.y)).r - texture(uHgt, au - vec2(0., e.y)).r);
}
vec3 bigPulse(vec2 p, vec3 bandc, float tex){
  vec3 add = vec3(0.);
  if (uBig > 0.) {
    float k = uBig; vec2 ctr = vec2(uA * .5, .5); float r = length(p - ctr);
    if (uBigKind < 2.5) { float front = uBigAge * (uA + .6) * .6 - .2; add += bandc * smoothstep(.2, .0, abs(p.x - front)) * k * .5; }
    // full house (kind 4) runs 20 % softer than the upper bonus (kind 3) that shares the ring shape (OWNER 12-13 BOARD-TUNING-1)
    else if (uBigKind < 4.5) { add += bandc * smoothstep(.06, .0, abs(fract(r * 3. - uBigAge * 1.2) - .5) * .5) * k * (uBigKind > 3.5 ? .48 : .6); }
    else { add += bandc * (exp(-r * r * 5.) * .8 + smoothstep(.1, .0, abs(r - uBigAge * .9)) * .6) * k * (.6 + .6 * tex); }
  }
  return add;
}
`;
const BRONZE = `${PRE}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r) * 3.;
  vec2 au = coverUV(vUv, uA, 2.4);
  vec3 alb = texture(uAlb, au).rgb; float h; vec2 g = relief(au, h) * RELIEF_B;
  vec3 n = normalize(vec3(-g - grad, 1.));
  float matte = clamp((alb.g - alb.r * .75) * 5., 0., 1.);
  // one oil lamp drifting slowly over the vessel
  vec2 lamp = vec2(uA * (.5 + .3 * sin(t * .09)), .5 + .26 * sin(t * .071 + 1.));
  vec3 Lv = vec3(lamp - p, .34); float d2 = dot(Lv.xy, Lv.xy); Lv = normalize(Lv);
  float att = 1. / (1. + d2 * 1.5);
  float flick = 1. + .035 * sin(t * 5.3) + .025 * sin(t * 11.1 + 2.);
  float dif = max(dot(n, Lv), 0.);
  vec3 warm = vec3(1., .72, .42);
  vec3 col = alb * (.34 + 1.7 * dif * att * flick) * mix(vec3(1.), warm, .55);
  float ridge = smoothstep(.015, .16, length(g));
  float sp = pow(max(dot(n, normalize(Lv + vec3(0., 0., 1.))), 0.), 20.);
  col += warm * sp * att * flick * (1. - matte * .9) * (.25 + 1.1 * ridge);
  col *= 1. - clamp((.5 - h) * 1.5, 0., .55);
  // a landing rings the bronze: the glow field lights the ridges, heavy and warm
  col += warm * s.b * (.2 + ridge * 1.3) * .9;
  col += bigPulse(p, warm, ridge + .3);
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.4, 1., length(vq)) * .3;
  o = vec4(max(col, 0.), 1.);
}`;
const SILVER = `${PRE}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 grad = vec2(texture(uS, vUv + vec2(uTexel.x, 0.)).r - texture(uS, vUv - vec2(uTexel.x, 0.)).r, texture(uS, vUv + vec2(0., uTexel.y)).r - texture(uS, vUv - vec2(0., uTexel.y)).r) * 3.;
  vec2 au = coverUV(vUv, uA, 2.4);
  vec3 alb = texture(uAlb, au).rgb; float h; vec2 g = relief(au, h) * RELIEF_S;
  vec3 n = normalize(vec3(-g - grad * 1.6, 1.));
  vec3 r = vec3(2. * n.z * n.x, 2. * n.z * n.y, 2. * n.z * n.z - 1.);
  // a studio over the sheet: two soft boxes that slowly turn, so every cut line takes the light in turn
  float a = t * .16;
  vec3 k1 = normalize(vec3(-.5 * cos(a), .5 + .25 * sin(a * .7), .62));
  vec3 k2 = normalize(vec3(.55 * sin(a * .8 + 1.), -.3 * cos(a), .6));
  float env = .6 + .2 * r.y + 1.15 * pow(max(dot(r, k1), 0.), 6.) + .55 * pow(max(dot(r, k2), 0.), 10.);
  vec3 col = alb * env * vec3(.97, 1., 1.05);
  float ridge = smoothstep(.015, .16, length(g));
  float x = fract(t * .11) * (uA + 1.2) - .4;
  col += vec3(.9, .96, 1.) * smoothstep(.2, 0., abs(p.x - p.y * .5 - x)) * (.05 + .5 * ridge) * alb.r;
  col *= 1. - clamp((.5 - h) * 1.1, 0., .4) * .6;
  // a landing: the mirror takes the dent, and the cut lines flash cold as the ring passes
  col += vec3(.85, .94, 1.) * s.b * (.1 + ridge * 1.5);
  col += bigPulse(p, vec3(.9, .96, 1.), ridge + .3);
  col = col / (1. + col * .3) * 1.45;
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .26;
  o = vec4(max(col, 0.), 1.);
}`;
const gather = (rt: Parameters<ConstructorParameters<typeof SimScene>[3]>[0], sp: Parameters<ConstructorParameters<typeof SimScene>[3]>[1]) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.07 + 0.04 * im.s, 0.12 * im.s, 0.02 * im.s, im.kind === "land" ? 0.9 : 0.3);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.07, 0.05, 0, 0.3);
};

class MetalPlate extends SimScene {
  private alb: WebGLTexture | null = null;
  private hgt: WebGLTexture | null = null;
  private gl: Rt["gl"] | null = null;
  private ready = 0;
  private gone = false;
  constructor(id: string, drawFs: string, private key: "bronze" | "silver") { super(id, UPDATE, drawFs, gather); }
  override init(rt: Rt) {
    super.init(rt);
    const gl = (this.gl = rt.gl);
    this.alb = solidTexture(gl, this.key === "bronze" ? 80 : 190, this.key === "bronze" ? 52 : 196, this.key === "bronze" ? 26 : 204);
    this.hgt = solidTexture(gl, 128, 128, 128);
    void Promise.all([rt.art(this.key), rt.art(this.key + "H")]).then(([a, h]) => {
      if (!a || !h || this.gone) return;
      gl.deleteTexture(this.alb); gl.deleteTexture(this.hgt);
      this.alb = textureFromCanvas(gl, a); this.hgt = textureFromCanvas(gl, h);
      this.ready = 1;
      rt.invalidate();
    });
  }
  protected override bindExtra(p: Prog) { p.tex("uAlb", 1, this.alb).tex("uHgt", 2, this.hgt).f("uReady", this.ready); }
  override dispose() { this.gone = true; if (this.gl) { this.gl.deleteTexture(this.alb); this.gl.deleteTexture(this.hgt); } super.dispose(); }
}
export const silverScene = () => new MetalPlate("board.silver_plate", SILVER.replace("RELIEF_S", "5."), "silver");
export const bronzeScene = () => new MetalPlate("board.bronze_plate", BRONZE.replace("RELIEF_B", "5."), "bronze");
