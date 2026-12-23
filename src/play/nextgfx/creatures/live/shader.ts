import { GLSL_COMMON } from "../../gl";

/** How a body moves (vertex shader). */
export const MOT = { fish: 0, whale: 1, ray: 2, turtle: 3, jelly: 4, bird: 5, butterfly: 6, insect: 7, kelp: 8 } as const;
/** What it is made of (fragment shader). */
export const SKIN = { fish: 0, shark: 1, dolphin: 2, whale: 3, manta: 4, turtle: 5, jelly: 6, kelp: 7, bird: 8, butterfly: 9, bee: 10, ladybird: 11, grasshopper: 12 } as const;

/** The viewer looks down on the board, leaning a little from its near side: backs and flanks both show, as on the boards' own grass and plants. */
export const TILT = 0.66;
/** The boards' light, in screen space (x right, y up, z to the viewer): upper left, the same vector the sea scene uses. */
export const LIGHT: [number, number, number] = [-0.395, 0.543, 0.741];

export const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aUv; layout(location=3) in vec4 aK;
layout(location=4) in vec4 i0; layout(location=5) in vec4 i1; layout(location=6) in vec4 i2; layout(location=7) in vec4 i3;
// i0: x, y (world), heading (screen), length · i1: beat phase, beat amplitude, turn bend, bank · i2: height over the ground, depth 0..1, seed, opacity · i3: pitch, open/close, glide, spare
uniform float uA, uT, uShadow, uCt, uSt, uArm, uFold; uniform int uMot; uniform vec3 uLw;
out vec3 vN; out vec2 vUv; out vec4 vK; out vec3 vP; out vec4 vI; out vec2 vW; flat out int vPart;
mat2 r2(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void hinge(inout vec3 p, inout vec3 n, vec3 o, float a){ // turn about the body axis through o
  mat2 m = r2(a); p.yz = o.yz + m * (p.yz - o.yz); n.yz = m * n.yz;
}
void main(){
  vec3 p = aP, n = aN; float part = aK.x, side = aK.y, ph = i1.x, amp = i1.y;
  if (uMot == 0 || uMot == 1) {
    if (part > 1.5 && part < 2.5) {          // pectoral fins scull gently, and fold back at speed
      float a = side * (.28 * sin(ph * .5 + side) * aK.z - .1);
      hinge(p, n, vec3(0.), a);
    }
    float u = .5 - p.x;                       // 0 nose, 1 tail tip
    float lag = part > 2.5 && part < 3.5 ? aK.z * .35 : 0.;
    float w = 6.2832 * (uMot == 0 ? .92 : .62), k = max(0., u - .18);
    float env = uMot == 0 ? .008 + .012 * abs(u - .2) + .125 * k * k : .012 + .15 * k * k;
    float th = w * u - ph + lag, d = amp * env * sin(th);
    float slope = amp * (env * cos(th) * w + (uMot == 0 ? .25 : .3) * k * sin(th));
    float bend = i1.z, b = u - .32;
    if (uMot == 0) {
      float y0 = d - bend * b * b * .8, sl = slope - bend * b * 1.6; // y as a function of u; dy/dx = -sl
      mat2 m = r2(-atan(sl)); vec2 o = m * vec2(0., p.y); p.x += o.x; p.y = y0 + o.y; n.xy = m * n.xy;
    } else {
      mat2 m = r2(-atan(slope)); vec2 o = m * vec2(0., p.z); p.x += o.x; p.z = d + o.y; n.xz = m * n.xz;
      float sl = -bend * b * 1.4; mat2 m2 = r2(-atan(sl)); vec2 o2 = m2 * vec2(0., p.y); p.x += o2.x; p.y = -bend * b * b * .7 + o2.y; n.xy = m2 * n.xy;
    }
  } else if (uMot == 2) {
    float s = abs(p.y) / .62, a = amp * (.24 * s * s);
    float th = ph - s * 1.5 + (p.x) * 1.6;
    if (part > 2.5 && part < 3.5) { p.y += (-.18 - p.x) * (.12 * sin(ph * .5 + p.x * 5.) - i1.z * .5); }
    else { p.z += a * sin(th) + .03 * s; float dz = amp * .77 * s * sin(th) - a * 2.4 * cos(th); n = normalize(n + vec3(-a * 1.6 * cos(th), -sign(p.y) * dz, 0.) * abs(n.z)); }
  } else if (uMot == 3) {
    if (part > 1.5 && part < 2.5) {          // fore flippers: a slow figure-of-eight, down and back, then up and forward
      vec3 o = vec3(.2, side * .13, 0.); float a = side * (amp * .62 * sin(ph - aK.z * .7) + .06);
      hinge(p, n, o, a);
      mat2 m = r2(side * (amp * .3 * cos(ph - .3) + i1.z * .3 * side)); p.xy = o.xy + m * (p.xy - o.xy); n.xy = m * n.xy;
    } else if (part > 8.5 && part < 9.5) { mat2 m = r2(side * .22 * amp * sin(ph + side * .6)); vec2 o = vec2(-.24, side * .12); p.xy = o + m * (p.xy - o); }
    else if ((part > 9.5) || (part > 3.5 && part < 4.5)) { mat2 m = r2(i1.z * .8 + .05 * sin(ph * .5)); vec2 o = vec2(.26, 0.); p.xy = o + m * (p.xy - o); n.xy = m * n.xy; p.z += .012 * sin(ph); }
  } else if (uMot == 4) {
    if (part > 7.5 && part < 8.5) {
      float t = aK.z, th = ph - t * 3.4 + aK.w; float sq = 1. + amp * .16 * sin(ph - .8 - t * 2.);
      p.yz *= mix(sq, 1., t);
      p.y += t * t * (.07 * sin(th * .55 + uT * .5) - i1.z * .35); p.z += t * t * .06 * cos(th * .5 + aK.w * 2.);
    } else {
      float a = aK.z, c = sin(ph - a * .9);  // the margin closes after the crown
      p.yz *= 1. + amp * (.05 + .19 * a * a) * c; p.x += amp * .045 * a * -c + .012 * a * a * a * a * sin(aK.w * 18.85 + ph * .6);   // and its edge ripples
    }
  } else if (uMot == 5) {
    // i3.y: how far the wings are drawn in (0 open .. 1 folded on the back), i3.z: gliding
    float beat = amp * (1. - i3.z) * (1. - smoothstep(.5, 1., i3.y)), up = .5 + .5 * cos(ph);   // up: the wing is being raised
    if (part > 4.5 && part < 5.5) {
      // flat first: the raised wing is half closed, the falling one wide open; then the hand trails the arm; then the whole wing swings at the shoulder
      float s = aK.z, g = clamp((s - .5) * 2., 0., 1.), id = aK.w, hand = id > .5 ? step(.5, s) : smoothstep(.42, .62, s);
      float fold = clamp(max(i3.y, beat * .5 * up * up), 0., 1.), y0 = .05, k = 1. - .8 * fold, yw = y0 + uArm * k, ya = abs(p.y);
      vec3 w = vec3(.165, 0., 0.);
      float ya2 = y0 + (ya - y0) * k, yh = yw + (ya - y0 - uArm);
      vec2 a2 = vec2(p.x - .03 * fold, ya2), h2 = vec2(p.x, yh);
      float yaw = fold * (id > .5 ? mix(.16, uFold, pow(g, .7)) : uFold * .8);
      mat2 mh = r2(-yaw); vec2 o = vec2(w.x, yw); vec2 hr = o + vec2(cos(yaw) * (h2.x - o.x) - sin(yaw) * (h2.y - o.y), sin(yaw) * (h2.x - o.x) + cos(yaw) * (h2.y - o.y));
      p.xy = mix(a2, hr, hand); p.y *= side;
      float flap = beat * (.66 * sin(ph) + .1) + .13 * (1. - i3.y) * i3.z - .1 * i3.y;
      float lag = beat * (.42 * sin(ph - 1.25) - .1) - .06 * i3.z * (1. - i3.y);
      hinge(p, n, vec3(0., side * yw, .05), side * lag * hand * (.6 + .4 * g));
      if (id > .5) p.z += beat * .1 * aUv.x * aUv.x * (.4 + g) * -cos(ph);          // blades bow under the load of the stroke
      hinge(p, n, vec3(0., side * y0, .045), side * flap);
      p.z -= .012 * i3.y * (1. - s);
    } else if (part > 2.5 && part < 3.5) {
      float t = (-.17 - p.x) / .3; p.y = p.y * (1. + .9 * i3.z * (1. - i3.y) + .5 * abs(i1.z)) + i1.z * .05 * t; p.z += .03 * t * sin(ph - 2.) * beat;
    } else if (p.x > .2) { float t = smoothstep(.2, .42, p.x); p.z += .012 * t * beat * sin(ph); p.y += i1.z * .03 * t; }   // the head stays level while the body heaves
    p.z -= .035 * beat * sin(ph - .35);
  } else if (uMot == 6) {
    if ((part > 4.5 && part < 5.5) || (part > 8.5 && part < 9.5)) {
      float a = i3.y + (part > 8. ? -.1 : 0.);             // angle of the wings above the plane
      hinge(p, n, vec3(0., side * .012, .008), side * a);
    } else p.z += -.015 * sin(ph) * amp;
  } else if (uMot == 7) {
    if (part > 4.5 && part < 5.5 && amp > 1.5) { hinge(p, n, vec3(0., side * .08, .19), side * (.15 + .5 * sin(ph + side * .2))); }
    else if (part > 5.5 && part < 6.5 && aK.w < 4.) { float st = sin(ph + aK.w * 3.1416 + (side > 0. ? 0. : 3.1416)); p.x += amp * .07 * st * aK.z; p.z += amp * .04 * max(0., cos(ph + aK.w * 3.1416 + (side > 0. ? 0. : 3.1416))) * aK.z; }
    else if (part > 8.5 && part < 9.5) { float ex = i3.y; if (aK.w < .5) p += ex * vec3(-.12, 0., -.1) * aK.z; else p += ex * mix(vec3(-.12, 0., -.1), vec3(-.42, 0., -.02), aK.z); }
  } else if (uMot == 8) {
    float h = p.x, bl = part > .5 ? aK.z : 0.;
    float sw = amp * h * h * (.16 * sin(ph - h * 2.2) + .07 * sin(ph * .53 + h * 3.)) + i1.z * h * h * .45;
    p.y += sw + bl * bl * .05 * sin(ph * 1.3 - h * 5. - bl * 3.); p.z += bl * .05 * sin(ph * .9 - bl * 4. + h * 9.);
    float ds = amp * h * .3 * sin(ph - h * 2.2); n.xy = r2(ds) * n.xy; n.z += .5 * bl * cos(ph * .9 - bl * 4. + h * 9.) * .4;
  }
  vP = p; vPart = int(part + .5);
  vec3 q = p; vec3 nn = n;
  if (uMot == 8) {  // rooted: it grows up the picture
    vec3 v = vec3(-q.y, q.x, q.z) * i0.w; vec3 nv = vec3(-nn.y, nn.x, nn.z);
    mat2 m = r2(i0.z); v.xy = m * v.xy;
    vec2 at = i0.xy + (uShadow > .5 ? vec2(.02, -.015) * i0.w * 3. : vec2(0.));
    gl_Position = vec4((at.x + v.x) / uA * 2. - 1., (at.y + v.y) * 2. - 1., -v.z * .4, 1.); vN = nv; vUv = aUv; vK = aK; vI = i2; vW = at + v.xy; return;
  }
  mat2 rr = r2(i1.w); q.yz = rr * q.yz; nn.yz = rr * nn.yz;       // bank
  mat2 rp = r2(i3.x); q.xz = rp * q.xz; nn.xz = rp * nn.xz;       // pitch, nose up
  float hd = atan(sin(i0.z) / uCt, cos(i0.z));                     // heading on the picture → heading on the ground plane
  mat2 rh = r2(hd); q.xy = rh * q.xy; nn.xy = rh * nn.xy;
  q *= i0.w;
  vec2 at; float zc = 0.;
  if (uShadow > .5) {
    float H = i2.x + q.z; vec2 g = q.xy - uLw.xy / uLw.z * H;
    at = i0.xy + vec2(g.x, g.y * uCt - i2.x * uSt);
  } else {
    at = i0.xy + vec2(q.x, q.y * uCt + q.z * uSt); zc = -q.y * uSt + q.z * uCt + i2.x * 1.2;
  }
  vN = vec3(nn.x, nn.y * uCt + nn.z * uSt, -nn.y * uSt + nn.z * uCt);
  vUv = aUv; vK = aK; vI = i2; vW = at;
  gl_Position = vec4(at.x / uA * 2. - 1., at.y * 2. - 1., clamp(-zc * .8, -.98, .98), 1.);
}`;

/** The boards' light and water, so that a body is lit by the very same net of light that crosses the bed under it. */
const WATER = `
float cellNet(vec2 p, float t){
  vec2 q = p * 5.2; vec2 n = floor(q), f = fract(q); float d1 = 8., d2 = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)); vec2 h = hash22(n + g);
    h = .5 + .45 * sin(6.2831 * h + t * (.35 + .4 * hash22(n + g + 4.)));
    float d = length(g + h - f); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return pow(1. - smoothstep(.0, .3, d2 - d1), 3.);
}`;

export const FS = `#version 300 es
precision highp float;
${GLSL_COMMON}
${WATER}
in vec3 vN; in vec2 vUv; in vec4 vK; in vec3 vP; in vec4 vI; in vec2 vW; flat in int vPart;
out vec4 o;
uniform float uA, uT, uShadow; uniform int uSkin, uPat, uWorld;
uniform vec3 uL, uC0, uC1, uC2, uC3;   // back, flank, belly, fins/accent
const float PI = 3.14159265;
float band(float x, float c, float w, float s){ return smoothstep(w + s, w - s, abs(x - c)); }
// rows of overlapping scales; returns shade and tilts the normal a little
float scales(vec2 q, out vec2 tilt){ q.x += .5 * mod(floor(q.y), 2.); vec2 f = fract(q) - .5; float r = length(f * vec2(1., 1.) - vec2(.2, 0.)); tilt = f * smoothstep(.75, .2, r); return smoothstep(.35, .62, r); }
void main(){
  float part = float(vPart), seed = vI.z, op = vI.w, u = vUv.x, v = vUv.y, av = abs(v);
  // an opaque body's shadow needs none of the skin
  if (uShadow > .5 && (uSkin < 6 || uSkin == 11 || uSkin == 12)) { o = vec4(vI.y * op, 0., 0., 1.); return; }
  vec3 N = normalize(vN);
  if (N.z < 0. && (vPart == 1 || vPart == 2 || vPart == 3 || vPart == 5 || vPart == 9)) N = -N;
  vec3 c = uC0; float a = 1., gloss = .25, pw = 24., sss = 0., metal = 0.; vec2 tilt = vec2(0.);
  float rnd = hash11(seed * 17.3 + 1.);
  if (uSkin == 0) {
    if (part < .5) {
      float sc = scales(vec2(u * 46., v * 17.), tilt);
      float flank = smoothstep(.16, .5, av), bel = smoothstep(.6, .92, av);
      c = mix(mix(uC0, uC1, flank), uC2, bel);
      float n = fbm3(vec2(u * 14. + seed, v * 9.));
      c *= .86 + .28 * n;
      if (uPat == 1) { float s = 0.; for (int k = 0; k < 5; k++) s = max(s, band(u + .02 * sin(v * 7. + float(k)), .27 + float(k) * .135, .021 - .002 * float(k), .013)); c = mix(c, vec3(.045, .06, .075), s * smoothstep(1., .55, av) * .9); c = mix(c, vec3(.62, .56, .2), smoothstep(.45, .1, av) * smoothstep(.2, .45, u) * smoothstep(.95, .6, u) * .5 * (1. - s)); }
      if (uPat == 2) { float s = max(band(u + .05 * cos(v * 3.), .255, .03, .008), max(band(u - .03 * cos(v * 3.), .53, .036, .008), band(u, .87, .018, .008))); float e = max(band(u + .05 * cos(v * 3.), .255, .043, .008), max(band(u - .03 * cos(v * 3.), .53, .05, .008), band(u, .87, .03, .008))); c = mix(c, vec3(.05, .035, .03), e); c = mix(c, vec3(.8, .8, .76), s); }
      if (uPat == 3) { float s = smoothstep(.09, .03, abs(av - .3 - .16 * sin(u * 4.4 - .3)) * (.6 + u)) * smoothstep(.22, .34, u) * smoothstep(.98, .86, u); float hole = smoothstep(.1, .05, length(vec2((u - .52) * 1.3, av - .5))); c = mix(c, vec3(.012, .016, .035), s * (1. - hole) * .93); c = mix(c, uC3, smoothstep(.93, .985, u) * smoothstep(.7, .3, av)); }
      if (uPat == 4) { c = mix(c, uC3, (.35 + .4 * sc) * smoothstep(.2, .35, u) * smoothstep(.75, .4, av)); c = mix(c, uC3 * 1.15, band(av, .5 + u * .25, .03, .03) * smoothstep(.24, .1, u) * .8); }
      if (uPat == 5) { c = mix(c, vec3(.78, .86, .88), band(av, .46, .1, .12)); c = mix(c, uC0 * .7, band(av, .3, .03, .04) * .5); metal = .85 * smoothstep(.2, .45, av); }
      if (uPat == 6) { c = mix(c, uC0 * .55, smoothstep(.4, .1, av) * .8); metal = .55 * smoothstep(.3, .55, av); c = mix(c, vec3(.72, .62, .22), band(av, .42, .012, .02) * .5); }
      if (uPat == 7) { float l = 0.; for (int k = 0; k < 7; k++) l += smoothstep(.028, .008, length(vec2((u - .2 - float(k) * .1), (av - .72) * .35))); c += vec3(.25, .85, .95) * l * 1.1; sss = l; metal = .45; }
      if (uPat == 8) { c = mix(c, vec3(.05, .045, .04), band(u + .03 * sin(v * 5.), .15, .03, .015) * .85); c = mix(c, vec3(.85, .84, .76), band(u, .28, .05, .03) * .55); c *= 1. - .3 * band(fract((u + av * .35) * 11.), .5, .1, .12) * smoothstep(.3, .5, u); }
      // the head has no scales: a gill cover edge and a mouth line
      float head = smoothstep(.27, .2, u); c = mix(c, c * .93, head); tilt *= 1. - head;
      c *= 1. - .4 * band(u + .1 * (av - .5) * (av - .5), .245, .004, .008) * smoothstep(.12, .3, av) * smoothstep(.95, .7, av);
      c *= 1. - .5 * band(av, .62, .02, .03) * smoothstep(.05, .015, u);
      c *= 1. - .1 * sc * (1. - head);
      gloss = .55; pw = 38.;
    } else if (part > 3.5 && part < 4.5) { float d = length(vec2(v * 2. - 1., u * 2. - 1.)); c = vec3(.01); gloss = 1.4; pw = 60.; if (u > .0) c = mix(vec3(.02), vec3(.5, .46, .3), smoothstep(.62, .72, abs(cos(v * 2. * PI))) * .0); }
    else {
      float ray = .5 + .5 * sin((part > 2.5 ? v * 58. : v * 40.) + u * 2.);
      c = mix(uC3, mix(uC0, uC3, .5), smoothstep(.35, .0, u)) * (.72 + .42 * ray);
      if (uPat == 3 && part < 1.5) c = mix(uC0 * .7, vec3(.01, .015, .03), smoothstep(.55, .95, u));
      if (uPat == 3 && part > 2.5) c = mix(c, vec3(.02, .02, .03), smoothstep(.72, .9, abs(v * 2. - 1.)));
      if (uPat == 2) c = mix(c, vec3(.04, .03, .03), smoothstep(.7, .92, u));
      a = mix(.96, part < 2.5 && part > 1.5 ? .34 : .62, smoothstep(.0, .75, u)) * (.86 + .14 * ray); sss = .35; gloss = .12;
      a *= smoothstep(1., .93, u + .03 * ray);
    }
  } else if (uSkin == 1) {
    float n = fbm3(vP.xy * 22. + seed), top = part < .5 ? smoothstep(.66, .52, av + .03 * sin(u * 22.)) : 1.;
    c = mix(uC2, uC0 * (.8 + .4 * n), top); c = mix(c, uC1, top * smoothstep(.25, .5, av) * (part < .5 ? .6 : 0.));
    if (part > .5 && part < 3.5) { c = mix(c, uC3, smoothstep(.72, .98, u) * .8); }
    if (part < .5) for (int k = 0; k < 5; k++) c *= 1. - .55 * band(u + .02 * cos(v * 6.), .235 + float(k) * .02, .0025, .004) * band(av, .5, .12, .05);
    if (part > 3.5 && part < 4.5) c = vec3(.01); gloss = .16; pw = 14.;
  } else if (uSkin == 2) {
    float n = fbm3(vec2(u * 6. + seed, v * 4.));
    if (part < .5) { float cape = smoothstep(.36 + .12 * sin(u * 5.2 + .4), .26 + .12 * sin(u * 5.2 + .4), av); c = mix(uC1, uC0, cape); c = mix(c, uC2, smoothstep(.62, .72, av + .04 * sin(u * 9.))); c = mix(c, uC0 * .8, band(av, .5, .035, .03) * smoothstep(.12, .16, u) * smoothstep(.34, .2, u) * .7); c *= 1. - .5 * band(av, .56, .012, .02) * smoothstep(.13, .05, u); }
    else c = uC0 * .9;
    c *= .92 + .16 * n; if (part > 3.5 && part < 4.5) c = vec3(.01); gloss = .5; pw = 46.;
  } else if (uSkin == 3) {
    float n = fbm(vec2(u * 9. + seed, v * 7.)); c = uC0 * (.7 + .6 * n);
    c = mix(c, c * 1.5 + .03, smoothstep(.62, .75, vnoise(vec2(u * 60., v * 26.))) * .4);
    if (part < .5) { float gr = smoothstep(.55, .75, av) * smoothstep(.62, .4, u); c = mix(c, uC2 * (.75 + .25 * sin(av * 120.)), gr); }
    c = mix(c, vec3(.6, .66, .66), smoothstep(.82, .9, vnoise(vec2(u * 90. + 7., v * 40.))) * smoothstep(.16, .04, u) * .7);
    if (part > 1.5 && part < 2.5) c = mix(c, uC2, smoothstep(.45, .8, u + .2 * n) * .75);
    if (part > 3.5 && part < 4.5) c = vec3(.01); gloss = .18; pw = 16.;
  } else if (uSkin == 4) {
    float under = part > 4.5 && part < 5.5 && v > .5 ? 1. : 0.; vec2 q = vP.xy;
    float n = fbm3(q * 11. + seed); c = uC0 * (.72 + .5 * n);
    // the white shoulder patches of a reef manta
    float yy = abs(q.y), sh = smoothstep(.0, .05, .055 * sin(clamp((yy - .04) / .3, 0., 1.) * PI) - abs(q.x - .15 + .75 * yy * yy + .05 * (n - .5)) + .045 * smoothstep(.05, .1, yy) * smoothstep(.36, .2, yy));
    c = mix(c, uC2 * .8, sh * .62 * (.6 + .6 * n)); c = mix(c, uC1, smoothstep(.75, 1., abs(q.y) / .62) * .45);
    c = mix(c, uC2, under * .85);
    c *= 1. - .35 * band(q.y, 0., .006, .012) * step(-.18, q.x); gloss = .22; pw = 16.;
  } else if (uSkin == 5) {
    if (part > 6.5 && part < 7.5) {
      // scutes: five along the back, four pairs beside them, small ones round the rim
      vec2 q = vP.xy + vec2(.02, 0.); float d1 = 9., d2 = 9.; float id = 0.; vec2 off = vec2(0.);
      for (int k = 0; k < 13; k++) { float fk = float(k); vec2 h = k < 5 ? vec2(.215 - .118 * fk, 0.) : vec2(.15 - .118 * floor((fk - 5.) * .5), (mod(fk - 5., 2.) < .5 ? 1. : -1.) * (.135 - .012 * abs(floor((fk - 5.) * .5) - 1.))); float d = length((q - h) * vec2(1., .92)); if (d < d1) { d2 = d1; d1 = d; id = fk; off = q - h; } else if (d < d2) d2 = d; }
      float seam = smoothstep(.0, .013, d2 - d1), an = atan(off.y, off.x + .03);
      float ray = fbm3(vec2(an * 5. + id * 3., d1 * 14.)), n = fbm3(q * 40.);
      c = mix(uC0, uC1, smoothstep(.36, .68, ray) * (.45 + .55 * smoothstep(.0, .09, d1))); c *= .82 + .3 * n;
      c = mix(vec3(.42, .36, .22) * .7, c, .3 + .7 * seam);
      float rim = smoothstep(.86, .9, u); c = mix(c, mix(uC0 * 1.05, uC1, step(.12, abs(fract(v * 24.) - .5) * 1.0)) * .9, rim); tilt = off * (1. - rim) * 5. * (1. - seam * .6);
      gloss = .3; pw = 22.;
    } else if (part > 3.5 && part < 4.5) { c = vec3(.012, .01, .008); gloss = 1.; }
    else {
      vec2 q = part > 9.5 ? vec2(vP.x * 46., v * 9.) : vP.xy * 40.; vec2 g = floor(q), f = fract(q); float d1 = 9., d2 = 9.;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 e = vec2(float(i), float(j)); float d = length(e + .5 + .35 * (hash22(g + e) - .5) * 2. - f); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
      float seam = smoothstep(.04, .2, d2 - d1);
      c = mix(uC2, uC3 * (.75 + .5 * hash21(g + 3.)), seam); if (part < 9.5 && part > .5) c = mix(c, uC2 * .9, smoothstep(.82, 1., v) * .6); if (part < .5) c = uC2; gloss = .16;
    }
  } else if (uSkin == 6) {
    float fr = 1. - abs(N.z), rim = pow(fr, 1.7);
    if (part > 7.5 && part < 8.5) { a = (vK.y > .5 ? .34 : .3) * (1. - vK.z * .75); c = mix(uC1, uC0, .4 + .4 * vK.z) * 1.05; if (vK.y > .5) a *= .75 + .25 * sin(vK.z * 40. + v * 9.); }
    else if (part > 9.5) { float g = smoothstep(.2, .85, abs(sin(v * 4. * PI))) * smoothstep(.05, .3, u) * smoothstep(.85, .5, u); c = mix(uC1, uC3, g); a = (.1 + .4 * g + .2 * rim) * smoothstep(1.02, .78, u); }
    else { float can = smoothstep(.16, .0, abs(fract(v * 12.) - .5)) * smoothstep(.2, .7, u) * smoothstep(1., .85, u), mar = smoothstep(.9, .99, u) * (.6 + .4 * cos(v * 75.4)); c = mix(uC0, uC2, rim * .8 + mar * .4); a = (.12 + .6 * rim + .26 * can + .3 * mar) * (1. - .55 * smoothstep(.86, 1., u)); }
    gloss = .5; pw = 40.; sss = 1.;
  } else if (uSkin == 7) {
    float vein = part > .5 ? smoothstep(.12, .0, abs(v - .5)) : 0.; float n = fbm3(vec2(u * 9. + vK.y * 3., v * 5.) + seed);
    c = mix(uC0, uC1, n * .7 + .5 * u) * (.8 + .3 * vein); gloss = .3; pw = 18.; sss = part > .5 ? .6 : .1;
    c *= .8 + 1.3 * smoothstep(.0, .8, vP.x);
  } else if (uSkin == 8) {
    // u runs with the body from the bill to the rump, av from the back (0) round to the belly (1)
    if (part < .5) {
      float n = fbm3(vec2(u * 22., v * 9.) + seed), fine = fbm3(vec2(u * 34., v * 70.) + seed * 3.);
      float bx = vP.x, bel = smoothstep(.5, .74, av + .05 * (n - .5));
      c = mix(uC0, uC2, bel);
      if (uPat == 0) {        // sparrow: grey crown between chestnut, dark streaks on the mantle, plain grey-brown rump, black bib
        c = mix(c, vec3(.3, .27, .24), smoothstep(.02, -.06, bx) * (1. - bel) * .8);
        float st = smoothstep(-.1, .9, sin(av * 30. + 1.6 * (n - .5)) * (.75 + .25 * sin(bx * 90. + av * 40.)));
        c = mix(c, uC1, st * smoothstep(-.03, .05, bx) * smoothstep(.27, .21, bx) * (1. - bel) * .85);
        float hd = smoothstep(.27, .31, bx); c = mix(c, mix(vec3(.3, .28, .26), vec3(.3, .13, .06), smoothstep(.14, .22, av)), hd * (1. - bel)); c = mix(c, vec3(.6, .56, .5), hd * smoothstep(.36, .42, av) * (1. - bel));
        c = mix(c, vec3(.03, .025, .02), smoothstep(.36, .4, bx) * smoothstep(.3, .36, av)); c = mix(c, vec3(.03, .025, .02), smoothstep(.27, .3, bx) * smoothstep(.72, .8, av));
      }
      if (uPat == 2) {        // swallow: blue-black gloss, rust throat and forehead
        c = mix(uC0, uC2, smoothstep(.55, .68, av)); c = mix(c, uC1, smoothstep(.3, .34, bx) * smoothstep(.52, .6, av)); c = mix(c, uC1, smoothstep(.43, .44, bx) * .8); c = mix(c, uC0, band(bx, .27, .025, .015) * smoothstep(.5, .6, av));
      }
      if (uPat == 3) {        // pigeon: dark head, a neck that turns green and purple, pale rump
        float neck = band(bx, .27, .045, .03); vec3 shot = mix(vec3(.12, .3, .22), vec3(.34, .16, .32), smoothstep(-.35, .35, N.x + .5 * (n - .5)));
        c = mix(c, vec3(.2, .22, .26), smoothstep(.27, .33, bx)); c = mix(c, shot, neck * .8); c = mix(c, vec3(.66, .68, .7), smoothstep(.0, -.05, bx) * smoothstep(-.17, -.12, bx) * (1. - bel) * .75);
      }
      if (uPat == 4) {        // great tit: black cap, white cheek, yellow nape spot, moss back, blue-grey rump, black line down the belly
        c = mix(c, vec3(.24, .29, .33), smoothstep(.0, -.08, bx) * (1. - bel)); c = mix(c, vec3(.022, .024, .03), smoothstep(.285, .31, bx)); c = mix(c, vec3(.82, .82, .76), smoothstep(.056, .04, length(vec2((bx - .335) * .8, (av - .46) * .22))));
        c = mix(c, vec3(.56, .58, .34), band(bx, .278, .012, .02) * smoothstep(.22, .06, av) * .8); c = mix(c, vec3(.03), smoothstep(.93, .97, av));
      }
      if (uPat == 5) {        // redstart: silver-grey crown, black face and mantle, fiery rump and belly
        c = mix(c, uC1, smoothstep(-.03, -.08, bx)); c = mix(c, vec3(.3, .305, .3), smoothstep(.22, .32, bx + .04 * (n - .5)) * smoothstep(.42, .32, av)); c = mix(c, vec3(.022, .02, .02), smoothstep(.27, .31, bx) * smoothstep(.32, .4, av)); c = mix(c, vec3(.022, .02, .02), smoothstep(.405, .425, bx));
      }
      // a coat of small overlapping feathers, fluffier toward the breast; finest on the head
      float sf = scales(vec2(u * 26., v * 13.), tilt); float coat = smoothstep(.2, .36, u); tilt *= .28 * coat;
      c *= 1. - .07 * sf * coat; c *= .7 + .36 * n + .36 * fine;
      c *= 1. - .35 * band(av, .42, .08, .12) * smoothstep(.24, .32, u) * smoothstep(.8, .6, u);
      gloss = .04; if (uPat == 2) { gloss = .16 * (1. - bel); pw = 9.; c *= .84 + .3 * smoothstep(.35, .7, fine); } if (uPat == 3) { gloss = .12; pw = 12.; } sss = .3;
    } else if (part > 3.5 && part < 4.5) { c = vec3(.012); gloss = 1.2; pw = 50.; }
    else if (part > 5.5 && part < 6.5) { c = uPat == 0 ? vec3(.2, .16, .12) : uPat == 3 ? vec3(.22, .19, .18) : vec3(.05, .045, .04); gloss = .3; }
    else {
      bool tl = part < 3.5; float s = vK.z, id = vK.w, g = clamp((s - .5) * 2., 0., 1.);
      if (id > .5) {          // one flight feather: shaft, slanting barbs, a paler worn rim, shaded where the next one lies over it
        float barb = .5 + .5 * sin((u * 46. - av * 9.) * 3.), rim = smoothstep(.62, .92, av), r = hash11(id * 3.7 + seed);
        c = uC3 * (.86 + .22 * r);
        if (!tl && uPat != 2) c = mix(c, c * .55, smoothstep(.4, 1., u) * g);          // primaries darken to the tip
        vec3 edge = uPat == 0 ? vec3(.46, .3, .17) : uPat == 4 ? vec3(.38, .47, .55) : uPat == 3 ? vec3(.42, .45, .5) : uPat == 5 ? vec3(.36, .29, .23) : vec3(.17, .17, .19);
        c = mix(c, edge, rim * (tl ? .5 : .75) * (1. - .55 * g * u));
        c *= .92 + .1 * barb; c = mix(c, c * .45, smoothstep(.075, .02, av) * smoothstep(1., .8, u) * .7);
        c *= mix(.62, 1., smoothstep(.1, .55, u)) * (1. - .28 * smoothstep(.0, -.9, v));
        if (tl) {
          if (uPat == 2) c = mix(c, vec3(.78, .76, .7), smoothstep(.15, .5, s) * band(u, .5 + .1 * s, .035, .04) * smoothstep(.8, .3, av) * .75);
          if (uPat == 3) c = mix(c, vec3(.06, .065, .075), smoothstep(.72, .78, u));
          if (uPat == 4) c = mix(mix(c, vec3(.2, .27, .35), .5), vec3(.84, .86, .84), step(.95, s) * .85);
          if (uPat == 5) c = mix(uC1 * (.8 + .16 * barb) * (.8 + .2 * smoothstep(.0, .5, u)), vec3(.07, .04, .03), step(s, .1) * .85);
        } else {
          if (uPat == 3) c = mix(mix(c, uC0 * .95, (1. - step(.5, s)) * .7), vec3(.05, .055, .065), (1. - step(.5, s)) * band(u + .06 * av * av, .8, .05, .05));
          if (uPat == 5) c = mix(c, vec3(.74, .73, .68), step(.1, s) * (1. - step(.5, s)) * band(u + .05 * av * av, .62, .07, .06) * (.55 + .45 * smoothstep(.1, .3, s)));
          if (uPat == 4) c = mix(c, vec3(.8, .8, .72), step(s, .14) * smoothstep(.6, .9, av) * .8);
        }
        gloss = uPat == 2 ? .2 : .05; pw = 18.; sss = .55;
      } else {                // the feathered arm: rows of coverts, each row lying over the next
        float n = fbm3(vec2(s * 20., v * 9.) + seed), fine = fbm3(vec2(s * 90., v * 16.) + seed);
        float lip = scales(vec2(v * 4.6, s * 17.), tilt);
        c = mix(uC0, uC3, .25 + .35 * smoothstep(.45, 1., v)) * (.8 + .4 * n);
        if (uPat == 0) { c = mix(vec3(.29, .165, .09) * (.8 + .4 * n), c, smoothstep(.35, .5, v)); c = mix(c, uC1, smoothstep(.45, .6, fine) * smoothstep(.4, .55, v) * .6); c = mix(c, vec3(.8, .74, .62), band(v, .5, .045, .03) * smoothstep(.62, .5, s) * smoothstep(.02, .1, s) * (.6 + .4 * n)); }
        if (uPat == 2) c = uC0 * (.85 + .3 * n);
        if (uPat == 3) { c = uC0 * (.85 + .3 * n); c = mix(c, vec3(.05, .055, .065), band(v, .8, .07, .03) * smoothstep(.55, .42, s)); }
        if (uPat == 4) { c = mix(uC1 * 1.25 * (.8 + .4 * n), c * .7, smoothstep(.5, .7, v)); c = mix(c, vec3(.82, .83, .76), band(v, .56, .055, .03) * smoothstep(.6, .48, s)); }
        c *= 1. - (uPat == 3 ? .06 : .18) * lip; c *= uPat == 3 ? .9 + .2 * fine : .72 + .56 * fine; tilt *= uPat == 3 ? .2 : .5; c *= .8 + .2 * smoothstep(.0, .12, s);
        float hem = .95 - .05 * cos(s * 6.283 * 9.) + .06 * (n - .5); a = smoothstep(hem + .05, hem - .07, v);
        gloss = uPat == 2 ? .16 : .05; pw = 10.; sss = .2;
      }
    }
  } else if (uSkin == 9) {
    if (part > 4.5 && part < 5.5 || part > 8.5 && part < 9.5) {
      bool hw = part > 8.; float s = u, ch = v;   // s root→tip, ch rear→front
      vec2 q = vec2(s, ch);
      // outline: fore wing a rounded triangle with a swept leading edge; hind wing a fan
      float top = hw ? .98 - .5 * s * s - .1 * s : .42 + 1.05 * s - .55 * s * s, bot, tipx;
      if (hw) { bot = .55 - 1.25 * s + 1.35 * s * s; tipx = .93 - .5 * (ch - .52) * (ch - .52); bot -= (uPat == 3 ? .16 * band(s, .5, .06, .06) : 0.); }
      else { bot = .4 - .55 * s + .42 * s * s; tipx = .97 - .28 * (1. - ch) * (1. - ch) - .1 * sin(ch * 6.); }
      float wav = .012 * sin((hw ? s : ch) * 44.);
      float e = min(min(top - ch, ch - bot + wav), (tipx - s + wav) * 1.); float w = max(fwidth(e), .004);
      a = smoothstep(-w, w, e);
      // veins run from the root, with a closed cell in the middle
      vec2 r = vec2(s, ch - (hw ? .68 : .42)); float an = atan(r.y, r.x + .05), rr = length(r);
      float ve = 0.; for (int k = 0; k < 6; k++) { float va = (hw ? -1.05 : -.62) + float(k) * (hw ? .29 : .27); ve = max(ve, smoothstep(.028, .008, abs(an - va - .12 * sin(rr * 4. + float(k))) * rr) * smoothstep(.2, .34, rr)); }
      ve = max(ve, smoothstep(.022, .006, abs(rr - .42 - .03 * sin(an * 5.))) * step(abs(an), .55));
      float dust = fbm3(q * 24. + seed), bor = smoothstep(.17, .1, e + .03 * (dust - .5));
      c = mix(uC0, uC1, smoothstep(.55, .0, rr) * .8) * (.84 + .3 * dust);
      if (uPat == 0) { c = mix(c, uC2, max(ve * .92, bor)); if (!hw) c = mix(c, uC2, smoothstep(.62, .7, s + ch * .25 - .12)); vec2 g = vec2((hw ? s : ch) * 15., e * 26.); float dt = smoothstep(.36, .2, length(fract(g) - .5)) * step(e, .115) * step(.03, e); c = mix(c, uC3, dt); if (!hw) c = mix(c, uC0 * 1.1, smoothstep(.06, .03, length((q - vec2(.76, .66)) * vec2(1., .55)))); }
      else if (uPat == 1) { c = mix(c, uC2, bor * .95); c = mix(c, uC2, ve * .28); c += uC3 * pow(max(0., N.z), 2.) * .25; c = mix(c, vec3(.9), smoothstep(.035, .02, abs(e - .012)) * .35); }
      else if (uPat == 2) { c = mix(c, uC2, smoothstep(.72, .84, s + (ch - .8) * .35) * (hw ? 0. : .85)); c = mix(c, uC2, ve * .16); if (!hw) c = mix(c, uC2, smoothstep(.055, .035, length((q - vec2(.55, .56)) * vec2(1., .9))) * .8); else c = mix(c, uC3, smoothstep(.06, .04, length(q - vec2(.42, .6))) * .7); }
      else { c = mix(c, uC2, max(bor, ve * .8)); for (int k = 0; k < 3; k++) if (!hw) c = mix(c, uC2, band(ch - .25 * s, .36 + float(k) * .13, .025, .015) * smoothstep(.15, .3, s)); if (hw) { c = mix(c, vec3(.13, .28, .6), band(e, .12, .03, .02) * .8); c = mix(c, vec3(.8, .2, .1), smoothstep(.06, .04, length(q - vec2(.3, .3)))); } }
      sss = .7; gloss = .06;
    } else { float n = fbm3(vec2(u * 40., v * 10.)); c = mix(vec3(.05, .035, .025), vec3(.2, .15, .1), n) ; if (part < .5 && uPat != 0) c = mix(c, uC1 * .55, .35 * smoothstep(.1, .5, n)); gloss = .05; }
  } else if (uSkin == 10) {
    if (part < .5) {
      float fz = fbm3(vec2(u * 60., v * 24.) + seed); vec3 hair = vec3(.5, .33, .11), dk = vec3(.055, .035, .02);
      float ab = smoothstep(.5, .54, u); float st = smoothstep(.35, .5, abs(fract((u - .54) * 9.) - .5) * 2. * .62 + .1 * (fz - .5));
      c = mix(mix(hair, hair * 1.35, fz), mix(dk, vec3(.62, .4, .1), st), ab); c = mix(c, dk, smoothstep(.17, .12, u) * .8); c *= .75 + .45 * fz; gloss = .1 + .35 * ab; pw = 20.;
    } else if (part > 4.5 && part < 5.5) { float vn = max(smoothstep(.1, .02, abs(v - .5 - .1 * sin(u * 5.))), smoothstep(.06, .01, abs(fract(u * 3.) - .5) * .3)); float e = smoothstep(.0, .06, min(v, 1. - v)) * smoothstep(1., .94, u); c = vec3(.75, .78, .74); a = (.16 + .28 * vn) * e; gloss = .9; pw = 12.; }
    else { c = part < 4.5 ? vec3(.03, .02, .016) : vec3(.07, .045, .025); gloss = part < 4.5 ? .8 : .25; }
  } else if (uSkin == 11) {
    vec2 q = (vP.xy + vec2(.1, 0.)) / .4;
    if (part < .5) {
      float sp = 0.; vec2 m = vec2(q.x, abs(q.y)); sp = max(smoothstep(.2, .15, length(m - vec2(.42, .5))), max(smoothstep(.22, .17, length(m - vec2(-.08, .36))), smoothstep(.19, .14, length(m - vec2(-.56, .42))))); sp = max(sp, smoothstep(.2, .15, length((q - vec2(.86, 0.)) * vec2(1., .8))));
      c = mix(uC0, uC1, smoothstep(.1, .9, u)); c = mix(c, vec3(.02, .014, .014), sp); c *= 1. - .75 * band(q.y, 0., .012, .016) * step(q.x, .92); gloss = 1.; pw = 70.;
    } else if (part > 6.5 && part < 7.5) { float w = smoothstep(.34, .42, av) * smoothstep(.72, .6, av) * smoothstep(.85, .5, u); c = mix(vec3(.02), vec3(.82, .8, .72), w); gloss = .8; pw = 60.; }
    else { c = part > 9.5 ? mix(vec3(.02), vec3(.8, .78, .7), band(av, .3, .05, .03) * .7) : vec3(.03, .02, .02); gloss = .5; }
  } else {
    float n = fbm3(vec2(u * 24., v * 9.) + seed); c = mix(uC0, uC1, n);
    if (part < .5) { c = mix(c, uC2, smoothstep(.5, .8, av)); c = mix(c, uC3, band(av, .42, .03, .03) * smoothstep(.42, .1, u) * .6); c *= 1. - .3 * band(fract(u * 12.), .5, .08, .1) * smoothstep(.4, .5, u); }
    if (part > 8.5 && part < 9.5) { c = mix(c, uC3, vK.w < .5 ? .3 * band(fract(u * 7. - av), .5, .12, .1) : .4); }
    if (part > 4.5 && part < 5.5) { float ve = band(fract(v * 5. + u * 2.), .5, .06, .08); c = mix(uC0 * .92, uC1, ve * .5 + .2 * n); a = 1.; }
    if (part > 3.5 && part < 4.5) c = vec3(.05, .03, .015); gloss = .28; pw = 26.;
  }
  // what walks in the meadow stands among the blades: the lowest part of it is hidden by grass
  if (uWorld == 3 && vI.x < .012 && uSkin >= 11) { float g = vnoise(vec2(vW.x * 150. - vW.y * 46., vW.y * 13.)); a *= smoothstep(.0, .08, g - .74 + (vP.z + .12) * 2.2); }
  a *= op;
  if (uShadow > .5) {
    float s = uSkin == 6 ? a * .5 : (uSkin == 10 && part > 4.5 && part < 5.5) ? a * .4 : a;
    o = vec4(s * vI.y, 0., 0., s * vI.y); return;           // vI.y carries the strength in this pass
  }
  if (a < .02) discard;
  N = normalize(N + vec3(tilt * .14, 0.));
  vec3 V = vec3(0., 0., 1.), H = normalize(uL + V); float nl = dot(N, uL), dif = max(nl, 0.), wrap = max((nl + .35) / 1.35, 0.), up = N.y * .5 + N.z * .5 + .25;
  float sp = pow(max(dot(N, H), 0.), pw) * gloss, fre = pow(1. - max(N.z, 0.), 3.);
  float dep = vI.y; vec3 col;
  if (uWorld == 0) {        // the shallow sea: sun through a moving surface
    float vy = clamp(vW.y, 0., 1.), net = cellNet(vW, uT);
    vec3 water = mix(vec3(.12, .62, .66), vec3(.03, .22, .42), mix(.12, .75, smoothstep(0., 1., vy)));
    float lit = smoothstep(-.1, .7, dot(N, normalize(uL + vec3(0., .3, .3))));
    vec3 sun = vec3(1., .97, .86) * (.95 + 1.3 * net * lit);
    vec3 amb = mix(vec3(.34, .42, .36), vec3(.42, .62, .64), clamp(up, 0., 1.));
    col = c * (amb + sun * mix(dif, wrap, .35)) + metal * mix(water, vec3(.85, .97, .97), smoothstep(.1, .95, N.y * .4 + dif)) * (.12 + .75 * pow(dif, 3.));
    col += c * sss * .22 * sun + sp * sun * .55; col += water * fre * .28;
    col *= mix(vec3(1.), vec3(.6, .9, .95), .2 + .6 * dep);
    col = mix(col, mix(water, vec3(.3, .5, .47), .45), 1. - exp(-(.07 + .62 * dep)));
  } else if (uWorld == 1) { // the deep: a dim blue-green light from above, the net faint, bodies fall into the dark
    float net = uSkin == 3 || uSkin > 5 ? .1 : cellNet(vW * .8, uT * .8) * .55;
    vec3 key = vec3(.5, 1., 1.02), amb = mix(vec3(.04, .13, .19), vec3(.14, .36, .46), clamp(up, 0., 1.));
    float shaft = .75 + .4 * sin((vW.x + vW.y * .45) * 9. + uT * .12) * sin((vW.x + vW.y * .45) * 4.1 - uT * .07);
    col = c * (amb * 2. + key * (.85 + 1.1 * net) * mix(dif, wrap, .3) * shaft * 1.15) + metal * key * (.05 + .5 * pow(dif, 3.)) * shaft;
    col += sp * key * .45 + vec3(.05, .24, .28) * fre * .55;
    if (uSkin == 1 || uSkin == 3 || uSkin == 4) {   // the large dark ones: light from the surface along the back and round the outline, so that the shape reads against the dark
      float edge = uSkin == 4 && vPart == 5 ? smoothstep(.09, .0, min(abs(v - .5), min(v, 1. - v))) : pow(1. - max(N.z, 0.), 1.6);
      col += vec3(.1, .34, .4) * edge * (.5 + .7 * clamp(up, 0., 1.)) + vec3(.05, .15, .18) * pow(dif, 2.) * (.7 + .5 * net);
    }
    if (uSkin == 6) col = c * (.55 + .4 * wrap + .7 * fre) + sp * key * .3;
    if (uSkin == 0 && uPat == 7) col += vec3(.2, .75, .85) * sss * .5;
    vec3 water = mix(vec3(.015, .12, .19), vec3(.035, .28, .4), clamp(vW.y, 0., 1.));
    col = mix(col, water, 1. - exp(-(.12 + 1.25 * dep))); a = uSkin == 6 ? a * (1. - .4 * dep) : a;
  } else {                  // open air: a warm sun, a green bounce from below
    float sunk = uWorld == 2 ? .62 + .55 * smoothstep(.36, .58, fbm3(vW * 4.2 + vec2(sin(uT * .13), cos(uT * .1)) * .4)) : 1.;
    vec3 sun = vec3(1.4, 1.28, 1.04) * sunk, sky = uWorld == 2 ? vec3(.62, .68, .6) : vec3(.5, .57, .58), gr = uWorld == 2 ? vec3(.2, .27, .12) : vec3(.2, .28, .1);
    vec3 amb = mix(gr, sky, clamp(up, 0., 1.)) * (uWorld == 2 ? 1.05 : 1.);
    col = c * (amb + sun * mix(dif, wrap, sss > .5 ? .7 : .2)) + sp * sun * .7 + sky * fre * .1;
    col += c * sun * sss * .3 * max(0., -nl + .4);
    col = mix(vec3(dot(col, vec3(.3, .59, .11))), col, .88); col = col * 1.12 / (1. + .22 * col);
    col = mix(col, uWorld == 2 ? vec3(.12, .2, .1) : vec3(.4, .5, .28), dep * .25);
  }
  o = vec4(max(col, 0.) * a, a);
}`;

export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D uS; uniform vec2 uD;
void main(){ float s = 0., w = 0.; for (int i = -2; i <= 2; i++) { float k = exp(-float(i * i) * .42); s += texture(uS, vUv + uD * float(i) * 2.).r * k; w += k; } o = vec4(s / w); }`;
/** Lays the gathered shadow on the board as a tinted darkening. */
export const LAY_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D uS; uniform vec3 uTint; uniform float uK, uWob, uT, uA;
void main(){ vec2 uv = vUv; if (uWob > .6) uv += uWob * vec2(sin(vUv.y * 31. + uT * 1.1 + 3. * sin(vUv.x * 9.)), cos(vUv.x * uA * 27. - uT * .9)) * .0022; float s = min(1., texture(uS, uv).r) * uK; o = vec4(uTint * s, s); }`;
