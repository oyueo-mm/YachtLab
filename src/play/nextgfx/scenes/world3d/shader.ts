import { CRAFT } from "./craft";
import { WORKS } from "./worksglsl";
import { METAL } from "./metal";
import { GLSL_COMMON } from "../../gl";
import { SPLAT_UNIFORMS } from "../../kit";
import { GROUNDS, LAVA, SKIES } from "./grounds";

/** How the leaning blades and stems remember the dice: xy = lean, zw = its speed (a spring per cell that settles without swinging: D-1735, nothing on the board bobs). */
export const LEAN_FS = `#version 300 es
precision highp float;
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uTexel; uniform float uA;
void main(){
  vec4 c = texture(uS, vUv);
  vec2 x = c.rg, v = c.ba;
  vec2 avg = (texture(uS, vUv - vec2(uTexel.x, 0.)).rg + texture(uS, vUv + vec2(uTexel.x, 0.)).rg + texture(uS, vUv - vec2(0., uTexel.y)).rg + texture(uS, vUv + vec2(0., uTexel.y)).rg) * .25;
  vec2 p = vUv * vec2(uA, 1.), target = vec2(0.), kick = vec2(0.);
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 sa = uSplatA[i], sb = uSplatB[i];
    vec2 q = p - sa.xy; float rr = length(q) / sa.z; vec2 dir = q / (length(q) + 1e-4);
    if (sb.x < .5) target += dir * sa.w * smoothstep(1.5, .3, rr);
    else if (sb.x < 1.5) kick += dir * sa.w * exp(-rr * rr * 1.6);
    else kick += sb.yz * exp(-rr * rr * 1.2);
  }
  const float dt = 1. / 60.;
  v += (-120. * (x - target) - 23. * v + 24. * (avg - x) + kick * 60.) * dt;
  x += v * dt;
  o = vec4(clamp(x, vec2(-1.3), vec2(1.3)), clamp(v, vec2(-30.), vec2(30.)));
}`;

const MOVE = `
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC; layout(location=3) in vec4 aU;
layout(location=4) in vec4 iA;   // where it stands (x, y on the ground, z) and its size
layout(location=5) in vec4 iB;   // turn, open 0..1, seed, how stiff
layout(location=6) in vec3 iC;   // tint
uniform float uHead, uTall;
vec3 turn(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
// The plant with the lean D (in ground directions) applied: returns its place, turns the normal along.
vec3 stand(vec2 D, float open, out vec3 n){
  float S = iA.w, seed = iB.z, t = aU.z, H = (aN.w > .25 ? uHead : aP.z) * S;
  float top = uTall * S; vec3 off = vec3(D * t * t * top * .62, -dot(D, D) * .30 * t * top);
  if (aN.w > .25) {
    vec3 q = aP, m = aN.xyz;
    if (aN.w < .75) {                        // a petal folds up round the middle while the flower is closed
      float a = (1. - open) * 1.12, r = length(q.xy) + 1e-5; vec2 d = q.xy / r; float c = cos(a), s = sin(a);
      q = vec3(d * (r * c - q.z * s + .02 * a), r * s + q.z * c);
      float mr = dot(m.xy, d); m = vec3(m.xy - d * mr + d * (mr * c - m.z * s), mr * s + m.z * c);
    }
    // every head looks up at the light, each a little its own way
    vec3 up = normalize(vec3(-.12, -.38, .85) + vec3(fract(seed * 7.13) - .5, fract(seed * 3.77) - .5, 0.) * .75 + vec3(D * .9, 0.));
    vec3 X = normalize(cross(vec3(0., 1., 0.), up)), Y = cross(up, X);
    q = turn(q, iB.x); m = turn(m, iB.x);
    n = X * m.x + Y * m.y + up * m.z;
    return iA.xyz + vec3(0., 0., H) + off + (X * q.x + Y * q.y + up * q.z) * S;
  }
  n = turn(aN.xyz, iB.x); n.xy += D * t * .5 * n.z;
  return iA.xyz + turn(aP, iB.x) * S + off;
}`;

/** Heights along a direction, seen from the sun (or from straight above): both are laid out on the ground plane. */
export const DEPTH_VS = `#version 300 es
precision highp float;
${MOVE}
uniform vec4 uBox; uniform vec2 uSun; uniform float uTopZ;
out float vZ;
void main(){ vec3 n, p = stand(vec2(0.), iB.y, n); vec2 g = (p.xy - uSun * p.z - uBox.xy) / uBox.zw; vZ = clamp(p.z / uTopZ, 0., 1.); gl_Position = vec4(g * 2. - 1., 1. - 2. * vZ, 1.); }`;
export const DEPTH_FS = `#version 300 es
precision mediump float;
in float vZ; out vec4 o; void main(){ o = vec4(vZ, vZ, vZ, 1.); }`;
export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D uS; uniform vec2 uD;
void main(){ float s = 0., w = 0.; for (int i = -6; i <= 6; i++) { float k = exp(-float(i * i) / 14.); s += texture(uS, vUv + uD * float(i)).r * k; w += k; } o = vec4(vec3(s / w), 1.); }`;

const VEIL = `
uniform float uStill;                                  // 1 = leave the moving light out
// what stands between the sun and the ground: leaves overhead that sway, or the moving surface of the sea
float veil(vec2 g){
  if (uStill > .5) return .85;
  if (uWorld == 13) return mix(.62, 1.12, smoothstep(.40, .60, fbm3(g * vec2(1.5, 2.2) + vec2(sin(uT * .33), cos(uT * .26)) * .10 + .06 * vnoise(g * 6. + uT * .3))));   // a tree outside the window
  if (uWorld == 1) return mix(.14, 1.5, smoothstep(.44, .62, fbm3(g * 3.1 + vec2(sin(uT * .31), cos(uT * .23)) * .10 + .08 * vnoise(g * 9. + uT * .5))));
  if (uWorld == 7) return mix(.42, 1.25, smoothstep(.36, .60, fbm3(g * 2.6 + vec2(sin(uT * .27), cos(uT * .21)) * .12 + .07 * vnoise(g * 8. + uT * .4))));
  if (uWorld == 2 || uWorld == 3) {                    // a net of light: two cell patterns whose edges meet
    vec2 q = g * 7. + vec2(vnoise(g * 5. + uT * .22), vnoise(g * 5. + 7. - uT * .19)) * 1.3; float a = 9., b = 9.;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = floor(q) + vec2(i, j), h = hash22(c); float d = length(c + .5 + .42 * sin(uT * .55 + 6.28 * h) - q); if (d < a) { b = a; a = d; } else b = min(b, d); }
    return uWorld == 3 ? .80 + (.16 + .62 * smoothstep(.34, .66, fbm3(g * 1.7 + uT * .03))) * exp(-(b - a) * 6.5) : .62 + 1.25 * exp(-(b - a) * 11.);
  }
  return 1.;
}
`;

/** Light every surface of a nature board shares: a warm sun with its shadows, the sky, light through leaves, and how deep in the growth a point sits. */
const LIT = `
uniform highp sampler2DShadow uShadow; uniform sampler2D uSky;
uniform vec3 uL, uV, uSunC, uSkyC, uGndC, uFogC; uniform vec4 uBox; uniform vec2 uSun; uniform float uTopZ, uSoft, uExp, uCalm, uT, uA, uCt, uCloud;
float sunlit(vec3 p){
  vec2 g = (p.xy - uSun * p.z - uBox.xy) / uBox.zw; float z = 1. - p.z / uTopZ - .012, s = 0.;
  if (uSoft < .5) return texture(uShadow, vec3(g, z));
  vec2 e = vec2(1.1) / vec2(textureSize(uShadow, 0));
  s = texture(uShadow, vec3(g + e * vec2(-.6, .9), z)) + texture(uShadow, vec3(g + e * vec2(.9, .6), z)) + texture(uShadow, vec3(g + e * vec2(.6, -.9), z)) + texture(uShadow, vec3(g + e * vec2(-.9, -.6), z));
  return s * .25;
}
float skylit(vec3 p){ float h = texture(uSky, (p.xy - uBox.xy) / uBox.zw).r * uTopZ; return clamp(1. - (h * 1.5 - p.z) * 7.5, .10, 1.); }
vec3 shade(vec3 alb, vec3 n, vec3 p, float thin, float gloss, float sun, float ao){
  if (uWorld == 7) sun = mix(.20, 1., sun);              // blossom lets light through: its shade is never black
  float d = dot(n, uL), wrap = max(0., (d + .18) / 1.18);
  vec3 c = alb * uSunC * sun * wrap * (1. - thin * .35);
  c += alb * vec3(1.15, 1.2, .5) * uSunC * sun * thin * (max(0., -d) * .85 + .16);
  c += alb * mix(uGndC, uSkyC, n.z * .5 + .5) * ao;
  float h = max(0., dot(n, normalize(uL + uV)));
  c += uSunC * sun * gloss * (.16 * pow(h, 22.) + .10 * pow(h, 90.)) + uSkyC * gloss * .10 * pow(1. - max(0., dot(n, uV)), 4.) * ao;
  return c;
}
uniform vec3 uGrow;                                   // what settles on stone
${VEIL}
${LAVA}
vec3 film(vec3 c, vec3 p){
  vec2 v = vec2(p.x / uA - .5, p.y * uCt - .5); float far = dot(v, v);
  if (uWorld == 2) { float deep = smoothstep(.02, .30, far); c = mix(c * mix(vec3(.80, .95, 1.05), vec3(.10, .26, .50), deep), vec3(.002, .022, .062), clamp(.08 + deep * .62 - p.z * .3, 0., .72)); }   // light reaches the middle; the rim sinks into the blue
  else if (uWorld == 3) { float deep = smoothstep(.05, .48, far); c = mix(c * mix(vec3(.83, 1., .92), vec3(.32, .86, 1.), deep), vec3(.008, .27, .36), clamp(.05 + .40 * deep - p.z * .8, 0., .45)); }   // clear water over pale sand, bluer to the rim
  else if (uWorld == 10) ;                             // nothing between here and there
  else if (uWorld == 5 || uWorld == 9) c = mix(c, vec3(.05, .13, .24), .45 * smoothstep(.12, .5, far));
  else if (uWorld == 1) c *= 1. - .75 * smoothstep(.10, .48, far);
  else c *= 1. - .30 * smoothstep(.15, .5, far); c = mix(c, vec3(dot(c, vec3(.3, .59, .11))), uCalm); c *= uExp; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
`;

/** Lean of a plant standing at b on the tray (0..A, 0..1): gusts that travel over the field from the left, a tremble of its own, the big moment's gust, and what the dice did. */
const WIND = `
uniform float uT, uA, uCt, uWind, uGx, uGs; uniform sampler2D uLean;
vec2 leanAt(vec2 b, float seed){
  float gust = smoothstep(.38, .78, fbm3(vec2(b.x * 1.1 - uT * .30, b.y * 1.5 + uT * .06)));
  vec2 D = vec2(.07 + .42 * gust, .05 * sin(uT * .8 + b.x * 4.)) * uWind;
  D += vec2(sin(uT * 2.1 + seed * 40.), cos(uT * 1.7 + seed * 27.)) * (.025 + .05 * gust) * uWind;
#ifndef FLAT
  D.x += .5 * uGs * exp(-pow((b.x - uGx) / .32, 2.));
  D += textureLod(uLean, vec2(b.x / uA, b.y), 0.).rg * vec2(1., 1. / uCt);
#endif
  return D * min(1., 1.25 / max(length(D), 1e-3));
}`;

export const PLANT_VS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${MOVE}
${WIND}
uniform float uSt;
out vec3 vN; out vec3 vRest; out vec4 vC; out vec4 vU; out vec3 vTint; out float vMove; out float vStir;
void main(){
  vec4 lt = textureLod(uLean, vec2(iA.x / uA, iA.y * uCt), 0.); vStir = min(1., length(lt.xy) * .7 + length(lt.zw) * .12);
  float loose = 1. - .45 * iB.w;
  vec2 D = leanAt(vec2(iA.x, iA.y * uCt), iB.z) * loose;
  vec3 n0, n; vRest = stand(vec2(0.), iB.y, n0); vec3 p = stand(D, iB.y, n);
  vN = n; vC = vec4(aC.rgb * aC.rgb, aC.a); vU = aU; vTint = iC; vMove = aU.z * aU.z * uTall * iA.w * .62 * loose;
  gl_Position = vec4(p.x / uA * 2. - 1., (p.y * uCt + p.z * uSt) * 2. - 1., clamp(p.y * uSt - p.z * uCt, -1., 2.) * .5 - .25, 1.);
}`;
export const PLANT_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${LIT}
${SKIES}
#if uWorld >= 12
${METAL}
#endif
in vec3 vN; in vec3 vRest; in vec4 vC; in vec4 vU; in vec3 vTint; in float vStir; out vec4 o;
void main(){
#if uWorld == 11
  { // painted, not lit: the skin's red is how wet the ink is, dry strokes let the paper through
    float dry = vnoise(vec2(vU.y * 9. + vU.x * 3., vU.x * 46.) + vRest.xy * 30.), a = vC.r * (.72 + .5 * dry) * smoothstep(.0, .25, vC.r + dry * .5 - .12);
    vec3 b = hanji(vRest.xy + vec2(0., vRest.z)); o = vec4(vC.g > vC.r * 1.5 ? mix(b, vec3(.74, .16, .10), vC.g) : wash(b, a * vTint.r), 1.); return;
  }
#endif
  vec3 n = normalize(vN); if (dot(n, uV) < 0.) n = -n;
  vec3 alb = vC.rgb * vTint;
  float sun = sunlit(vRest) * uCloud, ao = skylit(vRest), thin = vC.a; if (sun > .001) sun *= veil(vRest.xy - uSun * vRest.z);
  if (vU.w < .01) {                                   // bark and stone: grain, and growth on what faces up
    vec2 g = vRest.xy + vRest.z * vec2(.7, -.6); float a = fbm3(g * 34.), b = fbm3(g * 95. + 4.);
    if (uWorld == 10) { float c = vnoise(g * 58.), d2 = vnoise(g * 150. + 7.); alb *= (.55 + .9 * smoothstep(.2, .7, c)) * (.7 + .6 * d2); n = normalize(n + vec3(vnoise(g * 58. + vec2(.2, 0.)) - c, vnoise(g * 58. + vec2(0., .2)) - c, 0.) * 5.); }
    if (uWorld == 6 && vC.r > .3) {                     // sandstone: beds of unequal thickness, a few dark partings, cracks across them
      float z = vRest.z + .05 * fbm3(vRest.xy * 5.) + .25 * vRest.x * .3, bed = vnoise(vec2(z * 62., 3.)), part = smoothstep(.06, .0, abs(vnoise(vec2(z * 40., 9.)) - .5)), crack = smoothstep(.022, .0, abs(vnoise(g * 9. + 3.) - .5)) * step(.5, vnoise(g * 5.));
      alb *= mix(vec3(.62, .50, .46), vec3(1.22, 1.18, 1.10), bed) * (1. - .5 * part * (1. - n.z * .7)) * (1. - .55 * crack); a = mix(a, .5, .45);
    }
    n = normalize(n + vec3(a - .5, b - .5, 0.) * .9); alb *= .55 + a * .9 * (.6 + b * .8);
    alb = mix(alb, uGrow * (.6 + b), smoothstep(.62, .8, n.z * .75 + a * .45) * .9);
  }
#if uWorld >= 12
  if (vU.w > .87) {
    bool gem = vU.w < .97; float cut = 0., worn = fbm3(vRest.xy * 38. + vRest.z * 60.), R = gem ? .02 : thin > .5 ? .62 + .3 * worn : .10 + .20 * worn;
    if (!gem && thin > .5) { vec2 q = (vU.xy * 2. - 1.) * 1.12, e = dFdx(q) * -.55 + dFdy(q) * .83; e *= .035 / max(length(e), 1e-4); cut = (struck(q - e) - struck(q + e)) * smoothstep(.5, .1, length(fwidth(q))); alb *= .55 + .45 * smoothstep(.30, .55, worn); }   // tarnish sits in the low places
    n = normalize(n + (vec3(vnoise(vRest.xy * 60.), vnoise(vRest.xy * 60. + 9.), .5) - .5) * (gem ? 0. : (thin > .5 ? .10 : .03) + .16 * vStir));
    vec3 r = reflect(-uV, n); float face = max(0., dot(n, uV)), fr = pow(1. - face, 5.), shut = mix(.16, 1., ao) * (.45 + .55 * sun);
    vec3 c = gem ? alb * (.07 + 2.2 * pow(vnoise(n.xy * 5. + vRest.xy * 34.), 3.) + 1.3 * pow(max(0., dot(refract(-uV, n, .62), -uL)), 8.) * sun + .35 * room(normalize(vec3(-n.xy * 1.6, .7)), .1)) + room(r, .02) * mix(.09, 1., fr) * shut : mix(alb, vec3(1.), fr * .7) * room(r, R) * shut;
    float h = max(0., dot(n, normalize(uL + uV))); c += (gem ? vec3(1.) : alb * 1.4) * uSunC * sun * (pow(h, 240.) * 2.2 + (gem ? 0. : pow(h, 26.) * .32)); c *= 1. + .75 * cut; o = vec4(film(c * uCloud, vRest), 1.); return;
  }
#endif
  vec3 glow = vec3(0.);
#if uWorld >= 12
  if (vU.w > .70) { float face = max(0., dot(n, uV)); glow = room(reflect(-uV, n), .04) * mix(.045, .8, pow(1. - face, 5.)) * (.4 + .6 * sun) * ao; }      // glaze and pearl
#endif
#if uWorld == 15
  glow += alb * vec3(1.6, 2.1, 3.6) * (uStill > .5 ? 0. : shock(vRest.xy, uT)) * (.4 + .6 * n.z) + clouds(vRest.xy, 0.) * pow(1. - max(0., dot(n, uV)), 3.) * .4;
#endif
#if uWorld == 25
  if (vU.w > .38 && vU.w < .46) {                      // a facade or a roof: rows of windows, most of them dark
    if (n.z < .6) { vec2 w = vec2((vRest.x + vRest.y) * 118., vRest.z * 92.), i = floor(w), f = fract(w), h = hash22(i + floor(vRest.xy * 5.)); float in_ = step(.18, f.x) * step(f.x, .82) * step(.22, f.y) * step(f.y, .80); alb = mix(alb * .55, vec3(.006, .008, .014), in_); float street = exp(-vRest.z * 26.), k_ = fbm3(vRest.xy * 5.2 + 3.); alb += vec3(.020, .021, .034); glow = 1.25 * (mix(vec3(.07, .34, .52), vec3(.46, .10, .34), smoothstep(.40, .60, k_)) * (.035 + .16 * street)) * (1. - in_ * .6) + .10 * vec3(.5, .55, .8) * smoothstep(.93, .99, f.y) * step(.5, fract(i.y * .25)); glow += in_ * step(.88 - .50 * step(.80, hash11(i.y * 1.7 + floor((vRest.x + vRest.y) * 9.) * 5.1)), h.x) * .8 * (h.y > .80 ? vec3(.10, .62, 1.) : h.y > .68 ? vec3(1., .12, .55) : vec3(1., .56, .20)) * (.35 + .9 * h.y) * .85; }
    else {                                              // roofs: sheets of seamed metal, strips of felt lapped one over the next, pale slabs, gravel, told apart by the block they lie on
      vec2 g = vRest.xy; float kind = fract(alb.r * 61.7 + alb.b * 23.1), j = 0.; vec3 base = alb;
      if (kind < .3) { float w = abs(fract(g.x * 74.) - .5); alb = base * 1.5 + vec3(.012, .016, .024); n = normalize(n + vec3((fract(g.x * 74.) - .5) * smoothstep(.36, .5, w) * 2.4, 0., 0.)); alb *= .8 + .4 * smoothstep(.30, .5, w); glow += vec3(.05, .07, .11) * smoothstep(.40, .5, w); }
      else if (kind < .55) { float s_ = abs(fract(g.y * 26. + .25 * step(.5, fract(g.x * 5.))) - .5), l_ = smoothstep(.40, .47, s_); alb = (base * 1.15 + vec3(.010, .014, .026)) * (.85 + .25 * vnoise(g * 260.)) * (.86 + .28 * hash11(floor(g.y * 26.) + 3.)); alb = mix(alb, base * .45, l_); glow += vec3(.030, .040, .062) * smoothstep(.34, .40, s_) * (1. - l_); }
      else if (kind < .8) { vec2 t = abs(fract(g * 30.) - .5); j = smoothstep(.45, .49, max(t.x, t.y)); alb = (base * 1.3 + vec3(.040, .037, .034)) * (.78 + .30 * hash22(floor(g * 30.)).x + .25 * (fbm3(g * 40.) - .5)) * (1. - .6 * j); }
      else alb = base * (.55 + 1.0 * smoothstep(.35, .8, vnoise(g * 330.)));
      alb *= .74; float s1 = smoothstep(.46, .74, fbm3(vec2(g.x * 3.4, g.y * 3.0) + 3.)), s2 = smoothstep(.46, .74, fbm3(vec2(g.x * 3.4, g.y * 3.0) + 17.)), s3 = smoothstep(.52, .76, fbm3(vec2(g.x * 4., g.y * 3.4) + 31.));
      vec3 spill = vec3(.05, .62, .95) * s1 + vec3(.95, .08, .52) * s2 + vec3(1., .42, .12) * s3 * .6; glow += spill * (alb * 1.5 + .012) * (.65 + .7 * max(0., dot(n, normalize(vec3(-.5, .6, .5))))) * exp(-max(0., vRest.z - .16) * 5.);   // signs all round tint the roofs that lie among them
    }
  }
#endif
#if uWorld == 25
  if (vU.w > .83 && vU.w < .87) {                      // the station: ribs over panes, lit from the hall below
    vec2 g = vRest.xy; float rib = smoothstep(.36, .42, abs(fract(g.x * 46.) - .5)), purlin = smoothstep(.40, .45, abs(fract(vRest.z * 95.) - .5)); vec2 pane = floor(vec2(g.x * 46. + .5, vRest.z * 95. + .5)); vec3 inside = vec3(1., .56, .22);
    glow = glow * .30 + inside * (.05 + .22 * pow(hash22(pane).x, 2.)) * (1. - max(rib, purlin * .7)) + vec3(.10, .11, .14) * rib * n.z; alb *= .6;
  }
  if (vU.w > .60 && vU.w < .64) { vec2 w = abs(fract(vRest.xy * vec2(84., 84.)) - .5); float bar = smoothstep(.36, .42, max(w.x, w.y)); glow = alb * (.55 + 1.5 * pow(hash22(floor(vRest.xy * 84.)).x, 2.)) * (1. - .92 * bar); alb = vec3(.02); thin = 0.; }   // a skylight: panes over a lit stair
#endif
#if uWorld >= 16
  if (thin > .9) { float face = max(0., dot(n, uV)); glow = mix(alb * 1.15, vec3(1.), .62 * pow(face, 3.) * step(vU.w, .35)) * (uWorld == 24 ? 1.7 : 1.5); alb *= .05; thin = 0.; }   // lit glass: white-hot along the middle
#endif
#if uWorld == 14
  if (thin > .9) { alb *= .1; glow = vec3(3.6, 1.35, .26) * (1.6 + 1.6 * sin(uT * (.8 + 2. * vnoise(vRest.xy * 3.)) + vRest.x * 40.)); thin = 0.; }                              // fairy lights
#endif
  if (uWorld == 2) { glow = alb * thin * (.10 + 1.7 * vStir) * smoothstep(.45, 1., vU.x); thin = 0.; }
  if (uWorld == 4) glow = alb * ember(vRest, n) * ao;
  if (uWorld == 10) { glow = alb * thin * 1.6 * smoothstep(.1, .9, vU.x) * (.8 + .2 * sin(uT * .8 + vRest.x * 9.)); thin = 0.; }
  o = vec4(film(shade(alb, n, vRest, thin, vU.w, sun, ao) + glow, vRest), 1.);
}`;
export const GROUND_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${LIT}
${SKIES}
#if uWorld >= 12
${METAL}
#endif
#if uWorld >= 16
${CRAFT}
${WORKS}
#endif
in vec2 vUv; out vec4 o;
uniform vec3 uG0, uG1, uG2;
void main(){
  float pond = 0.;                                      // how much of the sky the floor mirrors here (kept for the light tier)
  vec3 p = vec3(vUv.x * uA, vUv.y / uCt, 0.);
  float m = fbm(p.xy * 26.), f = fbm3(p.xy * 90.);
  vec3 alb = mix(mix(uG0, uG1, smoothstep(.3, .6, m)), uG2, smoothstep(.55, .85, f) * .7);
  vec3 n = normalize(vec3((fbm3(p.xy * 60. + 3.) - .5) * 1.4, (fbm3(p.xy * 60. + 9.) - .5) * 1.4, 1.));
  float gloss = .05; vec3 glow = vec3(0.);
  if (uWorld == 2) {                                   // sand in ripples
    vec2 q = p.xy + vec2(vnoise(p.xy * 5.), vnoise(p.xy * 5. + 9.)) * .035; float w = q.x * 58. + q.y * 8.;
    n = normalize(vec3(-cos(w) * .62, 0., 1.) + vec3(n.xy * .35, 0.)); alb *= .80 + .20 * sin(w);
  }
  ${GROUNDS}
  o = vec4(film(shade(alb, n, p, 0., gloss, sunlit(p) * uCloud * veil(p.xy), skylit(p)) + glow, p), uStill > .5 && uWorld >= 9 ? 1. - (uWorld == 10 ? 1. : pond) : 1.);
}`;

/** The light tier (weak devices): the plants are drawn once, with how far each point moves per unit of lean beside the picture, and every frame bends that instead of the geometry. */
export const REACH_FS = `#version 300 es
precision highp float;
in float vMove; out vec4 o; void main(){ o = vec4(vMove * 4., 0., 0., 1.); }`;
export const BEND_FS = `#version 300 es
precision highp float;
#define FLAT
${GLSL_COMMON}
${WIND}
${VEIL}
${LAVA}
${SKIES}
in vec2 vUv; out vec4 o; uniform sampler2D uPic, uReach; uniform float uCloud, uRefCloud, uExp;
void main(){
  vec2 p = vUv * vec2(uA, 1.), q = p;
#if uWorld < 12
  vec2 D = (leanAt(p, vnoise(p * 3.) * .3) * vec2(1., uCt) - vec2(.07 * uWind, 0.)) * .7;
  vec2 e = min(vUv, 1. - vUv); D *= smoothstep(0., .05, min(e.x * uA, e.y));      // nothing to pull in from outside the picture
  for (int i = 0; i < 3; i++) q = p - D * texture(uReach, q / vec2(uA, 1.)).r * .25;
#endif
#if uWorld == 11
  { float low = smoothstep(.30, .16, p.y) * smoothstep(0., .03, p.y); low *= smoothstep(.34, .16, abs(p.x - uA * .66)); q += low * vec2(.0052 * sin(uT * .9 + p.y * 26.) + .012 * sin(uT * .33), .0046 * sin(uT * .75 + p.x * 3.1)); }      // the shallows slide, the skiff rides on them
#endif
  vec3 c = texture(uPic, clamp(q / vec2(uA, 1.), .001, .999)).rgb;      // from 12 on nothing on the board bends
#if uWorld == 4
  { // the melt goes on flowing in the picture: two copies slide along the stream and take turns, each fading out before it jumps back
    vec2 g = vec2(p.x, p.y / uCt); float in_ = smoothstep(1.15, .45, course(g)) * smoothstep(.10, .45, c.r - c.b);
    if (in_ > .01) {
      float a = fract(uT * .11), b = fract(uT * .11 + .5), e = .02; vec2 t = vec2(course(g + vec2(0., e)) - course(g - vec2(0., e)), course(g - vec2(e, 0.)) - course(g + vec2(e, 0.))); t = normalize(vec2(abs(t.x) + 1e-3, t.y * sign(t.x)));
      vec2 d = t * vec2(1. / uA, uCt) * .16; vec3 x = texture(uPic, clamp(vUv - d * (a - .5), .001, .999)).rgb, y = texture(uPic, clamp(vUv - d * (b - .5), .001, .999)).rgb;
      vec3 f = mix(x, y, abs(a * 2. - 1.)); c = mix(c, f * (.94 + .10 * sin(uT * 1.1 + p.x * 5.)), in_ * smoothstep(.05, .35, f.r - f.b));
    }
  }
#endif
#if uWorld == 9
  { // the picture holds the lights as they stood at rest: brighten and dim it by how they have moved since
    float ice = 1. - texture(uPic, clamp(q / vec2(uA, 1.), .001, .999)).a; vec2 g = vec2(p.x, p.y / uCt); vec3 f = curtains(g, 0.);
    c = mix(c, c * .35 + pow(f / (f + .55), vec3(.6)) * .85, ice * .85); c *= 1. + .5 * (1. - ice) * (curtains(g, 1.) - .25);
  }
#elif uWorld == 11
  { // the mist goes on drifting through the picture, over the middle ground only
    float m = fbm3(vec2(p.x * 1.6 - uT * .02, p.y * 4.5)), lie = smoothstep(.44, .70, m) * exp(-pow((p.y - .47) / .14, 2.)) * (1. - .6 * smoothstep(.25, .5, abs(vUv.x - .5))); c = mix(c, vec3(.935, .905, .835), .75 * lie);
    vec2 w = fall(vec2(p.x, p.y), uT); c = mix(c, c * .25 + .75 * wash(vec3(.93, .90, .83), w.y * .55), w.x * (1. - lie));
  }
#elif uWorld == 13
  c *= veil(vec2(p.x, p.y / uCt)) / .85;
#elif uWorld == 14
  { float hot = smoothstep(.62, .9, c.r) * smoothstep(.42, .1, c.b) * smoothstep(.3, .5, c.g); c *= 1. + hot * .30 * sin(uT * (1. + 2. * vnoise(p * 3.)) + p.x * 40.); }
#elif uWorld == 24 || uWorld == 25 || uWorld == 26
  { // what glows by itself was marked in the picture: signals run along the copper, cars along the streets, the river glitters
    float w = 1. - texture(uPic, clamp(q / vec2(uA, 1.), .001, .999)).a; vec2 g = vec2(p.x, p.y / uCt);
#if uWorld == 24
    float s = fract((g.x + g.y * .8) * 1.5 - uT * .32), s2 = fract((g.x - g.y * .8) * 1.1 + uT * .23 + .4); c += c * w * (1.5 * exp(-s * 9.) + 1.1 * exp(-s2 * 9.) - .22);
#elif uWorld == 25
    vec2 m_ = vec2(uA, 1. / uCt), a = (g - m_ * .5) / .30 + .5, f = (fract(a) - .5) * .30, e = .15 - abs(f); bool ax = e.y < e.x; float lane = ax ? f.y : f.x, side = sign(lane), row = floor((ax ? g.y - m_.y * .5 : g.x - m_.x * .5) / .30 + 1.), t = (ax ? g.x : -g.y) * side * 3.2 - uT * .62 * (.7 + .6 * hash11(row + side * 3. + (ax ? 7. : 0.))) + hash11(row * 3. + side); float k = floor(t), z = fract(t); float car = step(.30, hash11(k + row * 9.)) * smoothstep(.0, .012, z - .5) * exp(-(z - .5) * 7.); if (w > .02 && w < .52) c += w * 2. * car * (side > 0. ? vec3(1., .86, .62) : vec3(1., .10, .06)) * 2.1; else c *= 1. + w * (.10 + .55 * pow(.5 + .5 * sin(atan(g.y - m_.y * .5, g.x - m_.x * .5) - uT * 1.3), 4.));
#else
    vec2 i = floor(vec2(g.x * 8. / .052, g.y * 8. / .052)); float tw = step(.93, fract(hash22(vec2(i.x, i.y + floor(uT * 2.))).x + uT * .1)); c += w * tw * vec3(.55, .30, .32) * .8;
#endif
  }
#elif uWorld >= 16
  { // the light over the table wanders a little, and a slow sheen crosses what is polished
    float lum = dot(c, vec3(.3, .59, .11)), along_ = p.x + p.y * .45, band = uWorld == 22 ? pow(.5 + .5 * cos((along_ - uT * .42) * 3.1), 10.) : exp(-pow((along_ - fract(uT * .045) * (uA + 1.8) + .4) / .20, 2.)); c *= 1. + band * (uWorld == 16 ? .10 : uWorld == 18 ? .16 : uWorld == 22 ? .22 + 1.1 * smoothstep(.10, .42, c.r - c.g) : .08 + .30 * smoothstep(.25, .8, lum)) + .05 * sin(uT * .5 + p.x * 1.7);
  }
#elif uWorld == 12
  { // light travels over polished things: what is bright flares as the band goes by, and glitters where the dice have been
    float lum = dot(c, vec3(.3, .59, .11)), band = exp(-pow((p.x + p.y * .5 - fract(uT * .055) * (uA + 1.6) + .3) / .14, 2.)), st = min(1., length(textureLod(uLean, vUv, 0.).zw) * .10 + length(textureLod(uLean, vUv, 0.).xy) * .6);
    vec2 g = floor(p * 90.); float tw = pow(.5 + .5 * sin(uT * (1.5 + 3. * hash22(g).x) + 40. * hash22(g + 5.).x), 12.); c += c * smoothstep(.45, .9, lum) * (.30 * band + .35 * tw * (.3 + st * 2.)); c *= 1. + .30 * st;
  }
#elif uWorld == 10
  { // the clouds of dust breathe in the picture; the near stars pass over them
    float sky = 1. - texture(uPic, clamp(q / vec2(uA, 1.), .001, .999)).a;
    float away = length(p - vec2(uA * .89, .86));
    if (sky > .9 && away > .26) {
      vec2 r = q + smoothstep(.50, .85, away) * (vec2(vnoise(p * 2.3 + uT * .05), vnoise(p * 2.3 + 9. - uT * .04)) - .5) * .05; vec4 far = texture(uPic, clamp(r / vec2(uA, 1.), .001, .999)); c = mix(c, far.rgb, step(far.a, .02));
      vec3 f = stars(vec2(p.x, p.y / uCt), uT, 0, 2) * uExp; c += pow(f / (f + .8), vec3(.5)) * step(.004, max(f.r, f.b)) * smoothstep(.004, .05, max(f.r, f.b));
    }
  }
#endif
#if uWorld == 15
  { // the clouds turn, lightning stands in them, and the charge runs round in the silver
    float w = 1. - texture(uPic, clamp(q / vec2(uA, 1.), .001, .999)).a; vec2 g = vec2(p.x, p.y / uCt), z = dais(g); vec3 f = vec3(0.);
    if (w > .5) { // two copies of the clouds slide round the floor in turn
      float a = fract(uT * .05), b = fract(uT * .05 + .5); vec2 d = normalize(vec2(-(g.y - .5 / uCt), g.x - uA * .5)) * vec2(1. / uA, uCt) * .13; vec4 x = texture(uPic, clamp(vUv - d * (a - .5), .001, .999)), y = texture(uPic, clamp(vUv - d * (b - .5), .001, .999)); x.rgb = mix(c, x.rgb, step(x.a, .1)); y.rgb = mix(c, y.rgb, step(y.a, .1));
      c = mix(c, mix(x.rgb, y.rgb, abs(a * 2. - 1.)), smoothstep(.10, .22, length(z) - .95)); }
    if (w > .01) f = bolts(g, uT) * w;
    if (w < .99) { float l = length(z), a = atan(z.y, z.x) / 6.28318; vec2 m = cracks(l, a); c += (vec3(.20, .50, 1.) * m.x * max(0., charge(m.y, l, uT) - charge(m.y, l, 2.)) * .8 + c * vec3(1.1, 1.5, 2.4) * shock(g, uT) + c * .14 * sin(a * 12.566 - uT * .7) * step(.68, l) * step(l, .82)) * (1. - w); } c += f * uExp * .75; c *= 1. + .25 * (uCloud - uRefCloud);
  }
#endif
#if uWorld < 12
  { // where a die lies or has just struck, the growth catches more light; the picture itself holds still
    vec4 l = textureLod(uLean, vUv, 0.); float st = min(1., length(l.xy) * .7 + length(l.zw) * .10), lum = dot(c, vec3(.3, .59, .11));
    c += c * st * (uWorld == 2 ? vec3(.5, 1.5, 1.7) * smoothstep(.03, .3, lum) * 1.3 : vec3(.30, .27, .20)) * (uWorld == 11 ? 0. : 1.);
  }
#endif
  if ((uWorld > 0 && uWorld < 4) || uWorld == 7) c *= mix(1., veil(vec2(p.x, p.y / uCt)) / .85, uWorld == 1 ? .6 : .45);
  o = vec4(c * (1. + (uCloud - uRefCloud) * .5), 1.);
}`;

/** What drifts in the air or the water: pollen and seeds, fireflies, marine snow. The dice stir it. */
export const MOTE_VS = `#version 300 es
precision highp float;
${GLSL_COMMON}
uniform float uA, uT, uPx; uniform vec2 uRes; uniform sampler2D uLean; out vec2 vQ; out float vK;
void main(){
  float id = float(gl_InstanceID); vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  float a = hash11(id * 1.7 + 1.), b = hash11(id * 3.1 + 5.), c = hash11(id * 5.3 + 2.);
  vec2 go = uWorld == 4 ? vec2(.02, .10) : uWorld == 5 ? vec2(.03, -.05) : uWorld == 6 ? vec2(.16, .02) : uWorld == 2 || uWorld == 3 ? vec2(.012, -.010) : uWorld == 1 ? vec2(.006, .004) : vec2(.05, .008);
  vec2 p = fract(vec2(a, b) + go * uT * (.5 + c) + vec2(sin(uT * (.3 + c * .4) + a * 30.), cos(uT * (.25 + a * .4) + b * 30.)) * .02);
  vec4 l = textureLod(uLean, p, 0.); p += l.xy * vec2(1. / uA, 1.) * .05;
  float stir = min(1., length(l.zw) * .12 + length(l.xy) * .4);
  float blink = uWorld == 1 || uWorld == 4 ? smoothstep(.35, 1., .5 + .5 * sin(uT * (.7 + c) + id * 2.4)) : .6 + .4 * sin(uT * (.5 + c) + id);
  vK = blink * (uWorld == 4 ? .5 + stir : uWorld == 2 ? .30 + .5 * c * c + stir : uWorld == 1 ? 1. : .55);
  float s = (uWorld == 4 ? 7. + 5. * c : uWorld == 1 ? 15. : uWorld == 2 ? 2.2 + 5. * c * c * c : 2.6 + 2. * c) * uPx;
#if uWorld == 7
  // a petal: it slides from side to side as it falls and turns its face to and away from the light
  p = fract(vec2(a, b) + vec2(.030, -.022) * uT * (.6 + c) + vec2(sin(uT * (.5 + c * .5) + a * 30.), .4 * cos(uT * (.6 + a * .5) + b * 30.)) * .035) * 1.12 - .06; l = textureLod(uLean, p, 0.); p += l.xy * vec2(1. / uA, 1.) * .16;
  float turn = uT * (.5 + c) + a * 40. + l.x * 3., face = cos(uT * (1.1 + b) + c * 30.); q = q * (6. + 3.5 * c); q.y *= .25 + .75 * abs(face); q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q;
  vK = .72 + .28 * face; vQ = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.; gl_Position = vec4(p * 2. - 1. + q * uPx * 2. / uRes, 0., 1.); return;
#endif
#if uWorld == 15
  // rain: short slanted strokes
  p = fract(vec2(a, b) + vec2(-.42, -1.9) * uT * (.8 + .5 * c)) * 1.1 - .05; vK = (.35 + .65 * c) * .8; vQ = q; q = vec2(q.x * .8 + q.y * 3.2 * .42 / 1.9 * uA, q.y * (9. + 7. * c)); gl_Position = vec4(p * 2. - 1. + q * uPx * 2. / uRes, 0., 1.); return;
#endif
#if uWorld == 11
  // cranes: they cross the paper in a loose file, slow beats and long glides, and the air of a roll lifts them
  float u = fract(.18 + id * .075 + .035 * sin(id * 4.7) + uT * .011), big = (.030 + .034 * fract(id * .618 + .2)) * (uA > 1.6 ? 1. : .84); p = vec2(u * 1.3 - .15, .80 + .05 * sin(id * 2.6) + .05 * sin(u * 5. + .6) + .006 * sin(uT * .7 + id)); l = textureLod(uLean, clamp(p, 0., 1.), 0.); p.y += .10 * length(l.xy);
  float beat = uT * (2.1 + .5 * c) + id * 1.9 + l.w; vK = .22 + .72 * sin(beat) * (.35 + .65 * smoothstep(-.2, .5, sin(uT * .31 + id * 1.3))); q *= vec2(1.75, 1.6); vQ = q; vK += .42 * sin(id * 2.4); { float lean = .16 * sin(id * 1.9 + .5) + .12 * cos(u * 5. + .6); q = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * q; } gl_Position = vec4(p * 2. - 1. + q * big * vec2(1. / uA, 1.) * 2. + vec2(0., -.02 * vK), 0., 1.); return;
#endif
  vQ = q; gl_Position = vec4(p * 2. - 1. + q * s * 2. / uRes, 0., 1.);
}`;
export const MOTE_FS = `#version 300 es
precision highp float;
in vec2 vQ; in float vK; out vec4 o; uniform vec3 uMote;
#if uWorld == 11
// one wing, from the shoulder: x along the span, y the depth behind the leading edge. Bare paper in front, black feathers behind and at the tip, slit like fingers
void wing(vec2 q, float a, float L, float shade, inout vec4 c){
  float up = a < 0. ? min(a, -.09) : max(a, .09); vec2 r = q - vec2(.20, .03); float s = r.y / (L * up), y = .10 * s * s - .46 * s * (1. - .35 * s) * step(0., s) - r.x; if (s < -.05 || s > 1.05) return;
  float slit = .5 + .5 * cos(y * 44. + s * 6.), tip = smoothstep(.45, 1., s), chord = .46 * smoothstep(-.05, .05, s) * sqrt(max(0., 1. - pow(max(s, 0.), 3.))) * (1. - .16 * slit), px = .03;
  float in_ = smoothstep(-px, px, y) * smoothstep(px, -px, y - chord) * (1. - tip * .75 * smoothstep(.55, 1., slit) * smoothstep(.75, .95, s)), black = smoothstep(.52, .62, y / max(chord, .01) + .75 * smoothstep(.70, .95, s) + .05 * slit), rim = smoothstep(.05, .01, y);
  vec3 k = mix(vec3(.97, .95, .90) * shade, vec3(.10, .10, .11), max(black * (.80 + .20 * slit), rim * .65)); k = mix(k, k * .82, smoothstep(.7, 1., slit) * (1. - black)); c = mix(c, vec4(k, 1.), in_);
}
#endif
void main(){
#if uWorld == 11
  { vec4 c = vec4(0.); vec2 q = mat2(.998, -.06, .06, .998) * vQ; float sn = sin(vK), cn = cos(vK) * .42; wing(q - vec2(.07, .02), sn + cn, 1.28, .84, c);   // seen from a little above: the far wing reaches up, the near one down
    // legs, body, neck, head: long strokes
    float legs = smoothstep(.050, .022, abs(q.y + .035 + .03 * q.x - .05 * (q.x + .4) * (q.x + .4))) * step(-1.45, q.x) * step(q.x, -.4); c = mix(c, vec4(.12, .12, .13, 1.), legs);
    float nx = clamp((q.x - .35) / .85, 0., 1.), ny = .10 * nx * nx + .055 * sin(nx * 6.283), nk = smoothstep(.095 - .03 * nx, .050 - .02 * nx, abs(q.y - ny)) * step(.35, q.x) * step(q.x, 1.2); c = mix(c, vec4(.13, .13, .14, 1.), nk);
    float b = length(vec2(q.x * 1.02 / .56, (q.y + .01 + .05 * q.x * q.x) / .15)); c = mix(c, vec4(mix(vec3(.97, .95, .90), vec3(.35), smoothstep(.72, 1., b) * step(q.y, .06)), 1.), smoothstep(1.08, .96, b));
    float hd = length((q - vec2(1.20, .125)) * vec2(.8, 1.)); c = mix(c, vec4(mix(vec3(.93), vec3(.72, .13, .08), smoothstep(.0, .03, q.y - .13)), 1.), smoothstep(.075, .05, hd));
    float bill = smoothstep(.03, .01, abs(q.y - .115 + .10 * (q.x - 1.25)) + .05 * max(0., q.x - 1.45)) * step(1.25, q.x) * step(q.x, 1.62); c = mix(c, vec4(.30, .29, .27, 1.), bill);
    wing(q, sn - cn, 1.36, 1., c); o = vec4(c.rgb * c.a, c.a); return; }
#endif
#if uWorld == 7
  float w = .72 * sqrt(max(0., 1. - pow(abs(vQ.x * .98 - .08), 2.4))) * (.72 + .28 * vQ.x), k = smoothstep(w, w - .14, abs(vQ.y)) * smoothstep(.96, .82, vQ.x + .38 * (1. - min(1., abs(vQ.y) * 5.)));
  o = vec4(uMote * vK * mix(.82, 1.05, vQ.x * .5 + .5), 1.) * k; return;
#endif
  #if uWorld == 15
  o = vec4(uMote * vK * (1. - abs(vQ.x)) * (1. - vQ.y * vQ.y), 0.); return;
#endif
  float r = length(vQ); if (r > 1.) discard; float a = uWorld == 1 || uWorld == 4 ? exp(-r * r * 90.) * 1.4 + pow(1. - r, 3.) * .28 : (1. - r) * (1. - r); o = vec4(uMote * a * vK, 0.); }`;

/** Where a die stands it takes the light: a dark seat under it and a soft shadow away from the sun, laid over the plants. Multiplied into the picture. */
export const SEAT_VS = `#version 300 es
precision highp float;
uniform vec3 uDie[8]; uniform float uA, uR; out vec2 vP; out float vK;
void main(){ vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.; vec3 d = uDie[gl_InstanceID]; vP = q * 2.6; vK = d.z; vec2 p = d.xy + vP * uR; gl_Position = vec4(p.x / uA * 2. - 1., p.y * 2. - 1., 0., 1.); }`;
export const SEAT_FS = `#version 300 es
precision highp float;
uniform float uFall, uSeat, uRun; uniform vec3 uDark; in vec2 vP; in float vK; out vec4 o;
float box(vec2 p, float r){ vec2 q = abs(p) - r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
void main(){
  // lengths in half dice: the seat hugs the die (rounded, since a die may lie at any angle), the shadow falls to the lower right and softens as it goes
  float seat = smoothstep(.20, -.12, box(vP - vec2(.10, -.14), .46) - .46), fall = 0.;
  for (int i = 0; i < 9; i++) { float k = float(i) / 8.; fall = max(fall, smoothstep(.16 + .34 * k, -.16, box(vP - vec2(.26, -.38) * (.8 + uRun * k), .40) - .46) * (1. - .35 * k)); }
  float s = max(seat * uSeat, fall * uFall) * vK * smoothstep(2.6, 2., max(abs(vP.x), abs(vP.y)));
  o = vec4(mix(vec3(1.), uDark, s), 1.);
}`;

/** The board's place as a constant of the program: only its own ground, light and air are compiled. */
export const at = (place: number, src: string) => src.replace("#version 300 es\n", `#version 300 es\n#define uWorld ${place}\n`);
