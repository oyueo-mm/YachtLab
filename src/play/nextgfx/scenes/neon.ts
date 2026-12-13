import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";
import { layoutCircuit, paintCircuit, type Pt, type Wire } from "./neon-circuit";
import { textureFromCanvas, type Prog } from "../gl";
import type { Rt } from "../core";

/**
 * 네온 (NEON-REBUILD-1, D-1400). A black-glass circuit board lit from underneath: ceramic chips with their own die wiring, ribbon buses routed with 45° chamfers
 * to edge connectors, vias, capacitors, and an LED strip in a groove around the pane. The first draft (a pink/cyan line grid) is kept in the lab as "네온 (1차 시안)".
 * The wiring is drawn once into two canvases (neon-circuit.ts: wire nets, and chip relief / pads / the frame); the shader lights them as glass, ceramic, metal and glowing traces.
 *  - Lv.1 a still of the lit board.
 *  - Lv.2 pulses of energy enter at the edge connectors and run along the traces, through the chips and out along their other buses (the field below is an excitable
 *    medium that exists only on the wires: a front moves one cell per step along a wire and cannot turn back).
 *  - Lv.3 a landing injects a pulse where the die hits; it runs along the connected wiring and fades with distance (a harder hit carries further); pads beside a die at rest stay lit.
 *  - Big moments: straight/small = a band of light sweeps across the traces; full house/bonus = rings of light run out of the middle along the traces; yacht/win = a wave runs
 *    out of the chips in the middle and every net carries it, glowing behind it (no full-screen flash).
 * Field channels: r = energy trail (decays behind the front), g = the front itself (1 on the step a cell fires, then x0.9: also the refractory timer), b = lit pads.
 */
const UPDATE = `${UPDATE_HEAD}
uniform sampler2D uCond; uniform float uLod;
const vec2 OFF[8] = vec2[8](vec2(1,0), vec2(-1,0), vec2(0,1), vec2(0,-1), vec2(1,1), vec2(-1,1), vec2(1,-1), vec2(-1,-1));
void main(){
  vec4 c = texture(uS, vUv);
  vec3 cd = textureLod(uCond, vUv, uLod).rgb;
  float wire = step(.03, max(cd.r, max(cd.g, cd.b)));
  float r = c.r * .955, g = c.g * .9, lit = max(0., c.b - .004), fl = c.a * .93;
  // a cell fires when a neighbour fired on the previous step and it is not recovering; it carries the neighbour's energy, a little less
  float nr = 0.;
  for (int i = 0; i < 8; i++) {
    vec4 n = texture(uS, vUv + OFF[i] * uTexel);
    if (n.g > .95) nr = max(nr, n.r);
  }
  if (wire > .5 && c.g < .5 && nr > .1) { r = max(r, nr - .009); g = 1.; }
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 d = p - sa.xy;
    float dd = length(d);
    if (sa.w > 0. && dd < sa.z && wire > .5) { r = max(r, sa.w); g = 1.; }
    vec2 q = d / sa.z;
    lit = max(lit, sb.x * exp(-dot(q, q) * 3.));
    fl = max(fl, sb.y * exp(-dot(q, q) * 2.2));
  }
  o = vec4(clamp(r, 0., 1.), clamp(g, 0., 1.), clamp(lit, 0., 1.), clamp(fl, 0., 1.));
}`;

const DRAW = `${DRAW_HEAD}
uniform sampler2D uCond, uBody;
const vec3 PINK = vec3(1., .31, .81), CYAN = vec3(.15, .84, 1.), GREEN = vec3(.4, 1., .5);
vec3 netCol(vec4 c){ return c.r * PINK + c.g * CYAN + c.b * GREEN; }
float wsum(vec2 uv){ vec4 c = textureLod(uCond, uv, 1.7); return c.r + c.g + c.b; }
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  float t = uT;
  vec4 s = texture(uS, vUv);
  vec4 cd = texture(uCond, vUv);
  vec4 bd = texture(uBody, vUv);
  vec2 px = 1. / vec2(textureSize(uBody, 0));
  float cm = clamp(cd.r + cd.g + cd.b, 0., 1.);
  vec3 tint = netCol(cd) / max(cd.r + cd.g + cd.b, .001);
  vec4 w1 = textureLod(uCond, vUv, 1.7), w2 = textureLod(uCond, vUv, 3.3), w3 = textureLod(uCond, vUv, 4.8);
  vec3 g1 = netCol(w1), g2 = netCol(w2), g3 = netCol(w3);
  float wm1 = max(w1.r, max(w1.g, w1.b));
  vec3 g4 = netCol(textureLod(uCond, vUv, 5.8));

  // ── big moments: a light that travels over the wiring ──
  float bl = 0.;
  if (uBig > 0.) {
    vec2 mid = vec2(uA * .5, .5);
    float r = length(p - mid);
    if (uBigKind < 2.5) bl = smoothstep(.17, 0., abs(vUv.x - (-.12 + uBigAge * .72))) * uBig;
    else if (uBigKind < 4.5) bl = smoothstep(.07, 0., abs(fract(r * 2.8 - uBigAge * 1.1) - .5) * .5) * uBig * (uBigKind > 3.5 ? .7 : .9);
    else { float f = uBigAge * 1.15; bl = (smoothstep(.16, 0., abs(r - f)) + .3 * smoothstep(f, f - .55, r) * step(r, f)) * uBig; }
  }

  // ── black glass: nearly black with a violet cast, a pool of light under the middle, a broad soft gloss in the top-left corner and one crisp pane reflection that drifts ──
  vec3 col = mix(vec3(.006, .006, .016), vec3(.034, .022, .066), smoothstep(1., .0, length((vUv - vec2(.55, .42)) * vec2(1., 1.25))));
  col += vec3(.06, .065, .11) * smoothstep(1.1, .0, length((vUv - vec2(.04, 1.04)) * vec2(1., 1.3))) * .75;
  float pane = dot(vUv - .5, normalize(vec2(1., .42))) * 1.9 + .12 * sin(t * .05);
  col += vec3(.028, .03, .052) * smoothstep(.0, .012, pane - .22) * (1. - smoothstep(.25, .9, pane - .22));
  col += vec3(.07, .075, .12) * smoothstep(.012, .0, abs(pane - .22));
  col += (hash21(floor(vUv * vec2(textureSize(uBody, 0)) * .5)) - .5) * .01;

  // a landing flashes the glass where the die hit, in the colour of the nets around it
  vec3 fc = g3 + g4 * 2. + vec3(.05, .05, .07);
  col += normalize(fc) * s.a * s.a * .7;

  // ── the frame groove with its LED strip ──
  float gr = smoothstep(.2, .55, bd.b);
  float rimA = texture(uBody, vUv + vec2(px.x, -px.y) * 2.).b, rimB = texture(uBody, vUv - vec2(px.x, -px.y) * 2.).b;
  col *= 1. - gr * .75;
  col += vec3(.25, .27, .4) * max(0., rimB - rimA) * .5;
  float strip = smoothstep(.82, .98, bd.b);
  float ang = atan(p.y - .5, p.x - uA * .5);
  vec3 sc = mix(CYAN, PINK, .5 + .5 * sin(ang * 1.1 + .7));
  float chase = .62 + .38 * sin(ang * 3. - t * 1.3 + bl * 6.);
  vec3 stripLight = sc * (strip * 1.5 + textureLod(uBody, vUv, 3.).b * 1.4) * chase * (.55 + bl * .9);
  col += stripLight;

  // ── etched channels: the glass above each trace is darker, with a catch-light on the lower edge ──
  float etch = smoothstep(.03, .45, wm1);
  vec2 ex = vec2(px.x * 3., 0.), ey = vec2(0., px.y * 3.);
  vec2 ge = vec2(wsum(vUv + ex) - wsum(vUv - ex), wsum(vUv + ey) - wsum(vUv - ey));
  col *= 1. - etch * .5;
  col += vec3(.2, .22, .34) * max(0., dot(normalize(ge + 1e-4), vec2(-.5, .85))) * smoothstep(0., .6, length(ge)) * .5;

  // ── chips and capacitors: ceramic with a bevel, a glossy die and a code strip ──
  float h = bd.r;
  vec2 e = px * 2.2;
  float hx = texture(uBody, vUv + vec2(e.x, 0.)).r - texture(uBody, vUv - vec2(e.x, 0.)).r;
  float hy = texture(uBody, vUv + vec2(0., e.y)).r - texture(uBody, vUv - vec2(0., e.y)).r;
  vec3 n = normalize(vec3(-hx * 4.6, -hy * 4.6, 1.));
  vec3 L = normalize(vec3(-.5, .62, .6));
  float dif = max(dot(n, L), 0.);
  float spc = pow(max(dot(n, normalize(L + vec3(0., 0., 1.))), 0.), 36.);
  float bodyM = smoothstep(.12, .26, h);
  float shadowM = smoothstep(.0, .3, textureLod(uBody, vUv, 3.2).r) * (1. - bodyM);
  col *= 1. - shadowM * .45;
  float dieM = smoothstep(.6, .8, h);
  vec3 env = mix(CYAN, PINK, smoothstep(.0, uA, p.x + p.y * .5 - .3));
  vec3 ceramic = vec3(.05, .052, .08) + vec3(.1, .105, .15) * dif * .6 + vec3(.8, .85, 1.) * spc * .22 + env * spc * .4;
  ceramic += (vec3(.035, .035, .06) + env * .12) * dieM * (.4 + .6 * smoothstep(.0, 1., p.y));
  ceramic *= 1. - smoothstep(.45, .3, h) * smoothstep(.2, .3, h) * .0;
  col = mix(col, ceramic, bodyM);
  // the dies glow faintly through their own wiring
  col += g2 * bodyM * .35;

  // ── traces: a hot core and a halo; the unevenness is where the board draws more or less current ──
  float pw = .5 + .5 * vnoise(p * vec2(3.2, 3.8) + 7.);
  float base = .5 + .38 * pw + .05 * sin(t * 1.6 + pw * 7.);
  float flow = s.r * 1.3 + s.g * 1.3 + bl * (uBigKind > 4.5 ? 2.4 : uBigKind > 2.5 ? 1.8 : 1.5);
  float hot = smoothstep(.62, 1., cm);
  vec3 core = mix(tint, vec3(1.), clamp(hot * .5 + s.g * .85 + s.r * .22 + bl * .25, 0., .92));
  col += core * cm * (base + flow);
  col += (g1 * .5 + g2 * .55 + g3 * .5) * (.34 + flow * .65) + g4 * (.9 + flow * .9);

  // ── metal: pads and vias take the colour of the net beside them and answer the signal ──
  float pad = bd.g;
  vec3 pc = vec3(.5, .52, .66) * (.3 + .55 * dif + spc * .6);
  float padLit = .35 + max(s.r, s.g) * 1.5 + s.b * 2.4 + bl * 1.1;
  vec3 pt = normalize(g2 + vec3(.02)) ;
  col = mix(col, pc * .6 + pt * padLit * .8 + pc * padLit * .4, smoothstep(.2, .7, pad));
  col += pt * smoothstep(.2, .7, pad) * s.b * 1.2;

  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .38;
  col = col / (1. + col * .22) * 1.12;
  o = vec4(max(col, 0.), 1.);
}`;

type Holder = { sources: Pt[]; last: number[]; wires: Wire[] };
/** The point of the wiring nearest to a hit (world units, y up), or null when none is within `max`: a landing on bare glass still sends its pulse into the closest trace. */
function snap(h: Holder, x: number, y: number, max: number): Pt | null {
  const vy = 1 - y;
  let best = max, out: Pt | null = null;
  for (const w of h.wires) for (let i = 1; i < w.pts.length; i++) {
    const a = w.pts[i - 1], b = w.pts[i], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (vy - a.y) * dy) / l2));
    const qx = a.x + dx * t, qy = a.y + dy * t, d = Math.hypot(x - qx, vy - qy);
    if (d < best) { best = d; out = { x: qx, y: 1 - qy }; }
  }
  return out;
}
const SLOTS = [2.7, 3.4, 4.3, 5.1, 6.2];
/** From Lv.2 up the board runs on its own: pulses of energy enter at the edge connectors on slow, uneven clocks. */
function ambient(st: Holder, rt: Rt, sp: Parameters<ConstructorParameters<typeof SimScene>[3]>[1]) {
  if (!st.sources.length) return;
  SLOTS.forEach((per, i) => {
    const k = Math.floor((rt.t + i * 1.31) / per);
    if (st.last[i] === undefined) { st.last[i] = k; return; }
    if (k === st.last[i]) return;
    st.last[i] = k;
    const h = Math.abs(Math.sin(k * 12.9898 + i * 78.233) * 43758.5453) % 1;
    const s = st.sources[Math.floor(h * st.sources.length) % st.sources.length];
    sp.add(s.x, s.y, 0.016, 0.82 + 0.12 * ((h * 7) % 1), 0);
  });
}

class NeonBoard extends SimScene {
  private cond: WebGLTexture | null = null;
  private body: WebGLTexture | null = null;
  private key = -1;
  private lod = 2.5;
  constructor(private hold: Holder) {
    super("board.neon", UPDATE, DRAW, (rt, sp) => {
      for (const im of rt.input.takeImpacts()) {
        const land = im.kind === "land";
        const power = Math.min(1, 0.6 + 0.4 * im.s) * (land ? 1 : 0.55);
        sp.add(im.x, im.y, 0.05 + 0.02 * im.s, 0, 0, power);
        const at = snap(hold, im.x, im.y, 0.18);
        if (at) sp.add(at.x, at.y, 0.02, power, 0);
      }
      for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.05, 0, 1);
    }, (rt) => 120 / rt.q.sim, (rt, sp) => ambient(hold, rt, sp));
  }
  override resize(rt: Rt) {
    super.resize(rt);
    const key = Math.round(rt.A * 24);
    if (key === this.key && this.cond) return;
    this.key = key;
    const gl = rt.gl;
    if (this.cond) gl.deleteTexture(this.cond);
    if (this.body) gl.deleteTexture(this.body);
    const layout = layoutCircuit(rt.A);
    const H = Math.min(rt.q.sim >= 156 ? 840 : rt.q.sim >= 108 ? 720 : 540, Math.floor(2000 / rt.A));
    const art = paintCircuit(layout, H);
    this.cond = textureFromCanvas(gl, art.cond);
    this.body = textureFromCanvas(gl, art.body);
    // the field's cell is about a tray-height / 120: sample the wire canvas at the mip with that footprint
    this.lod = Math.max(0, Math.log2(H / 120));
    this.hold.sources = layout.sources;
    this.hold.wires = layout.wires;
    this.hold.last = [];
    rt.invalidate();
  }
  protected override bindUpdateExtra(p: Prog) { p.tex("uCond", 1, this.cond).f("uLod", this.lod); }
  protected override bindExtra(p: Prog) { p.tex("uCond", 1, this.cond).tex("uBody", 2, this.body); }
  override dispose() {
    const gl = this.glRef;
    if (gl) { if (this.cond) gl.deleteTexture(this.cond); if (this.body) gl.deleteTexture(this.body); }
    super.dispose();
  }
  private glRef: Rt["gl"] | null = null;
  override init(rt: Rt) { this.glRef = rt.gl; super.init(rt); }
}
export const neonScene = () => new NeonBoard({ sources: [], last: [], wires: [] });
