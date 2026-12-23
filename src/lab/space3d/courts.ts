import * as THREE from "three";
import { DICE_GLSL } from "./base/composite";
import { trayDie } from "./tray";
import heavenPcLit from "./assets/courts/heaven_pc_lit.webp";
import heavenPcAux from "./assets/courts/heaven_pc_aux.webp";
import heavenPcShade from "./assets/courts/heaven_pc_shade.webp";
import heavenPcAngel from "./assets/courts/heaven_pc_angel.webp";
import heavenMidLit from "./assets/courts/heaven_mid_lit.webp";
import heavenMidAux from "./assets/courts/heaven_mid_aux.webp";
import heavenMidShade from "./assets/courts/heaven_mid_shade.webp";
import heavenMidAngel from "./assets/courts/heaven_mid_angel.webp";
import heavenPhLit from "./assets/courts/heaven_ph_lit.webp";
import heavenPhAux from "./assets/courts/heaven_ph_aux.webp";
import heavenPhShade from "./assets/courts/heaven_ph_shade.webp";
import heavenPhAngel from "./assets/courts/heaven_ph_angel.webp";
import doorPcLit from "./assets/courts/door_pc_lit.webp";
import doorPcAux from "./assets/courts/door_pc_aux.webp";
import doorPcShade from "./assets/courts/door_pc_shade.webp";
import doorPcAngel from "./assets/courts/door_pc_angel.webp";
import doorMidLit from "./assets/courts/door_mid_lit.webp";
import doorMidAux from "./assets/courts/door_mid_aux.webp";
import doorMidShade from "./assets/courts/door_mid_shade.webp";
import doorMidAngel from "./assets/courts/door_mid_angel.webp";
import doorPhLit from "./assets/courts/door_ph_lit.webp";
import doorPhAux from "./assets/courts/door_ph_aux.webp";
import doorPhShade from "./assets/courts/door_ph_shade.webp";
import clouds from "./assets/courts/clouds.webp";
import cloudDeck from "./assets/courts/cloud_deck.webp";
import hellPcLit from "./assets/courts/hell_pc_lit.webp";
import hellPcAux from "./assets/courts/hell_pc_aux.webp";
import hellPcShade from "./assets/courts/hell_pc_shade.webp";
import hellMidLit from "./assets/courts/hell_mid_lit.webp";
import hellMidAux from "./assets/courts/hell_mid_aux.webp";
import hellMidShade from "./assets/courts/hell_mid_shade.webp";
import hellPhLit from "./assets/courts/hell_ph_lit.webp";
import hellPhAux from "./assets/courts/hell_ph_aux.webp";
import hellPhShade from "./assets/courts/hell_ph_shade.webp";

/**
 * SPACE-3D-1, layout C (lab only): heaven is the marble court of a temple in the sky, hell the black ward of a citadel over a sea of lava. Both are seen from above at a slight slant,
 * so the dice rest on real floor and everything tall stands where dice never stop.
 *
 * The buildings are baked in Blender from the game camera (scripts/art3d/celestial/heaven_court.py, hell_keep.py) in separate lights, each of them alone, plus masks:
 *   lit  sun and sky, alpha = where the open sky or the lava shows
 *   angel  heaven: the angels alone, so they can move over the court and the clouds behind them
 *   aux  heaven: gate light. hell: moon light, lava and window light, burning surfaces
 *   shade  the blurred outline of all that stands above the clouds or the lava, a thumbnail
 * The clouds are one seamless tile (cloud_tile.py) laid over itself at two depths; its channels hold sunlight, skylight, height and opacity.
 * Everything that moves is computed live over them: clouds and their shadows, the breathing light of the gate, the angels' wings and robes; lava, the heat that runs round the ring, embers, smoke.
 */
export type CourtTheme = "heaven" | "door" | "hell";
type Shape = "pc" | "mid" | "phone";
type Bake = { lit: string; aux: string; shade: string; angel?: string };
const BAKES: Record<CourtTheme, Record<Shape, Bake>> = {
  heaven: { pc: { lit: heavenPcLit, aux: heavenPcAux, shade: heavenPcShade, angel: heavenPcAngel }, mid: { lit: heavenMidLit, aux: heavenMidAux, shade: heavenMidShade, angel: heavenMidAngel }, phone: { lit: heavenPhLit, aux: heavenPhAux, shade: heavenPhShade, angel: heavenPhAngel } },
  door: { pc: { lit: doorPcLit, aux: doorPcAux, shade: doorPcShade, angel: doorPcAngel }, mid: { lit: doorMidLit, aux: doorMidAux, shade: doorMidShade, angel: doorMidAngel }, phone: { lit: doorPhLit, aux: doorPhAux, shade: doorPhShade } },
  hell: { pc: { lit: hellPcLit, aux: hellPcAux, shade: hellPcShade }, mid: { lit: hellMidLit, aux: hellMidAux, shade: hellMidShade }, phone: { lit: hellPhLit, aux: hellPhAux, shade: hellPhShade } },
};
/** The trays the pictures were laid out for: aspect of the picture and tray height in dice. */
const SHAPES: Record<Shape, { aspect: number; th: number }> = { pc: { aspect: 1920 / 600, th: 300 / 52 }, mid: { aspect: 1280 / 760, th: 650 / 112 }, phone: { aspect: 720 / 760, th: 380 / 58 } };
const TILT: Record<CourtTheme, number> = { heaven: 18, door: 18, hell: 23 };
/** Centre (z) and radius of the emblem on the floor, as in the Blender scenes. */
const EMBLEM: Record<CourtTheme, Record<Shape, [number, number]>> = { heaven: { pc: [-0.75, 1.9], mid: [-1.35, 1.75], phone: [-1.35, 1.75] }, door: { pc: [-0.35, 5.35], mid: [-1.74, 3.3], phone: [-1.97, 3.77] }, hell: { pc: [-0.8, 1.95], mid: [-1.45, 1.85], phone: [-1.7, 1.85] } };
export type CourtLook = { gain: number; gate: number; sky: number; heat: number };
const LOOK: Record<CourtTheme, CourtLook> = { heaven: { gain: 0.52, gate: 0.58, sky: 0.8, heat: 0 }, door: { gain: 0.5, gate: 0.85, sky: 0.8, heat: 0 }, hell: { gain: 1.0, gate: 0.85, sky: 1.0, heat: 1.0 } };

const f = (n: number) => n.toFixed(5);
const v3 = (v: THREE.Vector3) => `vec3(${f(v.x)}, ${f(v.y)}, ${f(v.z)})`;

/** Contact line plus the shadow a low key light throws: the die's outline drawn out along the light's way over the floor. */
const floorGlsl = (dir: [number, number], tint: string, k: number, glow: string, wave: string, seam = "") => DICE_GLSL + /* glsl */ `
float thrown(vec2 p){ float s = 1.;
  for (int i = 0; i < 6; i++){ vec4 d = uDice[i]; if (d.z > 8.) continue; vec2 o = p - d.xy; if (dot(o, o) > 12.) continue; vec2 L = vec2(${f(dir[0])}, ${f(dir[1])}); float up = d.z;
    float e = 9.; for (int j = 0; j < 4; j++) e = min(e, dieEdge(o - L * (up + float(j) * .26), uAxA[i], uAxB[i]) - .01 * float(j));
    float far = clamp(dot(o, normalize(L)) * .5, 0., 1.), w = .035 + .10 * far + up * .3; s *= 1. - ${f(k)} / (1. + up * 1.2) * (1. - smoothstep(-w, w, e));
    float g = dieEdge(o, uAxA[i], uAxB[i]); s *= 1. - .62 * (1. - smoothstep(-.02, .10, g)) * max(0., 1. - up * 2.5); } return s; }
vec3 shadeFloor(vec2 p){
  vec3 rp = ripple(p); float ground = clamp(texture2D(uTex, clamp(vUv, .001, .999)).a, 0., 1.);
  vec3 s = scene(vUv + rp.xy * .012 * ground); float sh = thrown(p);
  s *= mix(vec3(1.), mix(${tint}, vec3(1.), sh), ground);
  ${seam}
  return s + (diceGlow(p, ${glow}) * .5 + rp.z * ${wave}) * ground;
}`;
const HEAVEN_FLOOR = floorGlsl([0.32, 0.66], "vec3(.27, .27, .50)", 0.62, "vec3(1.2, .85, .45)", "vec3(1.3, .95, .5)",
    "for (int i = 0; i < 6; i++){ vec4 d = uDice[i]; if (d.z > .6) continue; float g = dieEdge(p - d.xy, uAxA[i], uAxB[i]); s *= mix(vec3(1.), vec3(.12, .092, .085), (1. - smoothstep(.015, .10, g)) * ground * (1. - d.z / .6)); }");
const FLOORS: Record<CourtTheme, string> = {
  heaven: HEAVEN_FLOOR,
  door: floorGlsl([0.27, 0.54], "vec3(.25, .21, .34)", 0.66, "vec3(1.2, .85, .45)", "vec3(1.3, .95, .5)",          // pale polished stone: a tight dark line where a die stands, its shadow close to its body
    "for (int i = 0; i < 6; i++){ vec4 d = uDice[i]; if (d.z > .6) continue; float g = dieEdge(p - d.xy, uAxA[i], uAxB[i]), k = ground * (1. - d.z / .6); s *= mix(vec3(1.), vec3(.10, .065, .055), (1. - smoothstep(.02, .11, g)) * k) * mix(vec3(1.), vec3(.55, .47, .46), (1. - smoothstep(.04, .34, g)) * k); }"),
  hell: floorGlsl([0.5, 0.52], "vec3(.10, .05, .06)", 0.6, "vec3(1.4, .45, .12)", "vec3(1.6, .6, .2)",
    "for (int i = 0; i < 6; i++){ vec4 d = uDice[i]; if (d.z > .6) continue; float g = dieEdge(p - d.xy, uAxA[i], uAxB[i]); s *= mix(vec3(1.), vec3(.05, .03, .03), (1. - smoothstep(.01, .13, g)) * ground * (1. - d.z / .6)); }"),
};
/** The altar's dark stone: the dice stand in a hard black line, with a soft shadow close round them and the long one away from the light. */
const ALTAR_FLOOR = floorGlsl([0.42, 0.5], "vec3(.09, .07, .085)", 0.86, "vec3(1.4, .45, .12)", "vec3(1.6, .6, .2)",
  "for (int i = 0; i < 6; i++){ vec4 d = uDice[i]; if (d.z > .6) continue; float g = dieEdge(p - d.xy, uAxA[i], uAxB[i]), k = ground * (1. - d.z / .6); s *= mix(vec3(1.), vec3(.03, .02, .02), (1. - smoothstep(.015, .10, g)) * k) * mix(vec3(1.), vec3(.42, .38, .40), (1. - smoothstep(.03, .36, g)) * k); }");

const COMMON = /* glsl */ `
float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), u = fract(p); u = u*u*(3.-2.*u); return mix(mix(hh(i), hh(i+vec2(1,0)), u.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + 11.; a *= .5; } return s; }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }`;

/** Where the angels fly, as in heaven_court.py: shoulders (x, y, z), turn, scale. */
type Angel = { at: [number, number, number]; turn: number; scale: number };
/** The lying door: where its wings grow out of the frame. One on each side: at the flanks in a wide tray, at the lower left and right otherwise. */
const HINGES: Record<Shape, Angel[]> = {
  pc: [{ at: [-5.95, 0, -0.15], turn: 0, scale: 1 }, { at: [5.95, 0, -0.15], turn: 0, scale: 1 }],
  mid: [{ at: [-1.9, 0, 1.79], turn: 0, scale: 1 }, { at: [1.9, 0, 1.79], turn: 0, scale: 1 }], phone: [{ at: [-0.94, 0, 2], turn: 0, scale: 1 }, { at: [0.94, 0, 2], turn: 0, scale: 1 }],
};
/** The frame of the door, seen from a hinge: the middle of its circle (toward the door, toward the feet) and its outer radius. */
const FRAME: Record<Shape, [number, number, number]> = { pc: [-5.95, -0.2, 5.9], mid: [-1.9, -9.23, 9.42], phone: [-0.94, -4.9, 5.12] };
/** Where cloud laps over the lower edge of the frame: the place on the tile (left half), how many dice one tile spans, the place for the right half. */
const LAPS: Record<Shape, [number, number, number, number, number]> = { pc: [0.50, 0.29, 15, 0.44, 0.647], mid: [0.15, 0.363, 12, 0.15, 0.363], phone: [0.14, 0.42, 9.5, 0.14, 0.42] };
const ANGELS: Record<Shape, Angel[]> = {
  pc: [{ at: [-7.46, 0.85, 0.42], turn: -0.1, scale: 0.71 }, { at: [7.52, 0.95, 0.26], turn: 0.14, scale: 0.74 }],
  mid: [{ at: [0, 0.75, 1.96], turn: 0.1, scale: 0.69 }], phone: [{ at: [0, 0.75, 2.16], turn: 0.1, scale: 0.76 }],
};

/** The figures that move on their own layer: two angels, or the wings of the door. */
const WINGS = (door: boolean) => /* glsl */ `
// How far a point of an angel has moved. l: its place on the figure, x to the side and y toward the feet, 0 between the shoulders; t: the beat.
${door ? `float side = 0.;                                                                // which wing: -1 left, 1 right
vec2 sway(vec2 l, float t){                                                    // the wings alone: held fast along the frame they grow from, the long feathers follow late
  float ax = side * l.x, r = length(l), out_ = length(vec2(ax, l.y) - FC.xy) - FC.z, wing = FC.z > 5.5 && FC.x < -5. ? smoothstep(.05, 1.7, out_) : smoothstep(.45, 1.9, r), turn = .110 * sin(t - r * .62) + .016 * sin(t * 2. - r * 1.1);
  vec2 d = vec2(side * l.y, -ax) * turn * wing; d.x -= side * ax * .022 * cos(t - r * .50) * wing; d += vec2(.012, .018) * sin(l.x * 5. + l.y * 4. - t * 2.6) * smoothstep(1.4, 3.4, r) * wing; return d; }` : `vec2 sway(vec2 l, float t){
  float ax = abs(l.x), sx = l.x < 0. ? -1. : 1., wing = smoothstep(.16, .75, ax) * (1. - smoothstep(.45, .95, l.y - .25 * ax)); vec2 d = vec2(0.), r = vec2(ax - .16, l.y);
  float turn = .078 * sin(t - ax * .62) + .018 * sin(t * 2. - ax * 1.4); d += vec2(sx * r.y, -r.x) * turn * wing; d.x -= sx * r.x * .030 * cos(t - ax * .62) * wing;                    // the wings beat from the shoulder, the tips follow late
  float hair = smoothstep(-.60, -.05, l.y) * (1. - smoothstep(.25, .50, l.y)) * (1. - smoothstep(.12, .34, ax)); d.x += .045 * sin(t * 1.3 - l.y * 4. - .8) * hair;
  float robe = smoothstep(.75, 2.7, l.y) * (1. - wing), side = smoothstep(.45, 1.3, ax) * smoothstep(.6, 1.1, l.y);
  d += vec2(.20 * sin(t * .9 - l.y * 1.5 - .5), .07 * sin(t * 1.1 - l.x * 2.2)) * robe + vec2(.035, .015) * sin(l.y * 6.5 + l.x * 2. - t * 2.3) * robe + vec2(.09, .06) * sin(t * 1.25 - l.y * 2.2) * side;   // robe, sash and hem trail behind
  d.y += .045 * sin(t - 1.2); return d; }`}
vec4 angels(vec2 uv){ vec4 c = vec4(0.);
  for (int i = 0; i < NA; i++){ vec2 q = uv - uAt[i].xy, l = vec2(dot(uInv[i].xy, q), dot(uInv[i].zw, q)); if (abs(l.x) > 4.6 || abs(l.y) > 4.4) continue;
    ${door ? "side = i == 0 ? -1. : 1.; if (side * (uv.x - .5) < 0.) continue;" : ""} vec2 d = sway(l, uT * 1.75 + float(i) * 1.9); d = sway(l - d, uT * 1.75 + float(i) * 1.9); vec2 w = uv - uFwd[i].xy * d.x - uFwd[i].zw * d.y; ${door ? "if (RIM < 5.) w = .5 + (w - .5) / 1.2; " : ""}c = w.y < .001 ? vec4(0.) : texture2D(uAngel, w); }
  return c; }`;

/** Heaven: the finished picture from its lights. G: place on the floor, S: place on the cloud sea far below. */
const heavenGlsl = (door: boolean, gate: boolean) => /* glsl */ `
${gate ? "" : WINGS(door)}
${door ? `vec3 heap(vec4 t){ float a = smoothstep(.08, .58, t.r), b = smoothstep(.48, 1., t.r); a = max(a, (1. - smoothstep(.25, .80, t.a)) * smoothstep(.15, .50, t.r) * .9);                    // thin edges let the sun through
  return mix(mix(vec3(.085, .092, .265), vec3(.31, .245, .33), a), vec3(.78, .56, .32), b) * (.25 + .85 * t.g); }` : ""}
vec3 puff(vec4 t, vec3 warm, vec3 cool){ float s = smoothstep(.30, .84, t.r); return cool * (.30 + .85 * t.g) * (.75 + .5 * t.b) + warm * s * (.80 + .35 * t.b); }
vec3 court(vec2 uv, vec2 G, vec2 S, out float ground){
  vec4 key = texture2D(uLit, uv); ground = key.a; vec3 lit = lin(key.rgb) * GAIN;
  float cs = ${gate ? "smoothstep(.40, .56, fbm(G * .26 + vec2(uT * .30, uT * .10)))" : "smoothstep(.40, .64, fbm(G * .20 + vec2(uT * .34, uT * .12)))"}; lit *= mix(vec3(1.08, 1.05, 1.), ${gate ? "vec3(.56, .50, .66)" : "vec3(.62, .60, .78)"}, cs * .80);          // the shadows of clouds pass over the court
  // the gate's light: breathes, and broad rays turn slowly through it
  float breath = ${door ? "1. + .34 * sin(uT * 1.05) + .05 * sin(uT * 2.6 + 1.)" : "1. + .20 * sin(uT * 1.25) + .07 * sin(uT * 2.9 + 1.)"} + uE * .8; ${door ? "vec2 D = normalize(G - vec2(0., EZ) + 1e-4); float an = D.x; float ray = mix(.5, vn(D * 5. + uT * .25) * .6 + vn(D * 13. - uT * .35) * .4, smoothstep(.8, 2.6, length(G - vec2(0., EZ))));" : "vec2 D = G - vec2(0., -13.); float an = D.x / D.y; float ray = vn(vec2(an * 13. + uT * .22, 1.)) * .6 + vn(vec2(an * 31. - uT * .30, 7.)) * .4;"}
  float gate = pow(texture2D(uAux, uv).r, 2.2); ${door ? "lit *= vec3(.87, .84, .80) * (1. - vec3(.50, .56, .58) * smoothstep(.0, .75, texture2D(uAux, uv).b));                    // the wings darken the stone they rest on\n  " : ""}lit += lit / max(max(lit.r, lit.g), .25) * gate * vec3(1.18, .70, .27) * GATE * breath * (.62 + .85 * smoothstep(.25, .8, ray));
  ${door ? "lit += vec3(1.45, .66, .26) * smoothstep(.0, .5, texture2D(uAux, uv).g) * breath * breath * (.8 + .35 * vn(vec2(G.y * 1.3 - uT * .8, 2.)));                    // the light itself, standing in the seam and round the leaves" : ""}
${door ? `  // the sky: cumulus with a sunlit, a middle and a violet side; a near deck, large and sharp, over a far one, small and hazy
  vec2 near = vec2(S.x, -S.y) / 31. + vec2(uT * .030, uT * .006), away = vec2(S.x, -S.y) / 14. + vec2(uT * .014 + .37, uT * .003 + .21);
  vec4 hi = texture2D(uClouds, near), lo = texture2D(uClouds, away, 2.2); float under = texture2D(uClouds, near + vec2(-.030, .038), 2.).a, over = smoothstep(.03, .42, texture2D(uShade, uv).r); hi.a *= 1. - .65 * over;                    // behind the wings mostly deep sky
  vec3 deep = mix(vec3(.070, .105, .255), vec3(.165, .155, .310), smoothstep(.30, .75, fbm(S * .07 + 3. + uT * .02)));
  vec3 sky = mix(mix(deep, heap(lo) * .42 + deep * .50, lo.a * .70) * (1. - .45 * under), heap(hi), hi.a);
  float gloom = smoothstep(.04, .85, texture2D(uShade, uv + vec2(-.045, .115)).r); sky *= SKY * mix(vec3(1.), vec3(.26, .25, .46), gloom);           // the door and the wings throw a broad soft shadow far down
  vec3 c = mix(sky, lit, key.a);
  // some of it stands close and laps over the lower edge of the frame
  float out_ = length(G - vec2(0., CZ)) - RF; vec2 at = vec2(G.x, -G.y) / LAP.z + (G.x < 0. ? LAP.xy : LAP2) + vec2(RIM < 5. ? ${gate ? ".115" : ".085"} * sin(uT * .48 - 2.) : .012 * sin(uT * .22), .006 * sin(uT * .31)); vec4 lap = texture2D(uClouds, at); lap.a *= smoothstep(.12, .34, texture2D(uClouds, at, 5.).a);                    // no crumbs on the stone
  lap.a *= smoothstep(-.18, .02, out_ + (lap.b - .30) * .9) * smoothstep(1.1, 1.5, G.y); lap.rg *= 1. - .25 * smoothstep(.3, -.3, out_);
  ${gate ? "lap.a *= smoothstep(-.06, -.01, at.x) * smoothstep(.41, .36, at.x);                    // one cloud below the seam; the right side stays open sky\n  vec2 af = vec2(G.x, -G.y) / 11. + vec2(.409 + .050 * sin(uT * .45 - 1.9), .775 + .006 * sin(uT * .37)); vec4 fold = texture2D(uClouds, af); vec3 lump = heap(fold); fold.a *= smoothstep(-.62, -.20, out_ + (fold.b - .30) * .9) * smoothstep(.343, .333, af.x);                    // a large one folds over the lower left of the frame, and shades the stone beside it\n  float by = texture2D(uClouds, af + vec2(-.022, .020), 3.).a * smoothstep(.40, .33, af.x) * smoothstep(-.9, -.3, out_); c *= mix(vec3(1.), vec3(.50, .43, .58), by * key.a);\n  " : ""}c = mix(c, heap(lap) * SKY * 1.05, lap.a); ground *= 1. - lap.a;${gate ? " c = mix(c, lump * SKY * 1.05, fold.a); ground *= 1. - fold.a; lap.r = mix(lap.r, fold.r, fold.a); lap.a = max(lap.a, fold.a);" : ""}
${gate ? "  // the light of the seam leaks out under the rim and warms the cloud below it, in the shadow the door throws\n  float low = max(lap.a, (1. - key.a) * hi.a * .7), hang = G.y - (CZ + sqrt(max(RF * RF - G.x * G.x, 0.))); c *= mix(1., .50 + .50 * smoothstep(.1, 1.3, hang), (1. - key.a) * (1. - lap.a)); c += vec3(1.15, .62, .22) * exp(-G.x * G.x * .75) * exp(-max(hang, 0.) * 1.5) * low * (.35 + .65 * lap.r) * breath * .85;\n" : ""}` : `  // the sky: two decks of cumulus drift at their own pace over the deep blue, the upper one shading the lower
  vec2 cu = (vec2(vn(S * .22 + uT * .13), vn(S * .22 + 9. - uT * .11)) - .5) * .020, un = S / 25. + vec2(uT * .034, uT * .010) + cu, uf = S / 17. + vec2(uT * .017 + .37, uT * .004 + .21) - cu * .6;
  vec4 hi = texture2D(uClouds, un), lo = texture2D(uClouds, uf); float under = texture2D(uClouds, un + vec2(-.028, -.036)).a;
  float veil = smoothstep(.03, .42, texture2D(uShade, uv).r); hi.a *= 1. - .80 * veil; lo.a *= 1. - .45 * veil;                     // the clouds thin out behind whatever flies, so white wings stand on deep sky
  vec3 deep = mix(vec3(.040, .075, .27), vec3(.17, .15, .33), smoothstep(.30, .75, fbm(S * .07 + 3. + uT * .02)));
  vec3 far = mix(deep, puff(lo, vec3(.56, .33, .17), vec3(.19, .17, .37)), lo.a * .72) * (1. - .42 * under);
  vec3 sky = mix(far, puff(hi, vec3(1.50, .88, .30), vec3(.25, .165, .33)), hi.a);
  sky *= SKY * mix(vec3(1.), vec3(.42, .36, .56), smoothstep(.05, .90, texture2D(uShade, uv + vec2(-.030, .075)).r));                     // whatever flies above throws a soft shadow far down on them
  vec3 c = mix(sky, lit, key.a);
`}  // shafts of sun between the clouds sweep slowly over court and sky
  float sx = G.x * .86 - G.y * .50, sh = pow(vn(vec2(sx * .55 - uT * .30, 2.)) * .65 + vn(vec2(sx * 1.5 - uT * .42, 5.)) * .35, 3.); c += c * vec3(1.25, .82, .38) * sh * 2.0 * (1. - cs * .7) + vec3(1., .66, .30) * sh * .10;
  ${gate ? "" : "vec4 fig = angels(uv); ground *= 1. - fig.a; c = mix(c, lin(fig.rgb) * GAIN * 1.40 * mix(vec3(1.), vec3(1.25, 1.10, .85), sh * 1.6 + uE * .3), fig.a);"}
  c += vec3(1., .66, .32) * .075 * ${door ? "(1.4 * exp(-abs(G.x) * 1.1) + 5. * exp(-abs(G.x) * 5.5)) * smoothstep(ER + 1., ER - .5, length(G - vec2(0., EZ))) * breath" + (gate ? " * key.a * smoothstep(.0, -.5, out_)" : "") : "smoothstep(.42, .85, vn(vec2(an * 6. + uT * .10, 3.))) * smoothstep(1.1, -.2, 1. - uv.y)"};           // air lit by the gate
  return max(c, 0.);
}`;

/** Hell: the floor's heat, the lava and the smoke are live; the stone is baked. */
const HELL = /* glsl */ `
vec3 ramp(float t){ vec3 c = mix(vec3(.012, .0016, .0008), vec3(.26, .014, .002), smoothstep(0., .42, t)); c = mix(c, vec3(1.5, .15, .010), smoothstep(.36, .74, t)); return mix(c, vec3(3.1, .95, .14), smoothstep(.80, 1.12, t)); }
float rid(vec2 p){ return 1. - abs(2. * vn(p) - 1.); }
vec2 h2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float plates(vec2 p){                                                           // distance to the nearest joint between rafts of crust
  vec2 n = floor(p), g = fract(p), mr = vec2(0.); float md = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec2 o = vec2(float(i), float(j)), r = o + h2(n + o) * .9 - g; float d = dot(r, r); if (d < md){ md = d; mr = r; } }
  md = 8.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec2 o = vec2(float(i), float(j)), r = o + h2(n + o) * .9 - g; if (dot(mr - r, mr - r) > 1e-4) md = min(md, dot(.5 * (mr + r), normalize(r - mr))); }
  return md; }
vec3 lavaSea(vec2 p){                                                           // black rafts drift on the melt, which shows only in the joints; here and there a joint opens into a slow stream
  vec2 dr = vec2(uT * .06, uT * .19), q = p * .34 + (RIM < 5. ? vec2(2.3, 1.1) : dr), w = vec2(fbm(q * 1.7), fbm(q * 1.7 + 5.)) - .5; float open = smoothstep(.50, .74, fbm(q * .45 + 20.));
  float d = plates(q + w * 1.1), d2 = plates(q * 2.7 + w * 2.6 + 9.), grit = fbm(q * 9. + w * 3.), wd = mix(.018, .13, open);
  float t = smoothstep(wd * 2.4, 0., d + (grit - .5) * .09) * (.62 + .34 * open) + exp(-d * 9.) * (.22 + .16 * open) + smoothstep(.07, 0., d2) * .26 * (.4 + open) + (grit - .5) * .16;
  t *= RIM < 5. ? .42 + .98 * smoothstep(.30, .68, fbm(q * 1.2 - uT * vec2(.62, .18))) : .86 + .2 * sin(uT * .9 + q.x * 2.);          // in the narrow strip of a tall tray the joints keep their places and bright masses of melt run along them, all one way
  return ramp(t) + vec3(.050, .020, .016) * smoothstep(.42, .75, grit) * smoothstep(.02, .2, d); }
vec3 river(vec2 p){                                                             // under a phone's altar a river of melt runs from left to right between cooled banks: rafts of black crust with hard edges, and the melt shows only in the gaps between them
  vec2 w = vec2(fbm(p * .55), fbm(p * .55 + 7.)) - .5; float mid = p.y - (.55 + .15 * p.x + .8 * sin(p.x * .55 + 1.2)) + w.x * 1.6, bank = smoothstep(1.6, .4, abs(mid));
  vec2 q = (p - vec2(1., .22) * uT * 1.1) * .95, u = vec2(fbm(q * 1.3), fbm(q * 1.3 + 5.)) - .5, v = q + u * .9; float grit = fbm(q * 7. + u * 3.), fine = fbm(q * 19.), open = smoothstep(.36, .66, fbm(q * .5 + 20.));
  float d = plates(v) + (grit - .5) * .09 + (fine - .5) * .035, wd = mix(.035, .105, open) * mix(.55, 1., bank), crust = smoothstep(wd, wd + .022, d), heart = clamp(1. - d / wd, 0., 1.);
  float d2 = plates(v * 2.6 + 9.) + (grit - .5) * .10, vein = smoothstep(.035, 0., d2) * smoothstep(.45, .02, d) * (.25 + .30 * bank);
  vec3 melt = ramp(mix(.34, .46, bank) + .36 * pow(heart, 1.6) * mix(.6, 1., bank) + (grit - .5) * .16);
  vec3 rock = vec3(.030, .017, .016) * (.35 + 1.7 * smoothstep(.30, .75, grit)) + vec3(.06, .02, .012) * smoothstep(wd + .07, wd + .02, d) * bank + ramp(vein + .16 * exp(-(d - wd) * 14.) * bank);      // the rafts: rough and nearly black, a little heat in their finest cracks and along their rims
  return mix(melt, rock, crust); }
vec3 court(vec2 uv, vec2 G, vec2 S, out float ground){
  if (RIM < 5. && !ALTAR){ float hang = max(1. - G.x * G.x / 1.7, 0.) * smoothstep(2.25, 2.55, G.y) * smoothstep(3.7, 3.3, G.y); uv += vec2(sin(uT * 1.05) * .009, sin(uT * 1.7 + 1.) * .013) * hang; }      // the chain between the towers swings
  vec4 key = texture2D(uLit, uv); vec3 m = texture2D(uAux, uv).rgb; ground = key.a; vec2 d = G - vec2(0., EZ); float r = length(d);
  float breath = 1. + .14 * sin(uT * 1.1) + uE * .7; float deep = clamp((m.b - .275) / .275, 0., 1.); float ra = length(G - vec2(0., AC)); bool floorArea = ALTAR ? ra < AR : G.y < RIM && abs(G.x) < HX;
  vec3 lit = lin(key.rgb) * GAIN; float gate = pow(m.r, 2.2), heat = pow(m.g, 2.2); if (ALTAR && !floorArea) heat *= mix(.10, 3., smoothstep(.2, 1., deep)) * (.5 + fbm(G * vec2(6., 3.)));                                 // the altar's flank: nearly black under its kerb, glowing toward the melt
  else if (RIM < 5. && !floorArea) heat *= mix(.22, 1.45, smoothstep(RIM + .28, RIM + .92, G.y));      // the melt's glow climbs the wall and dies before its crown
 
  // the heat runs round the ring: one long bright front, and slow uneven patches
  if (ALTAR) gate *= .20 + 1.9 * exp(-abs(r - ER) * 2.2);                                                                                   // one ring of fire on cold stone: its light falls off fast
  vec2 u = d / max(r, .01); float front = pow(.5 + .5 * dot(u, vec2(cos(uT * .75), sin(uT * .75))), 3.), patchy = fbm(u * 2.4 + vec2(uT * .10, 4.)), run = .42 + .95 * front + .75 * (patchy - .4);
  float inRing = smoothstep(.34, .15, abs(r - ER));
  float fire = ALTAR ? smoothstep(.36, .72, m.b) * step(ra, AR - .3) : smoothstep(.25, .75, m.b);
  if (ALTAR) lit *= vec3(.95, .94, 1.); else if (floorArea) lit *= vec3(.92, .80, .80) * mix(vec3(1.), vec3(.80, .42, .38), smoothstep(.02, .40, gate));                                  // under the ring's light the stone turns deep red, not pink
  lit += gate * vec3(.95, .060, .014) * GATE * (floorArea ? .78 : 1.) * breath * (.7 + .5 * run * exp(-abs(r - ER) * .8));
  float flick = .82 + .18 * sin(uT * 3.1 + floor(S.x * .7) * 2.) * sin(uT * 1.7 + S.y);
  lit += heat * (1. - fire) * (floorArea ? ALTAR ? .8 : 1. - smoothstep(.02, .20, m.b) : .72) * mix(vec3(1.05, .12, .022), vec3(1., .20, .03), .3) * HEAT * mix(flick, breath * run * 1.5, step(r, ER + 1.6));
  // burning surfaces: the ring wears a cooling crust at its edges, joints glow by how near the ring's heat is, windows flicker
  float e = 1. - abs(r - ER) / .19, cr = fbm(u * 9. + vec2(r * 6., uT * .16)), cr2 = rid(u * 11. + vec2(uT * .10, r * 5.)), ring; if (ALTAR){ float a = uT * .22; vec2 v = mat2(cos(a), -sin(a), sin(a), cos(a)) * d; cr = .5 * fbm(v * 3.4 + 3. * vn(v * 1.1)) + .5 * fbm(v * 9. + 4. * fbm(v * 2.)) + .02; cr2 = rid(v * 3.1 + fbm(v * 5.) * 1.2 + 7.); }                  // clots of crust of every size ride round the ring
  ring = clamp(e * 1.25 - .15 + (cr - .5) * 1.3 - pow(1. - cr2, 3.) * .25, 0., 1.) * (.50 + .55 * run);
  vec3 burn = inRing > .5 && e > -.15 ? ramp(ring * 1.02 + .06) : vec3(0.);
  float rad = r - ER, pulse = pow(.5 + .5 * sin(abs(rad) * 2.4 - uT * 2.1 + patchy * 5.), 3.); float cool = smoothstep(.34, .66, fbm(G * 1.15 + vec2(uT * .10, 3.))), joint = m.g * (.40 + .75 * run) * mix(.55, 1.15, cool) + pulse * .22 * m.g; vec3 seam = ramp(clamp(joint * 1.05, 0., .94));
  vec3 win = vec3(1.5, .25, .020) * flick * (.30 + 1.1 * smoothstep(.30, .72, fbm(G * 2.6 + vec2(uT * .25, -uT * .18))));
  lit = mix(lit, inRing > .5 && e > -.15 ? burn : floorArea ? seam : win, fire);
  // the lava sea, smoke creeping over it
  vec3 lava = key.a < .995 ? (ALTAR ? river(S) : lavaSea(S)) * SKY : vec3(0.); float sm = fbm(S * .13 + vec2(uT * .10, -uT * .07)); lava = mix(lava, vec3(.05, .008, .005), smoothstep(.42, .75, sm) * (RIM < 5. ? .40 : .75));
  float under = ALTAR ? smoothstep(.0, .40, texture2D(uShade, uv + vec2(0., .035)).r) : 0.;                                                         // the altar's own shade on the melt: how high it hangs
  lava *= ALTAR ? mix(vec3(1.), vec3(.05, .03, .03), under) : mix(vec3(1.), vec3(.20, .13, .12), RIM < 5. ? smoothstep(.30, .92, texture2D(uShade, uv).r) : smoothstep(.06, .55, texture2D(uShade, uv).r));      // the melt lies cooled under a dark crust close to the masonry, so its outline stands clear
  if (ALTAR) lit *= floorArea ? mix(.66, .78, smoothstep(AR - .59, AR - .51, ra)) * mix(1., .84, smoothstep(ER + .6, ER + 2.4, r)) : mix(.42, .25, deep); else if (RIM < 5.){ float away = smoothstep(ER * .9, ER + 2.6, r); lit *= floorArea ? mix(vec3(.62, .50, .48), vec3(.27, .23, .25), away) : mix(vec3(.56, .56, .62), vec3(1.15), smoothstep(RIM + .3, RIM + 1.1, G.y)); }      // tall tray: black basalt that darkens away from the ring; the wall's crown keeps its cold black
  vec3 c = mix(lava, lit, key.a);
  c += vec3(.20, .022, .006) * smoothstep(.45, .85, fbm(G * .32 + vec2(uT * .20, -uT * .28))) * .22 * (1. - key.a * .55) * (1. - under);
  // smoke off the melt: it climbs past the walls, dark where thick, lit red from below where thin
  float wall = VA > 2.1 ? smoothstep(4.6, 7.2, abs(G.x)) : smoothstep(.9, 2.2, G.y), pf = fbm(vec2(G.x * .55 + sin(uT * .3 + G.y) * .25, G.y * .42 + uT * .55) + fbm(G * .8 + uT * .15)); float puff = smoothstep(.62, .98, pf) * wall * (1. - under);
  c = mix(c, vec3(.075, .016, .010), puff * (VA > 2.1 ? .60 - .42 * key.a : .30 - .22 * key.a)) + vec3(.34, .040, .008) * smoothstep(.52, .66, pf) * smoothstep(.86, .70, pf) * wall * (1. - under) * (.30 - .24 * key.a);
  return max(c, 0.);
}`;

export function createCourt(theme: CourtTheme, w: number, h: number, dpr = 1, tweak: Partial<CourtLook> = {}) {
  const L = { ...LOOK[theme], ...tweak }, size = trayDie(w, h), W = w / size, H = h / size, ratio = w / h;
  const shape: Shape = ratio > 2.1 ? "pc" : ratio > 1.15 ? "mid" : "phone", bake = BAKES[theme][shape], { aspect, th } = SHAPES[shape], [ez, er] = EMBLEM[theme][shape];
  const D = 1 + th / 2 / Math.tan(Math.PI / 15), tilt = (TILT[theme] * Math.PI) / 180;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 400);
  cam.position.set(0, D * Math.cos(tilt), D * Math.sin(tilt)); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const e = cam.matrixWorld.elements, right = new THREE.Vector3(e[0], e[1], e[2]), up = new THREE.Vector3(e[4], e[5], e[6]), fwd = new THREE.Vector3(-e[8], -e[9], -e[10]);
  const airy = theme !== "hell", gate = theme === "door" && shape === "phone", figures = gate ? [] : (theme === "door" ? HINGES : ANGELS)[shape];
  const textures: THREE.Texture[] = []; let loaded = 0;
  const ld = (url: string, tile = false) => { const t = new THREE.TextureLoader().load(url, () => { loaded++; }); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = tile; t.minFilter = tile ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping; textures.push(t); return { value: t }; };
  const uT = { value: 3.2 }, uE = { value: 0 };
  // each angel's own axes as they lie in the picture: uFwd leads from the figure to the picture, uInv back
  const bc = new THREE.PerspectiveCamera(24, aspect, 0.1, 400); bc.position.copy(cam.position); bc.quaternion.copy(cam.quaternion); bc.updateMatrixWorld();
  const spot = ({ at: [x, y, z], turn, scale }: Angel, a: number, b: number) => { const c = Math.cos(turn) * scale, s = Math.sin(turn) * scale, p = new THREE.Vector3(x + a * c + b * s, y, z - a * s + b * c).project(bc); return new THREE.Vector2(p.x / 2 + 0.5, p.y / 2 + 0.5); };
  const axes = figures.map((g) => { const o = spot(g, 0, 0), i = spot(g, 1, 0).sub(o), j = spot(g, 0, 1).sub(o), k = i.x * j.y - i.y * j.x; return { o, fwd: new THREE.Vector4(i.x, i.y, j.x, j.y), inv: new THREE.Vector4(j.y / k, -j.x / k, -i.y / k, i.x / k) }; });
  const frames = { uAt: { value: axes.map((q) => q.o) }, uFwd: { value: axes.map((q) => q.fwd) }, uInv: { value: axes.map((q) => q.inv) } };
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { uLit: ld(bake.lit), uAux: ld(bake.aux), uShade: ld(bake.shade), ...(bake.angel ? { uAngel: ld(bake.angel), ...frames } : {}), ...(airy ? { uClouds: ld(theme === "door" ? cloudDeck : clouds, true) } : {}), uT, uE },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D uLit, uAux, uShade; uniform float uT, uE;${airy ? ` uniform sampler2D uClouds;${gate ? "" : ` const int NA = ${figures.length}; uniform sampler2D uAngel; uniform vec2 uAt[NA]; uniform vec4 uInv[NA], uFwd[NA];`}` : ""}
      ${theme === "door" ? `const vec3 FC = vec3(${FRAME[shape].map(f).join(", ")}), LAP = vec3(${LAPS[shape].slice(0, 3).map(f).join(", ")}); const vec2 LAP2 = vec2(${LAPS[shape].slice(3).map(f).join(", ")}); const float CZ = ${f(FRAME[shape][1] + HINGES[shape][0].at[2])}, RF = FC.z;` : ""}
      const float TA = ${f(aspect)}, VA = ${f(ratio)}, TF = ${f(Math.tan(Math.PI / 15))}, GAIN = ${f(L.gain)}, GATE = ${f(L.gate)}, SKY = ${f(L.sky)}, HEAT = ${f(L.heat)}, EZ = ${f(ez)}, ER = ${f(er)}, RIM = ${shape === "pc" ? "9." : "1.0"}, HX = ${shape === "pc" ? "5.7" : "9."}, DEEP = ${airy ? "-20." : "-8."}; const float AR = 6.95, AC = -4.9; const bool ALTAR = ${theme === "hell" && shape === "phone"};
      ${COMMON}${airy ? heavenGlsl(theme === "door", gate) : HELL}
      void main(){
        vec2 uv = VA <= TA ? vec2(.5 + (vUv.x - .5) * VA / TA, vUv.y) : vec2(vUv.x, 1. - (1. - vUv.y) * TA / VA);      // cover: the tray shows the middle of the picture; a wider tray loses some of the lower edge
        vec2 nd = uv * 2. - 1.; vec3 ray = ${v3(fwd)} + nd.x * TF * TA * ${v3(right)} + nd.y * TF * ${v3(up)}, C = ${v3(cam.position)};
        vec2 G = (C + ray * (-C.y / ray.y)).xz, S = (C + ray * ((DEEP - C.y) / ray.y)).xz; float ground; vec3 c = court(uv, G, S, ground); gl_FragColor = vec4(c, ground); }`,
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); plate.frustumCulled = false; plate.renderOrder = -10; scene.add(plate);
  // embers off the melt below a tall tray's wall; they die before they reach the dice
  const mg = new THREE.BufferGeometry(), mm = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, uniforms: { uT, uE, uPx: { value: (h * dpr) / (th * 50) } },
    vertexShader: `attribute vec4 seed; uniform float uT, uE, uPx; varying float vA; varying float vK;
      void main(){ float k = fract(seed.x + uT * (.10 + .14 * seed.y)); vK = k; vec3 p = vec3((seed.w - .5) * 9. + sin(uT * (1.4 + seed.y) + seed.x * 40.) * .28, -5. + 6. * k, 1.9 + 3.4 * seed.z + cos(uT * .7 + seed.w * 30.) * .2);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); vA = smoothstep(0., .12, k) * (1. - smoothstep(.55, 1., k)) * (.6 + .4 * sin(uT * (7. + 3. * seed.y) + seed.x * 40.)) * (1. + uE * 2.) * (1. - smoothstep(-.50, -.34, gl_Position.y / gl_Position.w)); gl_PointSize = uPx * (2.6 + 4.4 * seed.y * seed.y); }`,
    fragmentShader: "precision mediump float; varying float vA, vK; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(mix(vec3(4., 1.5, .25), vec3(2.2, .25, .03), vK) * pow(max(1. - d, 0.), 1.5) * vA, 0.); }",
  });
  if (theme === "hell" && shape !== "pc") {
    const N = 70, seeds = new Float32Array(N * 4); let s = 7; for (let i = 0; i < seeds.length; i++) seeds[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    mg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3)); mg.setAttribute("seed", new THREE.BufferAttribute(seeds, 4));
    const embers = new THREE.Points(mg, mm); embers.frustumCulled = false; scene.add(embers);
  }
  return {
    scene, camera: cam, floor: theme === "hell" && shape === "phone" ? ALTAR_FLOOR : FLOORS[theme], exposure: 1, bloom: theme === "hell" ? 0.32 : 0.16, W, H, size, w, h,
    /** True once every baked texture has arrived. */
    ready: () => loaded === textures.length,
    /** t stands still at Lv.1; at Lv.3 a landing die (energy) makes the gate or the ring flare. */
    prepare(_r: THREE.WebGLRenderer, t: number, _dt: number, lv: 1 | 2 | 3, energy: number) { uT.value = t; uE.value = lv >= 3 ? energy : 0; },
    dispose() { mat.dispose(); mm.dispose(); mg.dispose(); plate.geometry.dispose(); textures.forEach((x) => x.dispose()); },
  };
}
export type Court = ReturnType<typeof createCourt>;
