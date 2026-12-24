import { GLSL_COMMON } from "../../gl";
import { SPLAT_UNIFORMS } from "../../kit";

/**
 * What the dice leave behind on ground that nothing grows on (Lv.3): furrows in sand, frost on ice, embers opening in a lava crust. One small field holds how
 * deep each spot is marked; it fades over some seconds. It is laid over the finished picture, so both tiers have it.
 */
export const MARKED = new Set([3, 4, 5, 6, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27]);

export const MARK_STEP_FS = `#version 300 es
precision highp float;
${SPLAT_UNIFORMS}
in vec2 vUv; out vec4 o; uniform sampler2D uS; uniform vec2 uTexel; uniform float uA, uKeep;
void main(){
  float c = texture(uS, vUv).r, avg = (texture(uS, vUv - vec2(uTexel.x, 0.)).r + texture(uS, vUv + vec2(uTexel.x, 0.)).r + texture(uS, vUv - vec2(0., uTexel.y)).r + texture(uS, vUv + vec2(0., uTexel.y)).r) * .25;
  c = mix(c, avg, .012) * uKeep; vec2 p = vUv * vec2(uA, 1.);
  for (int i = 0; i < MAXS; i++) { if (i >= uN) break; vec4 s = uSplatA[i]; float r = length(p - s.xy) / s.z; c = max(c, s.w * smoothstep(1., .25, r)); }
  o = vec4(c, 0., 0., 1.);
}`;

/** Drawn with (ONE, SRC_ALPHA): alpha darkens what is there, rgb adds light. */
export const MARK_FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
in vec2 vUv; out vec4 o; uniform sampler2D uS; uniform vec2 uTexel; uniform float uA, uT;
float at(vec2 q){ return texture(uS, q).r; }
void main(){
  float m = at(vUv); vec2 p = vUv * vec2(uA, 1.);
  vec2 g = vec2(at(vUv + vec2(uTexel.x, 0.)) - at(vUv - vec2(uTexel.x, 0.)), at(vUv + vec2(0., uTexel.y)) - at(vUv - vec2(0., uTexel.y)));
#if uWorld >= 20 && uWorld <= 22
  { vec2 t = uTexel * 2.5; m = (2. * m + at(vUv + t) + at(vUv - t) + at(vUv + vec2(t.x, -t.y)) + at(vUv + vec2(-t.x, t.y))) / 6.; g = vec2(at(vUv + vec2(t.x, 0.)) - at(vUv - vec2(t.x, 0.)), at(vUv + vec2(0., t.y)) - at(vUv - vec2(0., t.y))); }   // a mirror shows every step of a coarse field
#endif
  if (m < .004 && dot(g, g) < 1e-6) { o = vec4(0., 0., 0., 1.); return; }
#if uWorld == 4
  // the crust breaks where it was struck: melt shows in the cracks, white-hot first, then red, then dark again
  vec2 q = p * 17. + (vec2(fbm3(p * 9.), fbm3(p * 9. + 5.)) - .5) * 1.6; float a = 9., b = 9.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = floor(q) + vec2(i, j); float d = length(c + .15 + .7 * hash22(c) - q); if (d < a) { b = a; a = d; } else b = min(b, d); }
  float line = smoothstep(.05 + .20 * m, 0., b - a), heat = m * m * (3. - 2. * m);
  o = vec4((vec3(.95, .20, .02) + vec3(.35, .55, .14) * smoothstep(.45, .95, m)) * line * smoothstep(.02, .4, m) + vec3(.30, .05, .005) * heat * .55, 1.);
#elif uWorld == 5 || uWorld == 9
  // frost feathers out from the blow: needles along three axes, broken by noise
  float s = 0.; for (int k = 0; k < 3; k++) { float t = float(k) * 1.0472 + .35; mat2 R = mat2(cos(t), sin(t), -sin(t), cos(t)); vec2 q = R * p; q += .05 * (vec2(fbm3(q * 8.), fbm3(q * 8. + 4.)) - .5); s = max(s, vnoise(vec2(q.x * 30., q.y * 105.)) * (.55 + .6 * vnoise(q * 17. + float(k) * 5.))); }
  float frost = smoothstep(1.02 - .75 * m, 1.12 - .62 * m, s + .22 * fbm3(p * 60.)) * smoothstep(.02, .25, m);
  frost = frost * .55 + .30 * smoothstep(.10, .9, m) * (.5 + fbm3(p * 44.)); o = vec4(vec3(.55, .66, .76) * frost * .55, 1. - frost * .5);
#elif uWorld == 11 || uWorld == 23
  // a wet brush set down on paper: the ink creeps along the fibres and dries with a dark rim
  mat2 R1 = mat2(.80, .60, -.60, .80), R2 = mat2(.36, .93, -.93, .36); vec2 w = p + .060 * (vec2(fbm3(p * 7.), fbm3(p * 7. + 5.)) - .5), u = w + .012 * (vec2(fbm3(R1 * p * 41.), fbm3(R2 * p * 43. + 5.)) - .5); float edge = m + .42 * (fbm3(R1 * u * 9.) - .5) + .16 * (fbm3(R2 * u * 31.) - .5), wet = smoothstep(.10, .55, edge), rim = smoothstep(.08, .16, edge) * smoothstep(.34, .18, edge);
  float ink = clamp((.05 * wet + .15 * rim + .05 * smoothstep(.55, .95, edge)) * smoothstep(.01, .12, m), 0., .6); o = vec4((uWorld == 23 ? vec3(.10, .045, .022) : vec3(.075, .078, .085)) * ink, 1. - ink);
#elif uWorld == 15
  // the blow lets the charge out of the stone: thin arcs creep along the grain from where the die struck and die away
  vec2 q = p * 11. + 1.1 * (vec2(fbm3(p * 8. + floor(uT * 7.) * 1.3), fbm3(p * 8. + 5.)) - .5); float a = 9., b = 9.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = floor(q) + vec2(i, j); float d = length(c + .1 + .8 * hash22(c) - q); if (d < a) { b = a; a = d; } else b = min(b, d); }
  float e = b - a, on = smoothstep(.10, .5, m) * smoothstep(.35, .6, vnoise(p * 9. + floor(uT * 7.) * 2.1) + .35 * m); o = vec4(vec3(.55, .74, 1.) * smoothstep(.055, .0, e) * on * .85 + vec3(.10, .22, .62) * (.35 * m * m + .5 * exp(-e * 9.) * on), 1.);
#elif uWorld == 13 || uWorld == 14 || uWorld == 16 || uWorld == 18
  // cloth and wool give way and slowly come back
  g *= 1.5; float lit = dot(g, vec2(.62, -.78)); o = vec4((uWorld == 13 ? vec3(.40, .36, .30) : uWorld == 14 ? vec3(.42, .05, .05) : vec3(.16, .15, .13)) * clamp(lit, 0., .4), 1. - clamp(-lit * 1.5, 0., .5) - m * .16);
#elif uWorld == 19
  // the light goes into the stone and runs along its old breaks, further than the blow itself
  vec2 c = mat2(.85, -.52, .52, .85) * p, l = c * vec2(1.2, 2.6) + 1.3 * (vec2(fbm3(p * 2.6), fbm3(p * 2.6 + 9.)) - .5); float v = abs(fbm3(l) - .5), w = abs(fbm3(l * 2.3 + 5.) - .5), run = smoothstep(.0, .30, m);
  o = vec4((vec3(1., .80, .52) * (smoothstep(.016, .0, v) + .5 * smoothstep(.014, .0, w)) * run * .30 + vec3(.10, .085, .065) * m * m) * .5, 1. - .12 * m);
#elif uWorld == 17
  // the polish warms under the blow, along the grain
  float s = .55 * vnoise(vec2(p.x * 9., p.y * 210.)) + .45 * vnoise(vec2(p.x * 4., p.y * 70.)); o = vec4(vec3(.62, .34, .12) * m * smoothstep(.42, .80, s) * .8, 1. - .16 * m);
#elif uWorld == 24 || uWorld == 25
  // the blow lights the grid: a front runs outward along right angles only
  vec2 q = p * (uWorld == 24 ? 32. : 22.), f = abs(fract(q) - .5); float line = smoothstep(.20, .10, length(f - .0)), front = smoothstep(.10, .30, m) * smoothstep(.95, .45, m); vec3 c = mix(vec3(.05, .80, 1.), vec3(1., .10, .60), step(.5, vnoise(floor(q) * .45)));
  o = vec4(c * (line * front * (uWorld == 24 ? .75 : 0.) + (uWorld == 24 ? .10 : .26) * front + .14 * m * m), 1.);
#elif uWorld == 26
  // squares pop like sparks, on the grid of the world's own pixels
  vec2 q = floor(p * 58.), h = hash22(q); float k = at((q + .5) / 58. / vec2(uA, 1.)), on = step(.72, h.x) * smoothstep(.12, .25, k) * step(fract(h.y + uT * 1.6), .55); vec2 f = abs(fract(p * 58.) - .5); on *= step(max(f.x, f.y), .12 + .36 * k);
  vec3 c = h.y > .66 ? vec3(1., .80, .25) : h.y > .33 ? vec3(1., .34, .52) : vec3(.35, .92, 1.); o = vec4(c * on * .95, 1. - on);
#elif uWorld >= 20 && uWorld <= 22
  // struck metal keeps a warm bloom of light that sinks back; the plate itself does not move
  vec3 c = uWorld == 20 ? vec3(1., .74, .32) : uWorld == 21 ? vec3(.82, .90, 1.) : vec3(1., .62, .36); float brushed = .7 + .6 * vnoise(vec2(p.x * 7., p.y * 240.));
  o = vec4(c * m * m * (.16 + .22 * smoothstep(.55, .95, m)) * brushed, 1.);
#elif uWorld == 10
  // the clear floor takes the blow as light: stardust stirred up under it, brightest at the rim of the wave, sinking back
  float rim = clamp(length(g) * 5., 0., 1.), spark = 0.; for (int k = 0; k < 2; k++) { vec2 q = p * (46. + 40. * float(k)), i = floor(q), h = hash22(i + float(k) * 9.); spark += step(.62, h.y) * smoothstep(.30, .0, length(q - i - .25 - .5 * h)) * (.4 + .6 * sin(uT * (2. + 4. * h.x) + 30. * h.y)); }
  o = vec4((vec3(.10, .22, .55) * (.45 * m + .8 * rim) * (.4 + 1.1 * fbm3(p * 11. + uT * .15)) + vec3(.65, .80, 1.) * max(spark, 0.) * (m + rim)) * .8, 1.);
#else
  // a hollow with a raised lip: lit on the far slope, dark on the near one
  g *= 1.6 + 1.2 * fbm3(p * 90.); float lit = dot(g, vec2(.62, -.78));
  o = vec4(vec3(.62, .50, .32) * clamp(lit, 0., .5), 1. - clamp(-lit * 1.35, 0., .5) - m * .10);
#endif
}`;
