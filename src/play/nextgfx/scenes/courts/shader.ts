import { momentGlsl } from "./moments";

/**
 * CELESTIAL-INFERNAL-9: the shaders of the two courts. Heaven is a round double door that lies open to the sky, hell the ward of a citadel over a sea of lava.
 *
 * The buildings are pictures baked in Blender from the board's own slanted camera (scripts/art3d/celestial), split into lights and masks; everything that moves is
 * computed over them here. Two passes: the PLATE (the place itself, linear light, alpha = how solid the ground is) can be drawn less often than the screen, the
 * COMPOSITE (bloom, the dice's shadows, tone) is cheap and follows the dice at every frame.
 *
 * Pictures: lit = sun and sky, alpha 0 where the open sky or the lava shows. aux = heaven: light of the gate, the burning seam, the wings' shade; hell: light of the
 * ring, light of the melt, burning places. shade = the blurred outline of all that stands above the depth. wings = the two wings alone, so that they can move.
 */
const NOISE = /* glsl */ `
float hash21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vn(vec2 p){ vec2 i = floor(p), u = fract(p); u = u*u*(3.-2.*u); return mix(mix(hash21(i), hash21(i+vec2(1,0)), u.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + 11.; a *= .5; } return s; }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }`;

/** The wings: held fast along the frame they grow from, the long feathers follow late. l: place on the wing (x to the side, y toward the player), t: the beat. */
const WINGS = /* glsl */ `
float side = 0.;
vec2 sway(vec2 l, float t){
  float ax = side * l.x, r = length(l), wing = smoothstep(.05, 1.7, length(vec2(ax, l.y) - FC.xy) - FC.z), turn = .110 * sin(t - r * .62) + .016 * sin(t * 2. - r * 1.1);
  vec2 d = vec2(side * l.y, -ax) * turn * wing; d.x -= side * ax * .022 * cos(t - r * .50) * wing; d += vec2(.012, .018) * sin(l.x * 5. + l.y * 4. - t * 2.6) * smoothstep(1.4, 3.4, r) * wing; return d; }
vec4 wings(vec2 uv){ vec4 c = vec4(0.);
  for (int i = 0; i < 2; i++){ vec2 q = uv - uAt[i], l = vec2(dot(uInv[i].xy, q), dot(uInv[i].zw, q)); side = i == 0 ? -1. : 1.; if (abs(l.x) > 4.6 || abs(l.y) > 4.4 || side * (uv.x - .5) < 0.) continue;
    float t = uT * 1.75 + float(i) * 1.9; vec2 d = sway(l, t); d = sway(l - d, t); vec2 w = uv - uFwd[i].xy * d.x - uFwd[i].zw * d.y; c = w.y < .001 ? vec4(0.) : textureLod(uWings, w, 0.); }
  return c; }`;

/** G: place on the floor, S: place on the cloud sea far below, both in die edges. */
const HEAVEN = /* glsl */ `
vec3 heap(vec4 t){ float a = smoothstep(.08, .58, t.r), b = smoothstep(.48, 1., t.r); a = max(a, (1. - smoothstep(.25, .80, t.a)) * smoothstep(.15, .50, t.r) * .9);   // thin edges let the sun through
  return mix(mix(vec3(.085, .092, .265), vec3(.31, .245, .33), a), vec3(.78, .56, .32), b) * (.25 + .85 * t.g); }
vec3 court(vec2 uv, vec2 G, vec2 S, out float ground){
  vec4 key = texture(uLit, uv); vec3 aux = texture(uAux, uv).rgb; ground = key.a; vec3 lit = lin(key.rgb) * GAIN;
  // the shadows of clouds pass over the court
#if TALL
  float cs = smoothstep(.40, .56, fbm(G * .26 + vec2(uT * .30, uT * .10))); lit *= mix(vec3(1.08, 1.05, 1.), vec3(.56, .50, .66), cs * .80);
#else
  float cs = smoothstep(.40, .64, fbm(G * .20 + vec2(uT * .34, uT * .12))); lit *= mix(vec3(1.08, 1.05, 1.), vec3(.62, .60, .78), cs * .80);
#endif
  // the gate's light: breathes, and broad rays turn slowly through it
  float breath = 1. + .34 * sin(uT * 1.05) + .05 * sin(uT * 2.6 + 1.) + uE * .8; vec2 D = normalize(G - vec2(0., EZ) + 1e-4); float ray = mix(.5, vn(D * 5. + uT * .25) * .6 + vn(D * 13. - uT * .35) * .4, smoothstep(.8, 2.6, length(G - vec2(0., EZ))));
  lit *= vec3(.87, .84, .80) * (1. - vec3(.50, .56, .58) * smoothstep(.0, .75, aux.b));   // the wings darken the stone they rest on
  lit += lit / max(max(lit.r, lit.g), .25) * pow(aux.r, 2.2) * vec3(1.18, .70, .27) * GATE * breath * (.62 + .85 * smoothstep(.25, .8, ray));
  lit += vec3(1.45, .66, .26) * smoothstep(.0, .5, aux.g) * breath * breath * (.8 + .35 * vn(vec2(G.y * 1.3 - uT * .8, 2.)));   // the light itself, standing in the seam and round the leaves
  // the sky: cumulus with a sunlit, a middle and a violet side; a near deck, large and sharp, over a far one, small and hazy
  vec2 near = vec2(S.x, -S.y) / 31. + vec2(uT * .030, uT * .006), away = vec2(S.x, -S.y) / 14. + vec2(uT * .014 + .37, uT * .003 + .21);
  vec4 hi = texture(uClouds, near), lo = texture(uClouds, away, 2.2); float under = texture(uClouds, near + vec2(-.030, .038), 2.).a, over = smoothstep(.03, .42, texture(uShade, uv).r); hi.a *= 1. - .65 * over;   // behind the wings mostly deep sky
  vec3 deep = mix(vec3(.070, .105, .255), vec3(.165, .155, .310), smoothstep(.30, .75, fbm(S * .07 + 3. + uT * .02)));
  vec3 sky = mix(mix(deep, heap(lo) * .42 + deep * .50, lo.a * .70) * (1. - .45 * under), heap(hi), hi.a);
  float gloom = smoothstep(.04, .85, texture(uShade, uv + vec2(-.045, .115)).r); sky *= SKY * mix(vec3(1.), vec3(.26, .25, .46), gloom);   // the door and the wings throw a broad soft shadow far down
  vec3 c = mix(sky, lit, key.a);
  // some of it stands close and laps over the lower edge of the frame
  float out_ = length(G - vec2(0., CZ)) - RF; vec2 at = vec2(G.x, -G.y) / LAP.z + (G.x < 0. ? LAP.xy : LAP2) + vec2(TALL == 1 ? .115 * sin(uT * .48 - 2.) : .012 * sin(uT * .22), .006 * sin(uT * .31));
  vec4 lap = texture(uClouds, at); lap.a *= smoothstep(.12, .34, texture(uClouds, at, 5.).a);   // no crumbs on the stone
  lap.a *= smoothstep(-.18, .02, out_ + (lap.b - .30) * .9) * smoothstep(1.1, 1.5, G.y); lap.rg *= 1. - .25 * smoothstep(.3, -.3, out_);
#if TALL
  lap.a *= smoothstep(-.06, -.01, at.x) * smoothstep(.41, .36, at.x);   // one cloud below the seam; the right side stays open sky
  vec2 af = vec2(G.x, -G.y) / 11. + vec2(.409 + .050 * sin(uT * .45 - 1.9), .775 + .006 * sin(uT * .37)); vec4 fold = texture(uClouds, af); vec3 lump = heap(fold);
  fold.a *= smoothstep(-.62, -.20, out_ + (fold.b - .30) * .9) * smoothstep(.343, .333, af.x);   // a large one folds over the lower left of the frame, and shades the stone beside it
  float by = texture(uClouds, af + vec2(-.022, .020), 3.).a * smoothstep(.40, .33, af.x) * smoothstep(-.9, -.3, out_); c *= mix(vec3(1.), vec3(.50, .43, .58), by * key.a);
#endif
  c = mix(c, heap(lap) * SKY * 1.05, lap.a); ground *= 1. - lap.a;
#if TALL
  c = mix(c, lump * SKY * 1.05, fold.a); ground *= 1. - fold.a; lap.r = mix(lap.r, fold.r, fold.a); lap.a = max(lap.a, fold.a);
  // the light of the seam leaks out under the rim and warms the cloud below it, in the shadow the door throws
  float low = max(lap.a, (1. - key.a) * hi.a * .7), hang = G.y - (CZ + sqrt(max(RF * RF - G.x * G.x, 0.))); c *= mix(1., .50 + .50 * smoothstep(.1, 1.3, hang), (1. - key.a) * (1. - lap.a));
  c += vec3(1.15, .62, .22) * exp(-G.x * G.x * .75) * exp(-max(hang, 0.) * 1.5) * low * (.35 + .65 * lap.r) * breath * .85;
#endif
  // shafts of sun between the clouds sweep slowly over court and sky
  float sx = G.x * .86 - G.y * .50, sh = pow(vn(vec2(sx * .55 - uT * .30, 2.)) * .65 + vn(vec2(sx * 1.5 - uT * .42, 5.)) * .35, 3.) * (1. + uBig * 1.4); c += c * vec3(1.25, .82, .38) * sh * 2.0 * (1. - cs * .7) + vec3(1., .66, .30) * sh * .10;
#if !TALL
  vec4 fig = wings(uv); ground = mix(ground, .75, fig.a); c = mix(c, lin(fig.rgb) * GAIN * 1.40 * mix(vec3(1.), vec3(1.25, 1.10, .85), sh * 1.6 + uE * .3), fig.a);
#endif
  float air = (1.4 * exp(-abs(G.x) * 1.1) + 5. * exp(-abs(G.x) * 5.5)) * smoothstep(ER + 1., ER - .5, length(G - vec2(0., EZ))) * breath;   // air lit by the gate
#if TALL
  air *= key.a * smoothstep(.0, -.5, out_);
#endif
  return max(c + vec3(1., .66, .32) * .075 * air, 0.);
}`;

/** The floor's heat, the lava and the smoke are live; the stone is baked. */
const HELL = /* glsl */ `
vec3 ramp(float t){ vec3 c = mix(vec3(.012, .0016, .0008), vec3(.26, .014, .002), smoothstep(0., .42, t)); c = mix(c, vec3(1.5, .15, .010), smoothstep(.36, .74, t)); return mix(c, vec3(3.1, .95, .14), smoothstep(.80, 1.12, t)); }
float rid(vec2 p){ return 1. - abs(2. * vn(p) - 1.); }
float plates(vec2 p){   // distance to the nearest joint between rafts of crust
  vec2 n = floor(p), g = fract(p), mr = vec2(0.); float md = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec2 o = vec2(float(i), float(j)), r = o + hash22(n + o) * .9 - g; float d = dot(r, r); if (d < md){ md = d; mr = r; } }
  md = 8.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec2 o = vec2(float(i), float(j)), r = o + hash22(n + o) * .9 - g; if (dot(mr - r, mr - r) > 1e-4) md = min(md, dot(.5 * (mr + r), normalize(r - mr))); }
  return md; }
vec3 lavaSea(vec2 p){   // black rafts drift on the melt, which shows only in the joints; here and there a joint opens into a slow stream
  vec2 dr = vec2(uT * .06, uT * .19), q = p * .34 + dr, w = vec2(fbm(q * 1.7), fbm(q * 1.7 + 5.)) - .5; float open = smoothstep(.50, .74, fbm(q * .45 + 20.));
  float d = plates(q + w * 1.1), d2 = plates(q * 2.7 + w * 2.6 + 9.), grit = fbm(q * 9. + w * 3.), wd = mix(.018, .13, open);
  float t = smoothstep(wd * 2.4, 0., d + (grit - .5) * .09) * (.62 + .34 * open) + exp(-d * 9.) * (.22 + .16 * open) + smoothstep(.07, 0., d2) * .26 * (.4 + open) + (grit - .5) * .16;
  t *= .86 + .2 * sin(uT * .9 + q.x * 2.);
  return ramp(t) + vec3(.050, .020, .016) * smoothstep(.42, .75, grit) * smoothstep(.02, .2, d); }
vec3 river(vec2 p){   // under a phone's altar a river of melt runs from left to right between cooled banks: rafts of black crust with hard edges, and the melt shows only in the gaps between them
  vec2 w = vec2(fbm(p * .55), fbm(p * .55 + 7.)) - .5; float mid = p.y - (.55 + .15 * p.x + .8 * sin(p.x * .55 + 1.2)) + w.x * 1.6, bank = smoothstep(1.6, .4, abs(mid));
  vec2 q = (p - vec2(1., .22) * uT * 1.1) * .95, u = vec2(fbm(q * 1.3), fbm(q * 1.3 + 5.)) - .5, v = q + u * .9; float grit = fbm(q * 7. + u * 3.), fine = fbm(q * 19.), open = smoothstep(.36, .66, fbm(q * .5 + 20.));
  float d = plates(v) + (grit - .5) * .09 + (fine - .5) * .035, wd = mix(.035, .105, open) * mix(.55, 1., bank), crust = smoothstep(wd, wd + .022, d), heart = clamp(1. - d / wd, 0., 1.);
  float d2 = plates(v * 2.6 + 9.) + (grit - .5) * .10, vein = smoothstep(.035, 0., d2) * smoothstep(.45, .02, d) * (.25 + .30 * bank);
  vec3 melt = ramp(mix(.34, .46, bank) + .36 * pow(heart, 1.6) * mix(.6, 1., bank) + (grit - .5) * .16);
  vec3 rock = vec3(.030, .017, .016) * (.35 + 1.7 * smoothstep(.30, .75, grit)) + vec3(.06, .02, .012) * smoothstep(wd + .07, wd + .02, d) * bank + ramp(vein + .16 * exp(-(d - wd) * 14.) * bank);   // the rafts: rough and nearly black, a little heat in their finest cracks and along their rims
  return mix(melt, rock, crust); }
vec3 court(vec2 uv, vec2 G, vec2 S, out float ground){
  vec4 key = texture(uLit, uv); vec3 m = texture(uAux, uv).rgb; ground = key.a; vec2 d = G - vec2(0., EZ); float r = length(d);
  float breath = 1. + .14 * sin(uT * 1.1) + uE * .7; float deep = clamp((m.b - .275) / .275, 0., 1.); float ra = length(G - vec2(0., AC)); bool floorArea = ALTAR ? ra < AR : abs(G.x) < HX;
  vec3 lit = lin(key.rgb) * GAIN; float gate = pow(m.r, 2.2), heat = pow(m.g, 2.2); if (ALTAR && !floorArea) heat *= mix(.10, 3., smoothstep(.2, 1., deep)) * (.5 + fbm(G * vec2(6., 3.)));   // the altar's flank: nearly black under its kerb, glowing toward the melt
  // the heat runs round the ring: one long bright front, and slow uneven patches
  if (ALTAR) gate *= .20 + 1.9 * exp(-abs(r - ER) * 2.2);   // one ring of fire on cold stone: its light falls off fast
  vec2 u = d / max(r, .01); float front = pow(.5 + .5 * dot(u, vec2(cos(uT * .75), sin(uT * .75))), 3.), patchy = fbm(u * 2.4 + vec2(uT * .10, 4.)), run = .42 + .95 * front + .75 * (patchy - .4);
  float inRing = smoothstep(.34, .15, abs(r - ER));
  float fire = ALTAR ? smoothstep(.36, .72, m.b) * step(ra, AR - .3) : smoothstep(.25, .75, m.b);
  if (ALTAR) lit *= vec3(.95, .94, 1.); else if (floorArea) lit *= vec3(.92, .80, .80) * mix(vec3(1.), vec3(.80, .42, .38), smoothstep(.02, .40, gate));   // under the ring's light the stone turns deep red, not pink
  lit += gate * vec3(.95, .060, .014) * GATE * (floorArea ? .78 : 1.) * breath * (.7 + .5 * run * exp(-abs(r - ER) * .8));
  float flick = .82 + .18 * sin(uT * 3.1 + floor(S.x * .7) * 2.) * sin(uT * 1.7 + S.y);
  lit += heat * (1. - fire) * (floorArea ? ALTAR ? .8 : 1. - smoothstep(.02, .20, m.b) : .72) * mix(vec3(1.05, .12, .022), vec3(1., .20, .03), .3) * HEAT * mix(flick, breath * run * 1.5, step(r, ER + 1.6));
  // burning surfaces: the ring wears a cooling crust at its edges, joints glow by how near the ring's heat is, windows flicker
  if (fire > .002){
  float e = 1. - abs(r - ER) / .19, cr = fbm(u * 9. + vec2(r * 6., uT * .16)), cr2 = rid(u * 11. + vec2(uT * .10, r * 5.)), ring; if (ALTAR){ float a = uT * .22; vec2 v = mat2(cos(a), -sin(a), sin(a), cos(a)) * d; cr = .5 * fbm(v * 3.4 + 3. * vn(v * 1.1)) + .5 * fbm(v * 9. + 4. * fbm(v * 2.)) + .02; cr2 = rid(v * 3.1 + fbm(v * 5.) * 1.2 + 7.); }   // clots of crust of every size ride round the ring
  ring = clamp(e * 1.25 - .15 + (cr - .5) * 1.3 - pow(1. - cr2, 3.) * .25, 0., 1.) * (.50 + .55 * run);
  float rad = r - ER, pulse = pow(.5 + .5 * sin(abs(rad) * 2.4 - uT * 2.1 + patchy * 5.), 3.); float cool = smoothstep(.34, .66, fbm(G * 1.15 + vec2(uT * .10, 3.))), joint = m.g * (.40 + .75 * run) * mix(.55, 1.15, cool) + pulse * .22 * m.g; vec3 seam = ramp(clamp(joint * 1.05, 0., .94));
  vec3 win = vec3(1.5, .25, .020) * flick * (.30 + 1.1 * smoothstep(.30, .72, fbm(G * 2.6 + vec2(uT * .25, -uT * .18))));
  lit = mix(lit, inRing > .5 && e > -.15 ? ramp(ring * 1.02 + .06) : floorArea ? seam : win, fire);
  }
  // the lava sea, smoke creeping over it
  vec3 lava = key.a < .995 ? (ALTAR ? river(S) : lavaSea(S)) * SKY : vec3(0.); float sm = fbm(S * .13 + vec2(uT * .10, -uT * .07)); lava = mix(lava, vec3(.05, .008, .005), smoothstep(.42, .75, sm) * (ALTAR ? .40 : .75));
  float under = ALTAR ? smoothstep(.0, .40, texture(uShade, uv + vec2(0., .035)).r) : 0.;   // the altar's own shade on the melt: how high it hangs
  lava *= ALTAR ? mix(vec3(1.), vec3(.05, .03, .03), under) : mix(vec3(1.), vec3(.20, .13, .12), smoothstep(.06, .55, texture(uShade, uv).r));   // the melt lies cooled under a dark crust close to the masonry, so its outline stands clear
  if (ALTAR) lit *= floorArea ? mix(.66, .78, smoothstep(AR - .59, AR - .51, ra)) * mix(1., .84, smoothstep(ER + .6, ER + 2.4, r)) : mix(.42, .25, deep);
  vec3 c = mix(lava, lit, key.a);
  c += vec3(.20, .022, .006) * smoothstep(.45, .85, fbm(G * .32 + vec2(uT * .20, -uT * .28))) * .22 * (1. - key.a * .55) * (1. - under);
  // smoke off the melt: it climbs past the walls, dark where thick, lit red from below where thin
  float wall = ALTAR ? smoothstep(.9, 2.2, G.y) : smoothstep(4.6, 7.2, abs(G.x)), pf = fbm(vec2(G.x * .55 + sin(uT * .3 + G.y) * .25, G.y * .42 + uT * .55) + fbm(G * .8 + uT * .15)); float puff = smoothstep(.62, .98, pf) * wall * (1. - under);
  c = mix(c, vec3(.075, .016, .010), puff * (ALTAR ? .30 - .22 * key.a : .60 - .42 * key.a)) + vec3(.34, .040, .008) * smoothstep(.52, .66, pf) * smoothstep(.86, .70, pf) * wall * (1. - under) * (.30 - .24 * key.a);
  return max(c, 0.);
}`;

/** What a program is built for: the wide tray of a computer or the tall one of a phone (they have different pictures). */
export type Shape = "wide" | "tall";
export type Theme = "heaven" | "hell";
/** Constants of one picture, written into its program. */
export type Consts = Record<string, number | [number, number] | [number, number, number]>;
const f = (n: number) => n.toFixed(5);
const decl = (c: Consts) => Object.entries(c).map(([k, v]) => (typeof v === "number" ? `const float ${k} = ${f(v)};` : `const vec${v.length} ${k} = vec${v.length}(${v.map(f).join(", ")});`)).join("\n");

export const plateFs = (theme: Theme, shape: Shape, c: Consts) => `#version 300 es
precision highp float;
#define TALL ${shape === "tall" ? 1 : 0}
in vec2 vUv; out vec4 o;
uniform sampler2D uLit, uAux, uShade, uClouds, uWings;
uniform float uT, uE, uBig;
uniform vec4 uCrop; uniform vec3 uCam, uRight, uUp, uFwdV;
uniform vec2 uAt[2]; uniform vec4 uInv[2], uFwd[2];
${decl(c)}
${NOISE}
${theme === "heaven" ? (shape === "wide" ? WINGS : "") + HEAVEN : `const bool ALTAR = TALL == 1;\n${HELL}`}
void main(){
  vec2 uv = vUv * uCrop.xy + uCrop.zw, nd = uv * 2. - 1.;
  vec3 ray = uFwdV + nd.x * uRight + nd.y * uUp;
  vec2 G = (uCam + ray * (-uCam.y / ray.y)).xz, S = (uCam + ray * ((DEEP - uCam.y) / ray.y)).xz;
  float ground; vec3 c = court(uv, G, S, ground); o = vec4(c, ground);
}`;

/** Sparks off the melt under a phone's altar; they die before they reach the dice. One point each, placed by a seed. */
export const EMBER_VS = `#version 300 es
layout(location = 0) in vec4 seed;
uniform float uT, uE, uPx; uniform vec4 uCrop; uniform vec3 uCam, uRight, uUp, uFwdV; out float vA; out float vK;
void main(){ float k = fract(seed.x + uT * (.10 + .14 * seed.y)); vK = k;
  vec3 p = vec3((seed.w - .5) * 9. + sin(uT * (1.4 + seed.y) + seed.x * 40.) * .28, -5. + 6. * k, 1.9 + 3.4 * seed.z + cos(uT * .7 + seed.w * 30.) * .2) - uCam;
  vec2 nd = vec2(dot(p, uRight) / dot(uRight, uRight), dot(p, uUp) / dot(uUp, uUp)) / dot(p, uFwdV);
  gl_Position = vec4(((nd * .5 + .5) - uCrop.zw) / uCrop.xy * 2. - 1., 0., 1.);
  vA = smoothstep(0., .12, k) * (1. - smoothstep(.55, 1., k)) * (.6 + .4 * sin(uT * (7. + 3. * seed.y) + seed.x * 40.)) * (1. + uE * 2.) * (1. - smoothstep(-.50, -.34, nd.y));
  gl_PointSize = uPx * (2.6 + 4.4 * seed.y * seed.y); }`;
export const EMBER_FS = `#version 300 es
precision mediump float;
in float vA; in float vK; out vec4 o;
void main(){ float d = length(gl_PointCoord - .5) * 2.; o = vec4(mix(vec3(4., 1.5, .25), vec3(2.2, .25, .03), vK) * pow(max(1. - d, 0.), 1.5) * vA, 0.); }`;

/** Bloom: each step halves the picture twice and spreads it; the first keeps only what is brighter than white. */
export const DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D uS; uniform vec2 uPx; uniform float uCut;
vec3 s(vec2 d){ vec3 c = texture(uS, vUv + d * uPx).rgb; float l = max(c.r, max(c.g, c.b)); return c * (uCut > 0. ? smoothstep(uCut, uCut * 2.4, l) : 1.) / (1. + l * .12); }
void main(){ vec3 c = s(vec2(0)) * .2; for (int i = 0; i < 8; i++){ float a = float(i) * .7854 + .4; c += s(vec2(cos(a), sin(a)) * ((i & 1) == 0 ? 1.3 : 2.6)) * .1; } o = vec4(c, 1.); }`;

export const MAX_DICE = 6, MAX_LANDINGS = 5;
/** How the dice's shadows look on a floor: the way of the light, its tint, its strength; the dark line under a die and the soft shade round it (colour, reach). */
export type FloorLook = { light: [number, number]; tint: [number, number, number]; k: number; line: [number, number, number]; lineW: [number, number]; soft: [number, number, number]; softW: [number, number]; glow: [number, number, number]; spot: [number, number, number]; bloom: number };

/**
 * Last pass. The dice are seen square-on, so a pixel is a place on the tray: contact line, soft shade and the long shadow are worked out from the outline of each die as
 * it is turned, exactly under it. They fall on stone and feathers, not on sky or lava.
 */
export const compositeFs = (l: FloorLook, theme: Theme, consts: Consts) => `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uPlate, uBloom; uniform vec2 uSize; uniform vec4 uDie[${MAX_DICE}], uAxA[${MAX_DICE}], uRip[${MAX_LANDINGS}]; uniform vec2 uAxB[${MAX_DICE}]; uniform int uN; uniform float uHeat, uAff, uLift, uT; uniform vec3 uBigA, uCam, uRight, uUp, uFwdV; uniform vec4 uCrop;
${decl(consts)}
${decl({ L: l.light, TINT: l.tint, K: l.k, LINE: l.line, LW: l.lineW, SOFT: l.soft, SW: l.softW, GLOW: l.glow, SPOT: l.spot })}
float hash21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), u = fract(p); u = u*u*(3.-2.*u); return mix(mix(hash21(i), hash21(i+vec2(1,0)), u.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), u.x), u.y); }
${momentGlsl(theme)}
float smx(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
float slab2(vec2 p, vec2 v, vec2 a, vec2 b, vec2 c){ vec2 n = vec2(-v.y, v.x) / max(length(v), 1e-4); return abs(dot(p, n)) - abs(dot(a, n)) - abs(dot(b, n)) - abs(dot(c, n)); }
// distance (die edges) from the outline of a turned die seen from above, corners rounded; negative inside
float dieEdge(vec2 p, vec4 A, vec2 c){ vec2 a = A.xy, b = A.zw; float d = -9.;
  if (dot(a, a) > 1e-4) d = slab2(p, a, a, b, c); if (dot(b, b) > 1e-4) d = smx(d, slab2(p, b, a, b, c), .22); if (dot(c, c) > 1e-4) d = smx(d, slab2(p, c, a, b, c), .22); return d; }
void main(){
  vec2 p = vec2(vUv.x, 1. - vUv.y) * uSize;
  vec3 spark = vec3(0.); float spot = 0.;
  for (int i = 0; i < ${MAX_LANDINGS}; i++){ vec4 q = uRip[i]; if (q.w < .03) continue; vec2 v = p - q.xy; float dd = dot(v, v); if (dd > 9.) continue; float d = sqrt(dd); spot += exp(-dd * 1.1) * q.w;   // light stays where the die came down and fades; the stone itself never moves
    if (uAff > .5 && d < 3.){ float a = atan(v.y, v.x), on = q.w * smoothstep(3., .5, d);   // dice of the two collections: a star of light, or a crown of flame, where they come to rest
      spark += uAff < 1.5 ? vec3(1.5, 1.05, .50) * on * (pow(.5 + .5 * cos(a * 12. + q.x), 6.) + .5 * pow(.5 + .5 * cos(a * 24. + q.y * 3.), 4.)) * exp(-d * .7) * 2.6 : vec3(2.1, .42, .05) * on * smoothstep(.30, .75, vn(vec2(a * 5.1 + 20., d * 1.6 - uT * 4.)) * .7 + vn(vec2(a * 11.5 + 60., d * 3. - uT * 7.)) * .4 - d * .10) * exp(-d * .6) * 3.2; } }
  vec4 stone = texture(uPlate, vUv); float ground = clamp(stone.a, 0., 1.); vec3 c = stone.rgb;
  if (uBigA.x > .5){ vec2 nd = (vUv * uCrop.xy + uCrop.zw) * 2. - 1.; vec3 ray = uFwdV + nd.x * uRight + nd.y * uUp, fire = vec3(0.), big = moment((uCam + ray * (-uCam.y / ray.y)).xz, ground, fire); c += c * big + fire; }
  float sh = 1.; vec3 dark = vec3(1.), warm = vec3(0.);
  for (int i = 0; i < uN; i++){ vec4 d = uDie[i]; vec2 v = p - d.xy; float q = dot(v, v); warm += GLOW * d.w / (1. + q * 3.5); if (q > 12.) continue; float up = d.z, g = dieEdge(v, uAxA[i], uAxB[i]), e = g;
    for (int j = 0; j < 4; j++) e = min(e, dieEdge(v - L * (up + float(j) * .26), uAxA[i], uAxB[i]) - .01 * float(j));
    float far = clamp(dot(v, normalize(L)) * .5, 0., 1.), w = .035 + .10 * far + up * .3; sh *= 1. - K / (1. + up * 1.2) * (1. - smoothstep(-w, w, e));
    sh *= 1. - .62 * (1. - smoothstep(-.02, .10, g)) * max(0., 1. - up * 2.5);
    float k = ground * max(0., 1. - up / .6); dark *= mix(vec3(1.), LINE, (1. - smoothstep(LW.x, LW.y, g)) * k) * mix(vec3(1.), SOFT, (1. - smoothstep(SW.x, SW.y, g)) * k); }
  c *= mix(vec3(1.), mix(TINT, vec3(1.), sh), ground) * dark;
  c += c * (warm * 2.2 * uHeat + (spot * SPOT + spark) * ground) + spark * .10 * ground;   // the dice's light falls on the stone and shows its grain; it is no veil over it
  c += texture(uBloom, vUv).rgb * ${f(l.bloom)} * uLift;
  vec2 v = vUv - .5; c *= 1. - dot(v, v) * .5;
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  float lm = dot(c, vec3(.3, .59, .11)); c = mix(vec3(lm), c, 1.18); c = mix(c, c * c * (3. - 2. * c), .35);
  o = vec4(c + (hash21(gl_FragCoord.xy) - .5) / 255., 1.);
}`;
