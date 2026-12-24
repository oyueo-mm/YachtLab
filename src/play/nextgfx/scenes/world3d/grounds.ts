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
/** A stroke of lightning. Shared by the storm's sky and by the hands that call it down (feast.ts). */
export const ARC = `
float arc(vec2 p, vec2 a, vec2 b, float s){                 // a jagged line of light from a to b, with side branches
  vec2 d = b - a; float L = length(d); d /= L; vec2 v = vec2(dot(p - a, d), dot(p - a, vec2(-d.y, d.x))); float u = v.x / L, in_ = smoothstep(-.02, .02, u) * smoothstep(1.02, .92, u);
  float j = (vnoise(vec2(v.x * 9., s)) - .5) * .17 + (vnoise(vec2(v.x * 27., s + 4.)) - .5) * .065 + (vnoise(vec2(v.x * 80., s + 9.)) - .5) * .02; j *= smoothstep(0., .12, u) * smoothstep(1., .85, u) + .15;
  float r = abs(v.y - j), w = mix(1., .45, u), o = (.0085 * w / (r + .0022) + .13 * exp(-r * 15.)) * in_;
  for (int i = 0; i < 2; i++) { float at_ = .25 + .33 * float(i) + .1 * hash11(s + float(i)), x = v.x - at_ * L, sd = i == 0 ? 1. : -1., q = v.y - j * exp(-max(x, 0.) * 6.) - sd * x * .62 - (vnoise(vec2(x * 24., s + 20. + float(i))) - .5) * .06; o += .0015 / (abs(q) + .002) * step(0., x) * smoothstep(.24, .05, x); }
  return o;
}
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
#elif uWorld == 15
// a round floor of slate that hangs in the eye of a thunderstorm. q = place on it: 1 at the rim
#define ROUND (uA > 1.6 ? 1.0 : max(uA * .54, .5 / uCt))
vec2 dais(vec2 p){ return (p - vec2(uA, 1. / uCt) * .5) / ROUND; }   // a true circle, larger than the picture is high: the dice stand on stone and the storm shows at the corners
float brink(vec2 q){ float a = atan(q.y, q.x) / 6.28318 + .5, k = floor(a * 34.), h = hash11(k + 3.); return .985 - .085 * h * h * h - .012 * vnoise(q * 14.); }
// thunderheads from above: heaped, round-topped, lit from the upper left, wound slowly round the floor
float heap(vec2 v){
  float a = 0., k = .60; v += .55 * (vec2(vnoise(v * .9), vnoise(v * .9 + 5.)) - .5);
  for (int o = 0; o < 3; o++) { float d = 9.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = floor(v) + vec2(i, j), h = c + .15 + .7 * hash22(c + float(o) * 9.) - v; d = min(d, dot(h, h)); } a += k * sqrt(max(0., 1. - d * 1.25)); k *= .48; v = v * 2.15 + 3.7; }
  return a;
}
vec3 clouds(vec2 p, float t){
  vec2 c = p - vec2(uA, 1. / uCt) * .5; float l = length(dais(p)), w = .35 * log(l + .1) - t * .010; c = mat2(cos(w), sin(w), -sin(w), cos(w)) * c * 3.0 + 7.; vec2 e = vec2(-.085, .11);
  float a = heap(c), b = heap(c + e), big = smoothstep(.30, .72, fbm3(c * .45 + 2.)), lit = clamp(.50 + (a - b) * 2.4, 0., 1.);
  return mix(vec3(.006, .008, .020), mix(vec3(.010, .013, .040), vec3(.40, .47, .72), lit * lit * (.10 + 1.6 * big * big)), smoothstep(.25, .95, a + .35 * big));
}
// where lightning stands in the clouds at the moment: xy place on the ground plane, z strength (a stroke and its return, then dark)
vec3 strike(float i, float t){
  float T = t / (3.1 + .9 * i) + i * .37, k = floor(T), u = fract(T) * (3.1 + .9 * i), g = 6.28318 * hash11(k * 3.1 + i * 17.); float f = exp(-u * 5.) + .7 * step(.24, u) * exp(-(u - .24) * 3.2);
  return vec3(vec2(uA, 1. / uCt) * .5 + vec2(cos(g), sin(g)) * (uA > 1.6 ? vec2(1.20, .62) : vec2(uA * .52, .52 / uCt)), f * smoothstep(0., .04, u));
}
${ARC}// all the lightning that is seen: the clouds glow from inside, and a bolt runs along the edge of the floor
vec3 bolts(vec2 p, float t){
  vec3 c = vec3(0.); for (int k = 0; k < 2; k++) { float i = float(k); vec3 z = strike(i, t); if (z.z < .01) continue; vec2 d = p - z.xy, C = vec2(uA, 1. / uCt) * .5, n = normalize(vec2(-(z.y - C.y), z.x - C.x)); float s = floor(t / (3.1 + .9 * i) + i * .37) * 3.7 + i * 11.;
    c += z.z * (vec3(.30, .38, .95) * 1.1 * exp(-dot(d, d) * 7.) + (abs(d.x * n.y - d.y * n.x) > .30 ? vec3(0.) : vec3(.70, .80, 1.) * 2.2 * arc(p, z.xy - n * .50, z.xy + n * .55, s))); } return c;
}
// what a stroke throws on stone
float shock(vec2 p, float t){ float f = 0.; for (int k = 0; k < 2; k++) { vec3 z = strike(float(k), t); vec2 d = p - z.xy; f += z.z / (1. + 7. * dot(d, d)); } return f; }
// eight bolts broken into the stone, from the inner ring to the outer: x the light of a full one, y which of them
vec2 cracks(float l, float a){
  if (l < .225 || l > .64) return vec2(0.);
  float b = a * 8., s = floor(b), v = (fract(b) - .5) / 8. * 6.28318 * l, jag = (vnoise(vec2(l * 13., s * 7. + 2.)) - .5) * .105 + (vnoise(vec2(l * 37., s * 7. + 9.)) - .5) * .040, r = abs(v - jag * smoothstep(.22, .34, l)), w = mix(.012, .003, smoothstep(.23, .62, l));
  return vec2(smoothstep(.64, .60, l) * (smoothstep(w, w * .3, r) * 1.6 + .30 * exp(-r * 38.)), s);
}
float charge(float s, float l, float t){ return .42 + .58 * pow(.5 + .5 * sin(l * 9. - t * 1.7 + s * 2.4), 3.); }
// silver let into the slate in fine lines, and the charge that runs in the broken lines between: x the metal, y the light
vec2 inlay(vec2 p, float t){
  vec2 q = dais(p); float l = length(q), a = atan(q.y, q.x) / 6.28318, R = ROUND, px = .0045 / R, m = 0.;
#define LINE(x, w) smoothstep((w) + px, (w) - px, abs(x))
  m = max(LINE(l - .640, .0055), LINE(l - .657, .0034)); m = max(m, max(LINE(l - .862, .0065), LINE(l - .840, .0034))); m = max(m, max(LINE(l - .212, .0050), LINE(l - .232, .0032)));
  float k = floor(a * 32.), f = (fract(a * 32.) - .5) / 32. * 6.28318 * l, y = (l - .75) / .068; vec2 h = hash22(vec2(k, 4.));                 // letters of a lost alphabet: a stave and one or two broken arms
  float in_ = step(abs(y), 1.), run_ = LINE(f, .0042) * in_; run_ = max(run_, LINE(f - .030 * (1. - abs(y - .35 + .5 * h.x) * 2.2), .0040) * step(0., f - .002) * in_ * step(abs(y - .35 + .5 * h.x), .45)); run_ = max(run_, LINE(f + .026 * (1. - abs(y + .45 * h.y) * 2.4), .0040) * step(f, .002) * step(.35, h.x) * step(abs(y + .45 * h.y), .42)); m = max(m, run_ * .85);
  vec2 z = cracks(l, a); return vec2(m, z.x * charge(z.y, l, t) + run_ * .16 * (.5 + .5 * sin(a * 12.566 - t * .7)));
}
#elif uWorld == 11
const vec3 PAPER = vec3(.955, .925, .855), INK = vec3(.075, .078, .085);
// mulberry paper: long fibres every way, a little cloudiness, darker to the edges
vec3 hanji(vec2 p){
  float f = 0.; for (int k = 0; k < 3; k++) { float a = float(k) * 1.1 + .3; mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a)); vec2 q = R * p + .04 * fbm3(p * 5. + float(k) * 7.); f += smoothstep(.72, .95, vnoise(vec2(q.x * 7., q.y * 260.))) * .5; }
  vec2 e = min(p * vec2(1., uCt), vec2(uA - p.x, 1. - p.y * uCt)); return PAPER * (.985 - .035 * f + .05 * (fbm3(p * 2.4) - .5) + .03 * (fbm3(p * 140.) - .5)) * (.90 + .10 * smoothstep(0., .25, min(e.x, e.y)));
}
vec3 wash(vec3 c, float ink){ return mix(c, INK, clamp(ink, 0., 1.) * .96); }
// a skyline of steep, broken peaks: each stands on its own foot, some tall, most not
float narrow(){ return uA > 1.6 ? 1. : .74; }
// the two near masses are placed, not left to chance: a cliff on the right, split where the water comes down, and a shoulder on the left
float massif(float x){
  float n = narrow(), a = (uA - x) / n, b = x / n; vec2 r = vec2(.05 * (fbm3(vec2(x * 9., 2.)) - .5) + .018 * (vnoise(vec2(x * 60., 3.)) - .5), .03 * (vnoise(vec2(x * 23., 8.)) - .5));
  float h = max(.50 * exp(-pow(abs(a - .13) * 5.2, 2.2)), .40 * exp(-pow(abs(a - .49) * 6.4, 1.8))); h = max(h, .25 * exp(-pow(abs(a - .32) * 3.4, 3.)));
  h = max(h, max(.33 * exp(-pow(abs(b - .02) * 4.6, 1.8)), .15 * exp(-pow(abs(b - .34) * 5.2, 1.7)))); return h + (r.x + r.y) * smoothstep(.0, .12, h);
}
float fallX(float y){ return uA - narrow() * (.318 + .010 * sin(y * 23.)); }
// falling water is bare paper with a few hair lines in it: how much of a point is the fall, and the ink on it
vec2 fall(vec2 q, float t){
  float x = q.x - fallX(q.y), w = .011 + .016 * smoothstep(.60, .36, q.y) + .003 * vnoise(vec2(q.y * 40., 1.)), m = smoothstep(w, w * .7, abs(x)) * smoothstep(.598, .585, q.y) * smoothstep(.30, .40, q.y);
  return vec2(m, .5 * smoothstep(.60, .85, vnoise(vec2(x * 420., q.y * 11. + t * 2.6)))  + .5 * smoothstep(w * .55, w, abs(x)));
}
float skyline(float x, float s, float wide, float tall){
  if (s > 8.) return massif(x);
  float h = 0.; x = x / wide + s * 13.7;
  for (int j = -1; j <= 1; j++) { float c = floor(x) + float(j); vec2 r = hash22(vec2(c, s * 7.)); float d = (x - c - .2 - .6 * r.x) * (1.15 + .5 * r.y); d += .16 * (vnoise(vec2(x * 3.1, s)) - .5); float w = mix(1.5, 3.1, r.y); h = max(h, tall * (.16 + .84 * r.y * r.y) * (1. - .22 * smoothstep(.0, .09, abs(d + .05)) * step(.5, r.x)) * exp(-pow(abs(d) * w, 1.35 + 1.1 * r.x))); }
  return h + .035 * tall * (fbm3(vec2(x * 7., s * 3.)) - .5) * 4. + .02 * tall * abs(vnoise(vec2(x * 31., s)) - .5);
}
// one range: a loaded brush runs along the crest and lifts off, dry strokes hang down the rock with the slope, all of it sinks into the mist
float range(vec2 q, float foot, float s, float wide, float tall, float dark){
  float H = foot + skyline(q.x, s, wide, tall), d = H - q.y; if (d < -.03 * tall) return 0.;
  float dx = (skyline(q.x + .07, s, wide, tall) - skyline(q.x - .07, s, wide, tall)) / .14, press = .3 + 1.3 * vnoise(vec2(q.x * 9. / wide, s * 5.));
  float crest = smoothstep(-.002, .002, d) * exp(-max(d, 0.) / (.010 * press * (.4 + tall))) * (.35 + .65 * press);
  vec2 w = vec2(q.x + d * clamp(dx, -1.6, 1.6) * .26 + .014 * vnoise(vec2(q.x * 5., q.y * 13.)), d); float cun = fbm3(vec2(w.x * 62. / (.5 + wide), w.y * 9. + s)) * .65 + .35 * vnoise(vec2(w.x * 190., w.y * 22.)), fold = smoothstep(.42, .70, fbm3(vec2(w.x * 7. / wide, w.y * 3. + s * 4.)));
  float body = smoothstep(.0, .004, d) * (smoothstep(.50, .72, cun) * .85 * (.35 + fold) + .20 + .42 * fold), sink = exp(-max(d, 0.) / (tall * .60)) * smoothstep(foot - .02 + (s > 8. ? .05 : 0.), foot + (s > 8. ? .62 : .34) * tall + .02, q.y + .05 * (fbm3(q * 6. + s) - .5));
  // pines on the crest, small as they are from here
  float cell = q.x * 95. / (.4 + wide) + 1.6 * vnoise(vec2(q.x * 21., s)), id = floor(cell); vec2 r = hash22(vec2(id, s * 3. + 1.)); float up = q.y - H + .004, t = up / (.007 + .012 * r.y) / (.4 + tall * 1.4), tree = step(.35, r.x) * smoothstep(.10, .25, (H - foot) / tall) * smoothstep(.50, .62, vnoise(vec2(q.x * 5. / wide, s * 9.))) * step(-.4, t) * smoothstep(1.05, .75, length(vec2((fract(cell) - .5) * 1.25, (t - .45) * 1.7)) + .5 * (vnoise(q * 420.) - .3));
  return dark * max(max(crest, body) * sink, tree * .55 * smoothstep(.1, .5, sink + crest));
}
vec3 hide(vec3 c, vec3 paper, vec2 q, float foot, float s, float wide, float tall){ return mix(c, paper, .92 * smoothstep(-.001, .004, foot + skyline(q.x, s, wide, tall) - q.y) * smoothstep(foot - .04, foot + .10, q.y)); }
vec3 landscape(vec2 p){
  float t = uStill > .5 ? 0. : uT; vec3 c = hanji(p); vec2 q = vec2(p.x, p.y * uCt); float n = uA > 1.6 ? 1. : .72;
  // the sun, one dab of cinnabar
  float sun = length(q - vec2(uA * (uA > 1.6 ? .845 : .80), .885)); c = mix(c, vec3(.74, .16, .10), .78 * smoothstep(.062, .056, sun + .006 * (fbm3(q * 30.) - .5)) * (.72 + .28 * fbm3(q * 22.)));
  float mist = fbm(vec2(q.x * 1.3 - t * .018, q.y * 4.2) + 3.), open = smoothstep(.42, .62, mist);
  vec3 paper = c; c = wash(c, range(q, .60, 1., .34 * n, .30, .30)); c = hide(c, paper, q, .54, 2., .50 * n, .36); c = wash(c, range(q, .54, 2., .50 * n, .36, .56) * (1. - .55 * open));
  float side = smoothstep(.22, .50, abs(p.x / uA - .5));                  // the near masses stand at the sides and leave the middle to the mist
  c = hide(c, paper, q, .33, 9., .34, .42); c = wash(c, range(q, .33, 9., .34, .42, 1.05) * (1. - .35 * open));
  vec2 wf = fall(q, t); c = mix(c, wash(hanji(p) * 1.02, wf.y * .55), wf.x);
  c = mix(c, hanji(p) * 1.015, 1. * smoothstep(.26, .52, mist) * exp(-pow((q.y - .46) / .13, 2.)) * (1. - .55 * side));
  // still water at the foot: a few long strokes that come and go
  float shore = .34 - .10 * side, wv = vnoise(vec2(q.x * 3.2 + t * .05, q.y * 46. - t * .06)) * vnoise(vec2(q.x * 11. - t * .08, q.y * 90.)); c = wash(c, smoothstep(.40, .62, wv) * .40 * smoothstep(.38, .62, vnoise(vec2(q.x * 1.7 + 4., q.y * 9.))) * smoothstep(shore, shore - .10, q.y) * (.4 + .6 * fbm3(q * 5.)));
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
  { // cooled basalt, split into broad flat slabs with straight edges; near the streams the joints stand open and the melt shows between them
    float d = course(p.xy), warm = smoothstep(3.0, .8, d), e = max(.003, fwidth(p.y) * 1.2), H[3], id = 0., gap = 0.;
    for (int k = 0; k < 3; k++) {
      vec2 v = p.xy + (k == 1 ? vec2(e, 0.) : k == 2 ? vec2(0., e) : vec2(0.)), w = v * 3.6; vec2 ca = vec2(0.), cb = vec2(0.); float a = 9., b = 9.;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = floor(w) + vec2(i, j), h = c + .08 + .84 * hash22(c + 3.); float l = length(h - w); if (l < a) { b = a; cb = ca; a = l; ca = h; } else if (l < b) { b = l; cb = h; } }
      float g = dot(w - (ca + cb) * .5, normalize(ca - cb)) / 3.6 + .0035 * (vnoise(v * 60.) - .5); vec2 r = hash22(floor(ca) + 9.); if (k == 0) { id = r.x; gap = g; }
      float width = .006 + .021 * warm * warm * r.y; H[k] = smoothstep(width - .003, width + .014, g) * (.040 + .022 * r.x + dot(v - ca / 3.6, r - .5) * .16 + .004 * smoothstep(.47, .53, fbm3(v * vec2(6., 9.) + r * 9.))) + .0035 * fbm3(v * 90.);
    }
    float width = .006 + .021 * warm * warm, in_ = smoothstep(1.02, .80, d) , open = smoothstep(width + .006, width - .004, gap) * warm;
    n = normalize(vec3((H[0] - H[1]) / e * .75, (H[0] - H[2]) / e * .75, 1.)); alb = mix(uG0, uG1, .20 + .55 * id + .35 * fbm3(p.xy * 30.)); alb = mix(alb, uG2, .30 * smoothstep(.55, .75, fbm3(p.xy * 3. + 20.))); { float k = smoothstep(e, e + .016, gap); alb *= mix(.04, 1., k); gloss = .35 * k; }      // the foot of a joint is dark: a flat floor there would glint in dashes
    glow = alb * ember(p, n) * .9;
    // the melt: hottest along the middle, wrinkled across by its own drag, with a dark red skin that thickens toward the banks and breaks into rafts
    float t = uStill > .5 ? 0. : uT; vec2 f = vec2(p.x * 2.6 - t * .10, p.y * 9.); float core = smoothstep(1.0, .10, d + .30 * (fbm3(vec2(p.x * 4. - t * .10, p.y * 7.)) - .5)), run = fbm3(f + .8 * vnoise(f * 1.3)), grain = fbm3(vec2(p.x * 16. - t * .22, p.y * 60.));
    vec3 melt = mix(vec3(.75, .045, .004), vec3(3.3, .42, .018), smoothstep(.10, .75, core * .8 + .5 * (run - .4))); melt = mix(melt, vec3(6.2, 1.65, .13), smoothstep(.62, 1.05, core * .75 + .75 * (grain - .15)) * core);
    float wrinkle = .5 + .5 * sin(p.x * 70. - t * .9 + 9. * (1. - core) + 7. * vnoise(f * 2.)); melt *= .74 + .34 * wrinkle * (.4 + .6 * grain);
    float raft = smoothstep(.50, .60, fbm3(vec2(p.x * 9. - t * .16, p.y * 17.) + 30.) + .13 * (1. - core)), lip = raft * (1. - smoothstep(.60, .72, fbm3(vec2(p.x * 9. - t * .16, p.y * 17.) + 30.) + .13 * (1. - core))); melt = mix(melt, vec3(.055, .012, .006) * (.6 + grain) + vec3(1.6, .16, .01) * lip, raft * .92);
    glow = mix(glow, mix(vec3(.55, .035, .004), vec3(4.6, .95, .05), warm * warm * (.35 + .65 * smoothstep(width, 0., gap)) * smoothstep(2.6, 1.0, d + .8 * vnoise(p.xy * 26.))), open); alb *= 1. - open;
    glow = mix(glow, melt, in_); alb *= 1. - in_; gloss *= 1. - in_;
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
    glow = curtains(p.xy, 0.) * (1. - snow) * (.75 + .5 * fbm3(p.xy * 40.)) + alb * curtains(p.xy, 1.) * snow * .62; pond = (1. - snow) * (1. - .92 * min(1., white * 1.5)); glow *= mix(1., mix(.38, 1., smoothstep(.555, .50, lie)), 1. - snow); glow += vec3(.55, .80, .86) * white * (1. - snow) * (.10 + .75 * curtains(p.xy, 1.));
#endif
    glow += vec3(1.1, 1.2, 1.3) * snow * smoothstep(.93, .99, hash22(floor(p.xy * 420.)).x) * pow(.5 + .5 * sin((uStill > .5 ? 0. : uT * 1.3) + 40. * hash22(floor(p.xy * 420.) + 7.).x), 8.);
  }
#elif uWorld >= 16
  { vec4 made = craft(p, uG0, uG1, uG2); o = vec4(film(made.rgb * uCloud, p), uStill > .5 ? made.a : 1.); return; }
#elif uWorld == 15
  { // slate laid in rings, silver let into it; past the broken rim there is only the storm
    float e = max(.003, fwidth(p.y) * 1.2), H[3], id = 0., seam = 1.; vec2 q0 = dais(p.xy); float l0 = length(q0), rim = brink(q0);
    for (int k = 0; k < 3; k++) {
      vec2 v = p.xy + (k == 1 ? vec2(e, 0.) : k == 2 ? vec2(0., e) : vec2(0.)), q = dais(v); q += (vec2(fbm3(v * 5.), fbm3(v * 5. + 8.)) - .5) * .012; float l = length(q), a = atan(q.y, q.x) / 6.28318 + .5, R = ROUND;
      float ring = l < .235 ? 0. : l < .62 ? 1. : l < .88 ? 2. : 3., lo = ring < .5 ? -1. : ring < 1.5 ? .235 : ring < 2.5 ? .62 : .88, hi = ring < .5 ? .235 : ring < 1.5 ? .62 : ring < 2.5 ? .88 : 9., n_ = ring < .5 ? 1. : ring < 1.5 ? 8. : ring < 2.5 ? 14. : 34.;
      float c = a * n_ + (ring == 1. ? .5 : 0.), h = hash21(vec2(floor(c), ring)), d = min(l - lo, hi - l) * R; if (ring > .5) d = min(d, (.5 - abs(fract(c) - .5)) / n_ * 6.28318 * l * R); if (k == 0) { id = h; seam = d; }
      vec2 m = inlay(v, 0.); H[k] = smoothstep(.0, .010, d) * (.020 + .006 * h + .014 * (fbm3(v * 4. + h * 9.) - .5) + .004 * (fbm3(v * 17. + h * 9.) - .5)) + .0012 * fbm3(v * 90.) - .0035 * m.x - .006 * min(1., m.y);
    }
    vec2 m = inlay(p.xy, uStill > .5 ? 2. : uT); float t = uStill > .5 ? 0. : uT, on = smoothstep(rim + .006, rim - .004, l0); n = normalize(vec3((H[0] - H[1]) / e, (H[0] - H[2]) / e, 1.));
    alb = mix(uG0, uG1, id * .55 + .6 * (fbm3(p.xy * 6.) - .25)) * (.85 + .28 * fbm3(p.xy * 110.)); float foot = smoothstep(e, e + .010, seam); alb *= mix(.06, 1., foot); gloss = .8 * foot; alb = mix(alb, vec3(.30, .35, .44), m.x * .75);
    float f = uStill > .5 ? 0. : shock(p.xy, t); vec2 to = normalize(vec2(uA, 1. / uCt) * .5 - p.xy + 1e-3); glow = vec3(.22, .55, 1.4) * m.y + vec3(1.2, 1.5, 1.8) * m.y * m.y * .6; glow += alb * vec3(1.6, 2.1, 3.6) * f * (.35 + 1.4 * max(0., dot(n.xy, -to)));
    float lip = smoothstep(.035, .0, rim - l0); alb = mix(alb, uG1 * 1.5, lip * .6); glow += vec3(.03, .05, .10) * lip;
    vec3 out_ = clouds(p.xy, t) * mix(.30, 1., smoothstep(rim, rim + .16, l0)); if (uStill < .5) out_ += bolts(p.xy, t) * smoothstep(rim - .02, rim + .03, l0);
    if (uStill > .5 || on < .999) { for (int k = 1; k <= 20; k++) { float h = float(k) * .0055; vec2 q = dais(p.xy + vec2(0., h)); float under = smoothstep(.007, -.007, length(q) - brink(q)) * smoothstep(.10, -.22, q.y); if (under > .01) { float s_ = 1. - h / .115, a = atan(q.y, q.x); out_ = mix(out_, vec3(.060, .072, .110) * s_ * (.25 + .9 * smoothstep(.30, .62, vnoise(vec2(a * 9. + 2. * vnoise(p.xy * 9.), p.y * 34.))) + .3 * vnoise(p.xy * 60.)) + vec3(.05, .12, .34) * s_ * s_ * s_ * .35, smoothstep(0., .30, s_) * under); if (under > .99) break; } } }      // the floor is thick: its near side drops into the dark
    if (on < .999) { glow = mix(out_, glow, on); alb *= on; gloss *= on; } pond = 1. - on;
  }
#elif uWorld == 13
  { // a linen cloth laid a little askew over an oak table
    vec2 c = (p.xy - vec2(uA, 1. / uCt) * .5) * mat2(.9994, .035, -.035, .9994), half_ = vec2(uA, 1. / uCt) * .5 - vec2(uA > 1.6 ? .17 : .055, .075); vec2 q = abs(c) - half_ - .004 * sin(c.yx * vec2(23., 19.)); float out_ = max(q.x, q.y);
    // oak boards
    vec2 w = p.xy; float board = floor(w.y * 4.2), jy = abs(fract(w.y * 4.2) - .5); w.x += hash11(board + 3.) * 9.; float g1 = fbm3(vec2(w.x * 2.2, w.y * 34.) + fbm3(vec2(w.x * 1.6, w.y * 5.)) * 5.), g2 = fbm3(vec2(w.x * 9., w.y * 260.));
    vec3 oak = mix(uG0, uG1, smoothstep(.25, .75, g1)) * (.70 + .5 * g2) * (.84 + .32 * hash11(board)) * mix(1., .25, smoothstep(.485, .497, jy)); vec3 on = normalize(vec3(0., (g2 - .5) * .35, 1.));
    // the cloth: folds from the drawer it lay in, a gingham woven of crossing threads, a stitched hem
    float e = .004, F[3]; for (int k = 0; k < 3; k++) { vec2 v = c + (k == 1 ? vec2(e, 0.) : k == 2 ? vec2(0., e) : vec2(0.)); vec2 cr = abs(fract(v * vec2(1.35, 1.9) + .5) - .5) / vec2(1.35, 1.9); F[k] = -.0045 * exp(-cr.x * 60.) - .0045 * exp(-cr.y * 60.) + .030 * fbm3(v * 2.3 + 4.) + .010 * fbm3(v * 6.); }
    vec2 t = c * 118., weave = fract(t); float over = mod(floor(t.x) + floor(t.y), 2.); vec2 chk = step(.5, fract(c * 7.4)); vec3 warp = mix(uG2, vec3(.50, .155, .13), chk.x), weft = mix(uG2, vec3(.50, .155, .13), chk.y);
    float round_ = over > .5 ? sin(weave.x * 3.1416) : sin(weave.y * 3.1416); vec3 linen = mix(weft, warp, over > .5 ? .85 : .15) * (.80 + .28 * round_) * (.93 + .14 * vnoise(c * vec2(9., 300.)));
    float hem = smoothstep(.0025, .0, abs(out_ + .022) - .0016) * step(.4, fract((q.x > q.y ? c.y : c.x) * 60.)); linen = mix(linen, vec3(.86, .80, .70), hem); linen *= 1. - .18 * smoothstep(.0035, .0, abs(out_ + .030));
    float in_ = smoothstep(.0015, -.0015, out_), shade_ = smoothstep(.030, .0, max(abs(c.x - .012) - half_.x, abs(c.y + .014) - half_.y)); alb = mix(oak * (1. - .55 * shade_), linen, in_); n = mix(on, normalize(vec3((F[0] - F[1]) / e, (F[0] - F[2]) / e, 1.)), in_); gloss = mix(.35, .02, in_);
  }
#elif uWorld == 14
  { // a blanket knitted by hand: plain stitches between cables that cross over and under
    vec2 k = p.xy * vec2(30., 25.); float col = floor(k.x), x = fract(k.x) - .5, row = k.y + abs(x) * 1.5, y = fract(row) - .5; float h = sqrt(max(0., 1. - pow(abs(abs(x) - .25) / .27, 2.))) * (.55 + .45 * cos(y * 6.28)), slope = sign(x) * (abs(x) - .25) * 3.4;
    vec3 sn = vec3(slope, -sin(y * 6.28) * .75, 1.); float ply = .5 + .5 * sin((row * 2. + abs(x) * 7.) * 6.28);
    float gap = uA > 1.6 ? 52. : 26., cx = mod(p.x * 30. - uA * 15., gap) - gap * .5, cab = smoothstep(3.4, 3.0, abs(cx)), ph = p.y * 7.5; float sA = sin(ph) * 1.55, dA = abs(cx - sA), dB = abs(cx + sA), up = cos(ph), a = max(0., 1. - pow(dA / 1.7, 2.)), b = max(0., 1. - pow(dB / 1.7, 2.)); a = sqrt(a) * (1. + .5 * up); b = sqrt(b) * (1. - .5 * up);
    bool A = a > b; float D = A ? cx - sA : cx + sA, T = A ? atan(cos(ph) * 1.55 * .25) : -atan(cos(ph) * 1.55 * .25); vec2 cq = vec2(D, p.y * 30.); cq.x -= 0.; float st = abs(fract(cq.y * .85 + abs(fract(D * 1.18) - .5) * 1.5) - .5); float rope = max(a, b);
    vec3 cn = vec3(D * .55 + (fract(D * 1.18) - .5) * .9, (st - .25) * 2.2 + sin(T) * .5, 1.); float ch = rope * (.72 + .5 * st);
    sn = mix(sn, cn, cab * step(.05, rope)); h = mix(h, ch, cab); float gutter = cab * smoothstep(.35, .05, rope) + smoothstep(.45, .0, abs(abs(cx) - 3.35)) * .8;
    float fuzz = fbm3(p.xy * vec2(260., 210.)); alb = mix(uG0, uG1, clamp(h * .8 + .1, 0., 1.)) * (.74 + .30 * ply * (1. - cab) + .18 * cab) * (.82 + .36 * fuzz) * (1. - .42 * clamp(gutter, 0., 1.)); alb = mix(alb, uG2, .07 * smoothstep(.62, .8, fuzz)); n = normalize(vec3(sn.xy * .85 + (fuzz - .5) * .3, sn.z)); gloss = 0.;
    float fold = fbm3(p.xy * 2.1 + 2.); n = normalize(n + vec3(fbm3(p.xy * 2.1 + vec2(2.03, 2.)) - fold, fbm3(p.xy * 2.1 + vec2(2., 2.03)) - fold, 0.) * 8.);
  }
#elif uWorld == 11
  o = vec4(landscape(p.xy), 1.); return;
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
