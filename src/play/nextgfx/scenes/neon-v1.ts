import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

// 1차 시안 (연구실 비교용 보존본, NEON-REBUILD-1). 운영 장면은 neon.ts.
/**
 * 네온 (ENGINE-NEXT-3). A dark circuit board: a pink and cyan grid (the existing board's 22 px lines), glowing traces, solder nodes.
 *  - Lv.1 a still of the board, lines glowing softly. Lv.2 signals run along the lines (pulses on their own lanes) and the nodes blink in turn.
 *  - Lv.3 the signal field: a hit lights the lines around it and the light RUNS along the grid (it spreads only along lines, in the line's colour), fading behind;
 *    a die at rest holds its node lit.
 *  - Big moments: straight/small = a scan line sweeps and lights every line it crosses; full house/bonus = concentric rings of signal;
 *    yacht/win = the whole circuit lights in a wave from the middle and flickers like a sign.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  // signal spreads along the grid only: x-lines carry it sideways, y-lines up and down (channel r = pink horizontal, g = cyan vertical)
  float hl = texture(uS, vUv - vec2(uTexel.x, 0.)).r, hr = texture(uS, vUv + vec2(uTexel.x, 0.)).r;
  float vd = texture(uS, vUv - vec2(0., uTexel.y)).g, vu = texture(uS, vUv + vec2(0., uTexel.y)).g;
  float h = max(c.r * .985, max(hl, hr) * .97);
  float v = max(c.g * .985, max(vd, vu) * .97);
  h = mix(h, (hl + hr) * .5, .15) * .995; v = mix(v, (vd + vu) * .5, .15) * .995;
  float node = max(0., c.b - .004);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float k = exp(-dot(q, q) * 1.4);
    h = max(h, sa.w * k); v = max(v, sa.w * k);
    node = max(node, sb.x * exp(-dot(q, q) * 3.));
  }
  o = vec4(clamp(h, 0., 1.2), clamp(v, 0., 1.2), clamp(node, 0., 1.), 1.);
}`;
const DRAW = `${DRAW_HEAD}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 f = p * 560.;
  vec3 col = mix(vec3(.04, .035, .075), vec3(.09, .06, .14), smoothstep(1., .0, length((vUv - vec2(.65, .35)) * vec2(1., 1.2))));
  // grid: horizontal (pink) and vertical (cyan) lines every 22 px, plus a coarse bright grid every 4th
  vec2 g = f / 22.;
  vec2 fr = abs(fract(g) - .5);
  float lx = smoothstep(.035, .0, .5 - fr.y);   // horizontal line mask (near fract(g.y)=0)
  float ly = smoothstep(.035, .0, .5 - fr.x);
  vec2 cell = floor(g);
  float major = step(.5, hash21(floor(g / 4.)));
  // signals: pulses on lines with their own lane speed
  float hs = 0., vs = 0.;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float lane = hash21(vec2(cell.y, fi + 4.));
    float sp = (6. + lane * 14.) * (hash21(vec2(cell.y, 9.)) > .5 ? 1. : -1.);
    float ph = fract(g.x / 38. - t * sp / 38. + lane + fi * .5);
    hs += smoothstep(.0, .06, ph) * smoothstep(.2, .06, ph) * step(.62, hash21(vec2(cell.y, 2. + fi)));
    float lane2 = hash21(vec2(cell.x, fi + 14.));
    float sp2 = (6. + lane2 * 14.) * (hash21(vec2(cell.x, 19.)) > .5 ? 1. : -1.);
    float ph2 = fract(g.y / 38. - t * sp2 / 38. + lane2 + fi * .5);
    vs += smoothstep(.0, .06, ph2) * smoothstep(.2, .06, ph2) * step(.62, hash21(vec2(cell.x, 12. + fi)));
  }
  vec3 pink = vec3(1., .22, .7), cyan = vec3(.2, .85, 1.);
  float big = uBig;
  float bl = 0.;
  if (big > 0.) {
    if (uBigKind < 2.5) { float y = fract(uBigAge * .9) ; bl = smoothstep(.16, 0., abs(vUv.x - fract(uBigAge * .75))) * big; }
    else if (uBigKind < 4.5) { float r = length((p - vec2(uA * .5, .5))); bl = smoothstep(.07, 0., abs(fract(r * 3. - uBigAge * 1.4) - .5) * .5) * big * .9; }
    else { float r = length(p - vec2(uA * .5, .5)); bl = smoothstep(uBigAge * .9 + .1, uBigAge * .9 - .25, r) * big * (.75 + .25 * step(.5, fract(uBigAge * 18.))); }
  }
  float glowH = .22 + hs * .9 + s.r * 1.4 + bl * 1.1 + .15 * major;
  float glowV = .22 + vs * .9 + s.g * 1.4 + bl * 1.1 + .15 * major;
  // lines with a soft halo (distance to the line)
  float dy = abs(fract(g.y) - .5), dx = abs(fract(g.x) - .5);
  float halo = .5 - dy, halo2 = .5 - dx;
  col += pink * (smoothstep(.035, .0, halo) + smoothstep(.2, .0, halo) * .12) * glowH * .65;
  col += cyan * (smoothstep(.035, .0, halo2) + smoothstep(.2, .0, halo2) * .12) * glowV * .65;
  // nodes where the lines cross: little solder dots that blink in turn, and hold lit where a die rests
  vec2 nd = fract(g) - .5;
  float dot0 = smoothstep(.17, .08, length(nd + vec2(.5, .5) - vec2(.5, .5) + .0 - 0.) );
  vec2 nn = fract(g + .5) - .5;
  float nodeMask = smoothstep(.15, .07, length(nn));
  float blink = .35 + .65 * step(.7, sin(t * 1.6 + hash21(floor(g + .5)) * 40.)) * uMove;
  col += mix(pink, cyan, hash21(floor(g + .5))) * nodeMask * (blink * .5 + s.b * 2.2 + bl * .8);
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .35;
  o = vec4(max(col, 0.), 1.);
}`;
export const neonSceneV1 = () => new SimScene("board.neon.v1", UPDATE, DRAW, (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.035 + 0.02 * im.s, 0.8 + 0.4 * im.s, im.kind === "land" ? 1 : 0.3);
  for (const d of rt.input.dice.values()) if (d.resting) sp.addRim(d.x, d.y, d.id, 0.03, 0.35, 0.9);
}, 2);
