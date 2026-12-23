/** NATURE-WORLD-1: what each place has for a floor. Compiled in by the place number (see `at` in shader.ts), so a board carries only its own. */

/** The lava streams' course, shared by the ground, the light it throws on the stones, and (in JS, `stream`) by where the stones stand. p in tray heights on the ground plane; < 1 is inside a stream. */
export const LAVA = `
#if uWorld == 4
float course(vec2 p){
  float u = p.x / uA, a = abs(p.y - (.17 + .075 * sin(u * 5.2 + .6) + .04 * sin(u * 11. + 2.))) / .085;
  return min(a, abs(p.y - (1.36 - .72 * smoothstep(.42, 1.05, u) + .03 * sin(u * 23.))) / .075);
}
// firelight on a stone: from the side of the nearest stream, strongest low down
vec3 ember(vec3 p, vec3 n){
  float d = course(p.xy); vec2 g = vec2(course(p.xy + vec2(.03, 0.)) - d, course(p.xy + vec2(0., .03)) - d);
  float to = max(0., dot(n.xy, -g / (length(g) + 1e-3)));
  return vec3(9., 2.1, .28) * exp(-max(d - .8, 0.) * .85) * exp(-p.z * 9.) * (.10 + 1.1 * to) * (.92 + .08 * sin(uT * 2.3 + p.x * 9.));
}
#else
vec3 ember(vec3 p, vec3 n){ return vec3(0.); }
#endif
`;
/** Skies that a floor shows: the northern lights mirrored in ice (9), and open space under a clear floor (10). Shared by the ground and by the light tier, which keeps them moving. */
export const SKIES = `
#if uWorld == 9
// the lights as the ice shows them: folded curtains, bright and green along the hem, drawn out into rays and violet above. soft = 1: only the glow they shed on snow
vec3 curtains(vec2 p, float soft){
  float t = uStill > .5 ? 0. : uT; vec3 c = vec3(0.);
  for (int k = 0; k < 3; k++) {
    float f = float(k), x = p.x * (1.1 + .3 * f) + f * 3.7, hem = .16 + .30 * f + .16 * sin(x * 1.9 + t * .10 + f * 2.) + .07 * sin(x * 4.7 - t * .16) + .05 * (vnoise(vec2(x * 7., t * .12 + f)) - .5);
    float y = p.y * uCt - hem, lit = .06 + 1.15 * smoothstep(.30, .78, vnoise(vec2(x * 1.7 - t * .07, f * 5. + t * .03)));
    float ray = mix(.45 + .95 * vnoise(vec2(x * 26. + 2. * sin(y * 3.) + t * .25, f * 9.)) * (.5 + vnoise(vec2(x * 90., f * 3. + t * .3))), .8, soft), foot = .02 + .05 * vnoise(vec2(x * 3. + 5., t * .05 + f)), up = mix(smoothstep(-foot, foot * .8, y), smoothstep(-.18, .10, y), soft) * exp(-max(y, 0.) * mix(8. + 5. * vnoise(vec2(x * 9., f * 4. + t * .1)), 4., soft));
    c += lit * ray * up * mix(vec3(.06, .95, .42), mix(vec3(.10, .45, .75), vec3(.50, .12, .72), smoothstep(.12, .40, y)), smoothstep(.03, .20, y));
  }
  return c;
}
#elif uWorld == 10
float dust(vec2 q){ return fbm(q + 1.7 * vec2(fbm3(q * 1.3 + 3.), fbm3(q * 1.3 + 11.))); }
// stars in depths k0 to k1, few large and many fine, their colour by heat; nearer ones drift faster
vec3 stars(vec2 p, float t, int k0, int k1){
  vec3 c = vec3(0.);
  for (int k = k0; k < k1; k++) {
    float f = float(k), S = 7. + 15. * f; vec2 g = (p * vec2(1., uCt) + vec2(t * .0035 * (4. - f), 0.)) * S + f * 7.3, i = floor(g), h = hash22(i + f * 19.), j = hash22(i * 1.7 + f * 5.); float d = length(g - i - .2 - .6 * h), m = pow(j.x, 16. - 2.5 * f) * (1.5 - .2 * f);
    float tw = .8 + .2 * sin(t * (.6 + 2. * h.y) + 40. * h.x);
    c += mix(vec3(1., .72, .50), vec3(.60, .76, 1.), j.y) * tw * (m * 2.6 * exp(-d * d * (2600. - 1500. * smoothstep(0., 3., f)) / (1. + 1.5 * m)) + m * m * .16 * exp(-d * 11.));
  }
  return c;
}
vec3 heavens(vec2 p){
  float t = uStill > .5 ? 0. : uT; vec2 q = p * vec2(1.25, 1.25 * uCt) + vec2(t * .004, 0.);
  float a = dust(q * 1.5 + 4.), b = dust(q * 2.3 + 17.), lane = smoothstep(.42, .72, dust(q * 2.7 + 31.)), band = exp(-pow((q.y - .62 - .22 * sin(q.x * 1.1 + .7)) / .46, 2.));
  vec3 c = vec3(.004, .005, .014) + .72 * band * (vec3(.13, .035, .26) * smoothstep(.35, .85, a) * 1.6 + vec3(.02, .11, .24) * smoothstep(.40, .85, b) * 1.5 + vec3(.62, .22, .20) * pow(smoothstep(.55, .95, a * .6 + b * .6), 2.) * 1.3);
  c *= 1. - .78 * lane * band;
  c += (stars(p, uStill > .5 ? 0. : t, uStill > .5 ? 2 : 0, 4)) * (1. - .6 * lane * band);        // the light tier adds the two near depths itself, moving
  // a ringed world, low in the corner: lit from the upper left like everything on the board
  vec2 C = vec2(uA * .89, .86), w = vec2(p.x, p.y * uCt) - C; float R = .235, r = length(w) / R;
  vec2 rg = mat2(.93, .37, -.37, .93) * w; float e = length(rg * vec2(1., 3.6)) / R, ring = smoothstep(1.32, 1.36, e) * smoothstep(2.10, 2.02, e) * (.35 + .65 * vnoise(vec2(e * 38., 1.))) * (1. - .85 * smoothstep(.03, .0, abs(e - 1.74)));
  if (r < 1.) {
    vec3 n = vec3(w / R, sqrt(1. - r * r)); float day = max(0., dot(n, normalize(vec3(-.62, .52, .58)))), y = dot(n, normalize(vec3(-.37, .93, .30)));
    float swirl = fbm3(vec2(y * 9., atan(n.x, n.z) * 1.2 + t * .012) + 1.2 * fbm3(vec2(y * 5., n.x * 3. + t * .01))); vec3 skin = mix(vec3(.34, .16, .10), vec3(.92, .66, .42), smoothstep(.2, .8, vnoise(vec2(y * 11. + swirl * 1.4, 2.)))); skin = mix(skin, vec3(.95, .82, .68), .35 * smoothstep(.5, .8, swirl));
    float shut = smoothstep(.10, .0, abs(y - .16 + n.x * .10)) * .6;
    skin *= .82 + .36 * fbm3(vec2(y * 46., atan(n.x, n.z) * 5. + swirl * 3.)); c = skin * (day * .52 * (1. - shut) + .012) + vec3(.35, .5, .9) * pow(1. - n.z, 3.) * day * .5;
  } else c += vec3(.25, .35, .75) * exp(-(r - 1.) * 26.) * smoothstep(-.4, .9, dot(w / (R * r), vec2(-.76, .64))) * .5;
  if (r > 1. || rg.y < 0.) { float away = dot(w, vec2(.76, -.64)) / R, side = abs(dot(w, vec2(.64, .76))) / R, sh = r > 1. ? 1. - .92 * smoothstep(1.04, .92, side) * step(0., away) : 1.; c = mix(c, vec3(.62, .52, .42) * (.03 + .85 * sh), ring * .80); }
  return c;
}
#endif
`;
/** `stream` in JS: the same course without its ragged edge. */
export function stream(x: number, y: number, A: number) {
  const u = x / A, s = Math.max(0, Math.min(1, (u - 0.42) / 0.63)), k = s * s * (3 - 2 * s);
  return Math.min(Math.abs(y - (0.17 + 0.075 * Math.sin(u * 5.2 + 0.6) + 0.04 * Math.sin(u * 11 + 2))) / 0.085, Math.abs(y - (1.36 - 0.72 * k + 0.03 * Math.sin(u * 23))) / 0.075);
}

export const GROUNDS = `
#if uWorld == 3
  { // a lagoon: low dunes, ripples that bend and fade, shell grit
    float big = fbm3(p.xy * 2.6), fade = smoothstep(.25, .6, fbm3(p.xy * 3.4 + 5.));
    vec2 q = p.xy + vec2(vnoise(p.xy * 4.), vnoise(p.xy * 4. + 9.)) * .07; float w = q.x * 34. + q.y * 17. + big * 4.;
    float s = .5 + .5 * sin(w); s = s * s * (3. - 2. * s);
    n = normalize(vec3(vec2(-.9, -.45) * cos(w) * .75 * fade, 1.) + vec3(n.xy * .28, 0.));
    alb = mix(uG0, uG1, .35 + .65 * big) * (.74 + .30 * s * fade); alb = mix(alb, uG2, smoothstep(.74, .9, fbm3(p.xy * 130.)) * .55);
  }
#elif uWorld == 4
  {
    float d = course(p.xy) + (fbm3(p.xy * 9.) - .5) * 1.1, heat = smoothstep(1.05, .55, d);
    // ropy crust: folds dragged by the flow that made them
    vec2 q = p.xy * 5. + vec2(fbm3(p.xy * 4. + 3.), fbm3(p.xy * 4. + 11.)) * 2.4; float fold = fbm3(q * 1.3);
    float h = .6 * abs(sin(fold * 26.)) + .5 * fbm3(p.xy * 42.), e = .004;
    vec2 qx = (p.xy + vec2(e, 0.)) * 5. + vec2(fbm3((p.xy + vec2(e, 0.)) * 4. + 3.), fbm3((p.xy + vec2(e, 0.)) * 4. + 11.)) * 2.4, qy = (p.xy + vec2(0., e)) * 5. + vec2(fbm3((p.xy + vec2(0., e)) * 4. + 3.), fbm3((p.xy + vec2(0., e)) * 4. + 11.)) * 2.4;
    float hx = .6 * abs(sin(fbm3(qx * 1.3) * 26.)) + .5 * fbm3((p.xy + vec2(e, 0.)) * 42.), hy = .6 * abs(sin(fbm3(qy * 1.3) * 26.)) + .5 * fbm3((p.xy + vec2(0., e)) * 42.);
    n = normalize(vec3(h - hx, h - hy, .010));
    alb = mix(uG0, uG1, smoothstep(.2, 1., h)); alb = mix(alb, uG2, smoothstep(.62, .8, fbm3(p.xy * 5. + 20.)) * .45); gloss = .55;
    // open cracks, only near the streams
    float crack = smoothstep(.055, .0, abs(fbm3(p.xy * 7. + fold) - .5)) * smoothstep(3.4, 1.1, d);
    glow = alb * ember(p, n) + vec3(5., .75, .06) * crack * crack * (.7 + .3 * sin(uT * .9 + p.x * 14.));
    if (heat > .001) {                                 // the melt: a skin that tears and closes as it moves
      vec2 f = p.xy * vec2(7., 15.) - vec2(uStill > .5 ? 0. : uT * .16, 0.); f += vec2(fbm3(f * .6), fbm3(f * .6 + 7.)) * 1.8;
      float skin = fbm(f), core = smoothstep(1., .1, d), t = clamp(core * .52 + (skin - .5) * 2.1 + .10, 0., 1.);
      float plate = smoothstep(.50, .62, fbm3(f * 1.7 + 30.)); t *= 1. - .72 * plate;      // rafts of dark skin ride on it
      vec3 melt = mix(vec3(.10, .006, .001), vec3(2.6, .30, .015), smoothstep(.05, .45, t)); melt = mix(melt, vec3(7., 2.1, .22), smoothstep(.45, 1., t));
      glow = mix(glow, melt, heat); alb *= 1. - heat * .9;
    }
  }
#elif uWorld == 5 || uWorld == 9
  { // a frozen lake under wind-blown snow: the ice is clear, so its cracks and trapped air go down into the dark
    float far = length((p.xy - vec2(uA, 1. / uCt) * .5) / vec2(uA, 1.2)), lie = fbm(p.xy * vec2(2.2, 3.) + 3.) * .62 + far * .72 + .30 * (fbm3(p.xy * vec2(8., 13.) + 2.6 * fbm3(p.xy * 5.)) - .5) + .10 * (fbm3(p.xy * 70.) - .5), snow = smoothstep(.575, .635, lie), white = 0., e = .01;
    float drift = fbm3(p.xy * vec2(5., 9.)), dx = fbm3((p.xy + vec2(e, 0.)) * vec2(5., 9.)) - drift, dy = fbm3((p.xy + vec2(0., e)) * vec2(5., 9.)) - drift;
    vec3 ice = mix(uG0, uG1, smoothstep(.25, .8, fbm3(p.xy * 2.2 + 8.)));
    float sheet = 0.;
    for (int k = 0; k < 9; k++) {                       // each step looks a little deeper: a crack is a pale sheet going down, trapped air a loose cloud of flat discs
      float z = float(k) / 9.; vec2 q = p.xy + vec2(-.020, .060) * z;
      for (int m = 0; m < 2; m++) {                     // cracks run nearly straight and fork where plates meet; most joints are closed
        float S = m == 0 ? 2.1 : 5.2; vec2 w = (q + (vec2(fbm3(q * 6.), fbm3(q * 6. + 9.)) - .5) * .09) * S + float(m) * 7., ca = vec2(0.), cb = vec2(0.); float a = 9., b = 9.;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = floor(w) + vec2(i, j), h = c + .1 + .8 * hash22(c + 11.); float d = length(h - w); if (d < a) { b = a; cb = ca; a = d; ca = h; } else if (d < b) { b = d; cb = h; } }
        float e = dot(w - (ca + cb) * .5, normalize(ca - cb)) / S, open = m == 0 ? smoothstep(.25, .5, hash22(floor((ca + cb) * 3.)).x) : step(.62, hash22(floor((ca + cb) * 3.)).x) * .55, wide = (.0012 + .0045 * vnoise(q * 9.)) * (m == 0 ? 1. : .6);
        white = max(white, open * (k == 0 ? smoothstep(wide + .0016, wide * .4, e) : 0.));
        sheet += open * smoothstep(.012 + .012 * z, 0., e) * (1. - z) * (.25 + 1.2 * fbm3(q * vec2(22., 9.))) * .115;
      }
      vec2 g = q * 17., c = floor(g), h = hash22(c + 3.), j = hash22(c * 1.7 + float(k) * 3.1); float R = .07 + .26 * h.x * h.x, on = smoothstep(.56, .70, vnoise(c * .22 + 2.)) * step(.35, h.y) * step(.45, j.y);
      sheet += on * smoothstep(R, R * .55, length((g - c - .5 - (h - .5) * .7) * vec2(1., 1.25))) * .14 * (1. - z);
    }
    white = max(white, min(.62, sheet));
    ice = mix(ice, vec3(.62, .80, .90), white * .85); ice *= .8 + .4 * fbm3(p.xy * 60.);
    alb = mix(ice, uG2, snow); gloss = mix(1., .12, snow);
    n = normalize(mix(vec3(n.xy * .06, 1.), vec3(-vec2(dx, dy) * 11. + n.xy * .22, 1.), snow));
    glow = uSkyC * (1. - snow) * .34 * smoothstep(.40, .72, fbm3(vec2(p.x * 1.1 + p.y * 1.5, (p.y - p.x * .35) * 5.) + vec2(uStill > .5 ? 0. : uT * .015, 0.)));       // the sky, moving on the ice
#if uWorld == 9
    glow = curtains(p.xy, 0.) * (1. - snow) * (.75 + .5 * fbm3(p.xy * 40.)) + alb * curtains(p.xy, 1.) * snow * .62; pond = 1. - snow;
#endif
    glow += vec3(1.1, 1.2, 1.3) * snow * smoothstep(.93, .99, hash22(floor(p.xy * 420.)).x) * pow(.5 + .5 * sin((uStill > .5 ? 0. : uT * 1.3) + 40. * hash22(floor(p.xy * 420.) + 7.).x), 8.);
  }
#elif uWorld == 10
  glow = heavens(p.xy); alb = vec3(0.); gloss = 0.;
#elif uWorld == 6
  { // wind ripples over long dunes: sharp crests, soft lee sides
    float e = .003, D[3], crest = 0.;
    for (int k = 0; k < 3; k++) { vec2 q = p.xy + (k == 1 ? vec2(e, 0.) : k == 2 ? vec2(0., e) : vec2(0.)); float a = fbm3(q * vec2(1.5, 1.1) + 2.) * 5. + q.x * 1.1 + q.y * 1.5, f = fract(a); float dune = f < .72 ? smoothstep(0., .72, f) : 1. - smoothstep(.72, 1., f); 
      float w = q.x * 150. + q.y * 74. + fbm3(q * 2.) * 40. + fbm3(q * 7.) * 7., r = .5 + .5 * sin(w + .6 * sin(w)); if (k == 0) crest = r; D[k] = dune * .050 + r * .0048 * (.30 + .75 * smoothstep(.3, .65, fbm3(q * 2.4 + 3.))) ; }
    n = normalize(vec3((D[0] - D[1]) / e, (D[0] - D[2]) / e, 1.) + vec3(n.xy * .10, 0.));
    alb = mix(uG0, uG1, smoothstep(.0, .06, D[0])) * (.84 + .26 * crest * smoothstep(.2, .6, fbm3(p.xy * 2.4 + 3.))) * (.90 + .2 * fbm3(p.xy * 160.)); alb = mix(alb, uG2, smoothstep(.72, .9, fbm3(p.xy * 11.)) * .35);
    float blow = smoothstep(.55, .8, fbm3(p.xy * vec2(2.5, 15.) - vec2(uStill > .5 ? 0. : uT * .75, 0.)));
    alb = mix(alb, uG2, blow * .28); gloss = .03;
  }
#endif
`;
