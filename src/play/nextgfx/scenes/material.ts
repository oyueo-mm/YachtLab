import { DRAW_HEAD, SimScene, UPDATE_HEAD } from "./sim";

/**
 * Material boards (ART-NEXT-2): felt in five colours, navy velvet, christmas wool, oak, walnut, brown and black leather (the default charcoal board has no upgrade levels, so no scene; the slate look stays in the shader for a later board). One simulation shared by all
 * (a "press" field that springs back over ~8 s and a "glint" field that spreads and fades) and one draw shader per family, parameterised by colours.
 *  - Lv.1 the still material: wool nap or wood grain or leather pebble, a stitched or seamed edge, a soft pool of light, small details (knots, creases, embroidery).
 *  - Lv.2 the same material alive: dust or snow drifts through the light, the varnish / sheen band glides, slate flecks twinkle.
 *  - Lv.3 the material takes the dice: a landing presses a dent that the light shades and the surface springs back from; a rolling die brushes the nap / leaves a glint trail.
 *  - Big moments: straight/small = a wave of light across the surface; full house/bonus = the stitching / piping lights up in turn; yacht/win = the whole edge shimmers around
 *    and the surface flares from the middle.
 */
const UPDATE = `${UPDATE_HEAD}
void main(){
  vec4 c = texture(uS, vUv);
  float press = c.r * .9935;
  float gl = c.g * .955;
  float l = texture(uS, vUv - vec2(uTexel.x, 0.)).g, r = texture(uS, vUv + vec2(uTexel.x, 0.)).g;
  float d = texture(uS, vUv - vec2(0., uTexel.y)).g, u = texture(uS, vUv + vec2(0., uTexel.y)).g;
  gl = max(gl, max(max(l, r), max(d, u)) * .94);
  vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = (p - sa.xy) / sa.z;
    float q2 = dot(q, q);
    press = max(press, sa.w * exp(-q2 * 1.6));
    gl = max(gl, sb.x * smoothstep(.35, .0, abs(sqrt(q2) - 1.)) + sb.y * exp(-q2 * 2.5));
  }
  o = vec4(clamp(press, 0., 1.), clamp(gl, 0., 1.), 0., 1.);
}`;

export type MaterialLook = {
  id: string;
  kind: "felt" | "velvet" | "wool" | "wood" | "leather" | "slate";
  base: string;    // main colour
  light: string;   // lit colour
  accent: string;  // stitching / piping / thread
  glow: string;    // light colour of the glints and big moments
};
const v3 = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `vec3(${((n >> 16) & 255) / 255}, ${((n >> 8) & 255) / 255}, ${(n & 255) / 255})`;
};
const KIND = { felt: 0, velvet: 1, wool: 2, wood: 3, leather: 4, slate: 5 };

const draw = (m: MaterialLook) => `${DRAW_HEAD}
#define KIND ${KIND[m.kind]}
const vec3 BASE = ${v3(m.base)}, LIGHT = ${v3(m.light)}, ACCENT = ${v3(m.accent)}, GLOW = ${v3(m.glow)};
float stitchLine(vec2 p, float inset, float t){
  // a running stitch along the board's edge: dashes with a little thread shadow
  vec2 e = vec2(uA, 1.);
  vec2 d = min(p, e - p) - inset;
  float dist = min(d.x, d.y);
  float along = d.x < d.y ? p.y : p.x;
  float dash = smoothstep(.45, .5, abs(fract(along * 46.) - .5) * 1.) ;
  float line = smoothstep(.0045, .0015, abs(dist));
  return line * (1. - dash);
}
void main(){
  vec2 p = vUv * vec2(uA, 1.);
  vec4 s = texture(uS, vUv);
  float t = uT * uMove;
  vec2 f = p * 560.;
  // the pressed surface shades itself: a dent is lit from the upper left
  float hx = texture(uS, vUv + vec2(uTexel.x * 2., 0.)).r - texture(uS, vUv - vec2(uTexel.x * 2., 0.)).r;
  float hy = texture(uS, vUv + vec2(0., uTexel.y * 2.)).r - texture(uS, vUv - vec2(0., uTexel.y * 2.)).r;
  float dentLight = clamp(-(hx * -.8 + hy * .6) * 2.2, -1., 1.);
  float press = s.r;
  vec3 col = BASE;
  float bigAmt = uBig;
  float edgeLit = 0.;
  if (bigAmt > 0.) {
    if (uBigKind > 2.5 && uBigKind < 4.5) edgeLit = smoothstep(.2, .0, abs(fract(((p.x / uA) + p.y) * .5 - uBigAge * .9) - .5) - .3) * bigAmt;
    else if (uBigKind > 4.5) edgeLit = bigAmt;
  }
  if (KIND <= 2) {
    // wool felt: a short nap of tiny fibres, a faint weave, a wide soft pool of light
    float fib = fbm(vec2(f.x * .9, f.y * 1.1) + fbm3(f * .08) * 3.);
    float fib2 = vnoise(f * 1.7 + 13.);
    float nap = .84 + .26 * fib + .1 * (fib2 - .5);
    col = mix(BASE, LIGHT, smoothstep(.2, .8, fib) * .45) * nap;
    col *= .96 + .06 * sin(f.x * 1.8) * sin(f.y * 1.8);
    float pool = 1. - smoothstep(.0, 1.1, length((vUv - vec2(.38, .62)) * vec2(.95, 1.2)));
    col = mix(col * .86, col * 1.12 + LIGHT * .05, pool);
    // stitched edge, with a corner diamond
    float st = stitchLine(p, .034, t);
    col = mix(col, ACCENT * (.8 + .3 * fib), st * .85);
    col -= vec3(.05) * smoothstep(.01, .0, abs(min(min(p.x, uA - p.x), min(p.y, 1. - p.y)) - .034 - .006)) * (1. - st);
    for (int i = 0; i < 4; i++) {
      vec2 cn = vec2(i < 2 ? .07 : uA - .07, (i & 1) == 0 ? .1 : .9);
      vec2 q = abs(p - cn);
      col = mix(col, ACCENT * .9, smoothstep(.012, .008, q.x + q.y) * .55 * (1. - smoothstep(.003, .0, abs(q.x + q.y - .008)) * .5));
    }
    if (KIND == 1) {
      // velvet: a satin sheen that follows the light and the dents, deeper shadow in the pile
      float sheen = pow(.5 + .5 * sin(p.x * 2.2 - p.y * 1.4 - t * .25), 5.);
      col = col * (.8 + .25 * fib) + LIGHT * sheen * .3 * (.5 + fib);
    }
    if (KIND == 2) {
      // christmas wool: sparse embroidered snowflakes, snow settling in the weave
      vec2 cg = p / .34; vec2 cid = floor(cg); vec2 ch = hash22(cid + 5.);
      if (ch.x > .72) {
        vec2 q = (fract(cg) - .25 - .5 * ch.yx) * 3.2;
        float a = atan(q.y, q.x), r = length(q);
        float arms = smoothstep(.1, .0, abs(sin(a * 3.) * r) - .02) * smoothstep(1., .5, r);
        float twig = smoothstep(.1, .0, abs(sin(a * 6. + 1.57) * (r - .5)) - .015) * step(.3, r) * step(r, .62);
        col = mix(col, vec3(.96, .97, 1.) * (.85 + .2 * fib), max(arms, twig) * .8);
      }
    }
    // the dents: the nap lies flat and darker, and the edge of a dent catches the light
    col *= 1. - press * .22;
    col += LIGHT * dentLight * .12 * (.5 + .5 * press);
  } else if (KIND == 3) {
    // wood: planks with seams, a flowing grain, a few knots, a varnish with a moving reflection
    float row = floor(p.y * 4.); float plank = hash11(row + 3.);
    vec2 q = vec2(p.x * 4. + plank * 9., p.y * 4.);
    float warp = fbm3(q * vec2(.8, 3.) + plank * 5.) * 2.;
    float grain = fbm(vec2(q.x * .55 + warp * .5, fract(p.y * 4.) * 7. + row * 5.));
    float rings = .5 + .5 * sin((grain * 14. + warp * 3.));
    col = mix(BASE, LIGHT, smoothstep(.25, .75, grain) * .6) * (.82 + .28 * rings);
    float knot = 0.;
    for (int i = 0; i < 3; i++) {
      vec2 kp = vec2(hash11(float(i) * 3.7 + 1.) * uA, (floor(hash11(float(i) * 5.3 + 2.) * 4.) + .5) / 4.);
      vec2 kq = (p - kp) * vec2(1., 3.2) * 9.;
      float kr = length(kq);
      knot = max(knot, smoothstep(2.2, .6, kr));
      col = mix(col, BASE * .55 * (.7 + .5 * sin(kr * 9.)), smoothstep(2.2, .8, kr) * .8);
    }
    float seam = smoothstep(.006, .0, abs(fract(p.y * 4.) - .005) - .002) + smoothstep(.006, .0, abs(fract(p.y * 4.) - .995) - .002);
    col = mix(col, BASE * .25, clamp(seam, 0., 1.) * .8);
    col += LIGHT * .12 * smoothstep(.02, .0, abs(fract(p.y * 4.) - .03) - .004);
    // varnish: a broad reflection that glides, brighter on the grain
    float band = pow(.5 + .5 * sin(p.x * 2.3 + p.y * 3.1 - t * .3), 7.);
    col += vec3(1., .94, .82) * band * (.1 + .12 * rings);
    col *= 1. - press * .16;
    col += vec3(1., .92, .75) * dentLight * .1 * press;
    // a plank-end screw head on every row, a quiet detail at the board's edge
    for (int i = 0; i < 4; i++) {
      vec2 sp = vec2(.04, (float(i) + .5) / 4.);
      float sr = length(p - sp);
      col = mix(col, vec3(.35, .28, .2) * (.8 + .5 * smoothstep(.0, .012, sr)), smoothstep(.0105, .008, sr));
      col = mix(col, vec3(.1), smoothstep(.0012, .0, abs(p.y - sp.y)) * smoothstep(.009, .0, sr) * .8);
    }
  } else if (KIND == 4) {
    // leather: pebbled grain (cells), soft creases, a double seam of thread along the edge, wear that lightens the middle
    vec2 g = f / 6.5; vec2 id = floor(g); float d1 = 1.;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 gg = vec2(float(i), float(j));
      d1 = min(d1, length(gg + hash22(id + gg) - fract(g)));
    }
    float pebble = smoothstep(.15, .6, d1);
    float crease = smoothstep(.022, .0, abs(fbm3(f * .006 + 4.) - .5) - .004);
    col = mix(BASE * .78, LIGHT, pebble * .55 + .1) * (.9 + .15 * fbm(f * .01));
    col *= 1. - crease * .2;
    float wear = smoothstep(.9, .1, length((vUv - .5) * vec2(1.1, 1.))) * fbm(f * .004 + 6.);
    col = mix(col, LIGHT * 1.15, wear * .25);
    float s1 = stitchLine(p, .03, t) , s2 = stitchLine(p, .048, t);
    col = mix(col, ACCENT, max(s1, s2) * .85);
    float sheen = pow(.5 + .5 * sin(p.x * 1.8 + p.y * 2.6 - t * .28), 6.);
    col += vec3(1., .95, .9) * sheen * .1 * (.4 + pebble);
    col *= 1. - press * .2;
    col += LIGHT * dentLight * .16 * press;
  } else {
    // slate: cleaved layers, quartz veins, mica flecks that twinkle
    float layer = fbm(vec2(f.x * .004, f.y * .05) + fbm3(f * .01) * 2.);
    col = mix(BASE * .8, LIGHT, layer * .8) * (.9 + .15 * fbm(f * .05));
    float vein = smoothstep(.012, .0, abs(fbm3(f * .008 + 31.) - .5) - .003);
    col = mix(col, vec3(.55, .58, .62), vein * .32);
    vec2 fg = f / 5.; vec2 fid = floor(fg);
    float fl = step(.965, hash21(fid)) * smoothstep(.35, .0, length(fract(fg) - .5));
    float tw = pow(.5 + .5 * sin(t * (2. + 3. * hash21(fid + 1.)) + hash21(fid) * 30.), 4.);
    col += GLOW * fl * (.35 + .9 * tw);
    col *= 1. - press * .15;
    col += LIGHT * dentLight * .1 * press;
  }
  // Lv.2 air: dust or snow drifting through the light
  float dust = 0.;
  for (int i = 0; i < 12; i++) {
    float id = float(i);
    float spd = KIND == 2 ? .05 : .012;
    vec2 pos = vec2(fract(hash11(id * 2.3) + t * (.008 + .012 * hash11(id) ) + sin(t * .2 + id) * .01) * uA, fract(hash11(id * 4.7) + (KIND == 2 ? -t * spd : sin(t * .1 + id) * .03)));
    dust += smoothstep(.006, .0, length(p - pos)) * (.4 + .6 * sin(t * 1.5 + id));
  }
  col += (KIND == 2 ? vec3(1.) : LIGHT) * dust * (KIND == 2 ? .7 : .35);
  // glints / ripples from the dice (Lv.3) and the big moments
  col += GLOW * s.g * (KIND >= 3 ? .45 : .3);
  if (uBig > 0.) {
    float k = uBig;
    if (uBigKind < 2.5) col += GLOW * smoothstep(.2, .0, abs(p.x - (uBigAge * (uA + .6) * .6 - .2))) * k * .3;
    float edge = min(min(p.x, uA - p.x), min(p.y, 1. - p.y));
    col += GLOW * edgeLit * smoothstep(.09, .0, edge) * .6;
    if (uBigKind > 4.5) { float r = length(p - vec2(uA * .5, .5)); col += GLOW * smoothstep(.12, .0, abs(r - uBigAge * .8)) * k * .35; }
  }
  vec2 vq = (vUv - .5) * vec2(1.1, 1.);
  col *= 1. - smoothstep(.45, 1., length(vq)) * .3;
  o = vec4(max(col, 0.), 1.);
}`;

export const materialScene = (m: MaterialLook) => new SimScene(m.id, UPDATE, draw(m), (rt, sp) => {
  for (const im of rt.input.takeImpacts()) sp.add(im.x, im.y, 0.06 + 0.035 * im.s, im.kind === "land" ? 0.5 + 0.5 * im.s : 0.2 + 0.3 * im.s, im.kind === "land" ? 0.7 : 0, im.s * 0.5);
  for (const d of rt.input.dice.values()) {
    if (d.resting) sp.addRim(d.x, d.y, d.id, 0.06, 0.55);
    else if (d.speed > 0.25) sp.add(d.x, d.y, 0.045, 0.18, 0, Math.min(0.55, d.speed * 0.07));
  }
});

export const MATERIALS: MaterialLook[] = [
  { id: "board.felt", kind: "felt", base: "#1f4a36", light: "#4f8a68", accent: "#d9c58a", glow: "#b7f0cf" },
  { id: "board.felt_blue", kind: "felt", base: "#1d3a5c", light: "#4a7ab0", accent: "#e0d2a0", glow: "#bcd8ff" },
  { id: "board.felt_purple", kind: "felt", base: "#3d2459", light: "#7a55a6", accent: "#e8c9ee", glow: "#e2c8ff" },
  { id: "board.felt_red", kind: "felt", base: "#6a1f26", light: "#b04a54", accent: "#f0d8b0", glow: "#ffc9c0" },
  { id: "board.felt_sand", kind: "felt", base: "#9a8460", light: "#cdb98e", accent: "#5a4630", glow: "#fff1cf" },
  { id: "board.navy", kind: "velvet", base: "#122443", light: "#3a5d96", accent: "#d6b45a", glow: "#a9c6ff" },
  { id: "board.christmas", kind: "wool", base: "#7a1620", light: "#b8404a", accent: "#2f7a45", glow: "#ffe9b0" },
  { id: "board.wood_oak", kind: "wood", base: "#8a5a2a", light: "#c9954f", accent: "#3a2410", glow: "#ffe2a8" },
  { id: "board.wood_walnut", kind: "wood", base: "#3d2316", light: "#7a4a2c", accent: "#1c0f08", glow: "#ffcf9a" },
  { id: "board.leather_brown", kind: "leather", base: "#5a3320", light: "#9a6540", accent: "#e6c898", glow: "#ffd9ac" },
  { id: "board.leather_black", kind: "leather", base: "#16161a", light: "#46464e", accent: "#b9b1a0", glow: "#d6d8ff" },
];
