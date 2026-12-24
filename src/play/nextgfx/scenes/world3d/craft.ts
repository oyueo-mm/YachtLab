/**
 * Boards that are one well-made thing: cloth, wood, leather, stone, metal plate. Each gives the lit colour of a point on the table (`craft`), worked out from a
 * height field, so that every groove, pore and stitch catches the same light as the pieces set on it. uG0 dark, uG1 light, uG2 the third colour of the material.
 */
export const CRAFT = `
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
// distance inward from the edge of the board
float inset(vec2 p){ vec2 h = vec2(uA, 1. / uCt) * .5, q = abs(p - h) - h; return -(length(max(q + .06, 0.)) + min(max(q.x, q.y) + .06, 0.) - .06); }
vec3 slope(float a, float b, float c, float e, float k){ return normalize(vec3((a - b) / e * k, (a - c) / e * k, 1.)); }
vec3 lit(vec3 alb, vec3 n, vec3 p, float gloss){ return shade(alb, n, p, 0., gloss, sunlit(p), skylit(p)); }
#if uWorld == 16
// wool: short fibres in every direction, matted together, the nap brushed into soft patches
float wool(vec2 p){ float h = 0.; for (int k = 0; k < 5; k++) { vec2 q = rot(p + float(k) * 3.7, float(k) * .628 + .9 * (fbm3(p * 9. + float(k)) - .5)); h += pow(vnoise(vec2(q.x * 62., q.y * 520.)), 2.); } return h * .32; }
vec4 craft(vec3 p, vec3 a, vec3 b, vec3 s){
  float e = .0012, h = wool(p.xy), nap = fbm3(p.xy * 2.3 + 4.), d = inset(p.xy), soft = s.r > .5 && s.b < .3 ? 1. : 0.;    // velvet is told by its gold thread
  vec3 n = slope(h, wool(p.xy + vec2(e, 0.)), wool(p.xy + vec2(0., e)), e, .0022), alb = mix(a, b, clamp(.12 + h * .75 + (nap - .5) * .55, 0., 1.)); alb *= .86 + .28 * fbm3(p.xy * 37.);
  float seam = exp(-pow((d - .052) / .006, 2.)); alb *= 1. - .45 * seam; n = normalize(n + vec3(0., 0., .001));
  vec3 c = lit(alb, n, p, 0.); float pile = pow(clamp(.5 + 1.6 * (nap - .5) + .35 * (n.x - n.y), 0., 1.), 3.); c += b * (soft > .5 ? 2.2 : .35) * pile * sunlit(p); return vec4(c, 1.);
}
#elif uWorld == 17
// growth rings cut lengthwise: each board has its own heart, so the figure runs from straight lines to arches; knots push the rings aside
vec2 plank(vec2 v, float id, float half_){
  vec2 r = hash22(vec2(id, 3.)); float heart = (r.x - .5) * 3.2 * half_, x = v.x + r.y * 9., y = v.y - heart + .012 * sin(x * 2.3 + id) + .018 * (fbm3(vec2(x * 1.6, id)) - .5); float knot = 0.;
  vec2 kc = vec2(floor(x * .55) + .5, 0.) / .55; vec2 kr = hash22(vec2(floor(x * .55), id + 9.)); if (kr.x > .62) { vec2 q = vec2(x - kc.x - (kr.y - .5), (v.y - (kr.x - .81) * 2.6 * half_)) * vec2(1., 1.9); float k = length(q); knot = exp(-k * k * 900.); y += sign(v.y - (kr.x - .81) * 2.6 * half_) * .030 * exp(-k * k * 260.); }
  float z = .055 + .16 * abs(fract(x * .21 + r.x) - .5), D = length(vec2(y, z)) * 60. + 1.4 * fbm3(vec2(x * 3., v.y * 30.)) + knot * 9.; float f = fract(D); return vec2(smoothstep(0., .72, f) * smoothstep(1., .86, f), knot);
}
vec4 craft(vec3 p, vec3 a, vec3 b, vec3 s){
  vec2 v; float id, gap, lie, half_; vec2 g = p.xy; bool dark = b.r < .3;
  if (dark) {                                          // walnut: a chevron floor, two boards meeting at every spine
    float W = .46, cx = (g.x - uA * .5) / W + .5, col = floor(cx), fx = (fract(cx) - .5) * W, side = mod(col, 2.) < 1. ? 1. : -1.; vec2 q = rot(vec2(fx, g.y), side * .7854); float bw = .105, k = floor(q.y / bw); half_ = bw * .5; v = vec2(q.x, (fract(q.y / bw) - .5) * bw); id = k + col * 31.; gap = min(half_ - abs(v.y), W * .5 - abs(fx)); lie = side;
  } else { float bw = 1. / uCt / 5., k = floor(g.y / bw); half_ = bw * .5; float off = hash11(k + 2.) * 2.2, L = 2.35, m = floor((g.x + off) / L); v = vec2(g.x, (fract(g.y / bw) - .5) * bw); id = k + m * 17.; float ex = (fract((g.x + off) / L) - .5) * L; gap = min(half_ - abs(v.y), L * .5 - abs(ex)); lie = 1.; }
  vec2 w = plank(v, id, half_); float pore = smoothstep(.60, .85, vnoise(vec2(v.x * 26. + id, v.y * 900.))) * (1. - w.x * .7), fig = fbm3(vec2(v.x * 7. + id * 3., v.y * 14.)), tone = hash11(id * 1.7);
  vec3 alb = mix(b, a, w.x * .62) * (.74 + .52 * tone) * (.86 + .28 * fig) * (1. - .45 * pore); alb = mix(alb, a * .28, w.y * .85); alb *= .93 + .14 * vnoise(vec2(v.x * 4., v.y * 1500.));
  float edge = smoothstep(.0, .0045, gap); alb *= mix(.18, 1., edge); vec2 bev = vec2(0.); float bv = smoothstep(.007, .001, gap); vec3 n = normalize(vec3((fig - .5) * .05, (pore * .10 + (w.x - .5) * .03) - sign(v.y) * bv * -.55 * step(half_ - abs(v.y), gap + .0001), 1.)); if (dark) n.xy = rot(n.xy, -lie * .7854);
  vec3 c = lit(alb, n, p, .10); c += coat(n, p, .50 + .30 * pore, sunlit(p), skylit(p)) * edge * (dark ? .8 : .16) * (.55 + .9 * fig); return vec4(c, 1.);
}
#elif uWorld == 18
// hide: pebbles of unequal size packed together, a few long creases
float hide(vec2 p){
  float h = 0.; for (int k = 0; k < 2; k++) { float S = k == 0 ? 58. : 118.; vec2 q = p * S + 1.5 * vec2(fbm3(p * 14.), fbm3(p * 14. + 7.)); float a = 9., b = 9.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = floor(q) + vec2(i, j); float d = length(c + .15 + .7 * hash22(c + float(k) * 9.) - q); if (d < a) { b = a; a = d; } else b = min(b, d); } h += smoothstep(0., .42, b - a) * (k == 0 ? .7 : .3); }
  float crease = smoothstep(.030, .0, abs(fbm3(p * vec2(2.6, 4.)) - .5)) * smoothstep(.45, .7, fbm3(p * 1.7 + 9.)); return h * (1. - .5 * crease) - .35 * crease;
}
// black is quilted in lozenges, brown is one hide with a tooled border
float form(vec2 p, float quilt){
  float d = inset(p); if (quilt > .5) { vec2 q = rot((p - vec2(uA, 1. / uCt) * .5) * vec2(1., .82), .7854) * 3.3, f = abs(fract(q) - .5); float in_ = smoothstep(.10, .14, d); float pil = pow(max(0., 1. - pow(f.x * 2., 3.)) * max(0., 1. - pow(f.y * 2., 3.)), .55); return mix(1., pil, in_) * .062 - .020 * exp(-pow((d - .105) / .006, 2.)); }
  return .016 * smoothstep(.060, .072, d) - .010 * exp(-pow((d - .125) / .004, 2.)) - .010 * exp(-pow((d - .140) / .004, 2.)) + .012 * smoothstep(.0, .03, d);
}
vec4 craft(vec3 p, vec3 a, vec3 b, vec3 s){
  float quilt = b.r < .1 ? 1. : 0., e = .0012, E = .004; vec2 q = p.xy; float h = hide(q), H = form(q, quilt), d = inset(q);
  vec3 n = normalize(vec3((h - hide(q + vec2(e, 0.))) / e * .0036 + (H - form(q + vec2(E, 0.), quilt)) / E, (h - hide(q + vec2(0., e))) / e * .0036 + (H - form(q + vec2(0., E), quilt)) / E, 1.));
  float wear = fbm3(q * 2.4 + 3.); vec3 alb = mix(a, b, clamp(h * .7 + (wear - .5) * .9, 0., 1.)); alb = mix(alb, b * 1.25, smoothstep(.62, .85, wear) * .35); vec3 c = lit(alb, n, p, .42) + coat(n, p, .42, sunlit(p), skylit(p)) * (quilt > .5 ? .45 : .7);
  // saddle stitch: thread that dives in and out
  float at_ = quilt > .5 ? .085 : .100, u = abs(q.x - uA * .5) / (uA * .5) > abs(q.y * uCt - .5) * 2. && d < .2 && min(q.x, uA - q.x) < min(q.y, 1. / uCt - q.y) ? q.y : q.x; float t = fract(u * 27.) - .5, th = length(vec2(max(abs(t) - .26, 0.) / 27., d - at_)); float in_ = smoothstep(.0062, .0046, th); vec3 tn = normalize(vec3((d - at_) * 90., t * 1.2, 1.));
  c *= 1. - .55 * smoothstep(.013, .004, th); c = mix(c, lit(s * (.8 + .3 * sin((u * 27. + (d - at_) * 70.) * 25.)), tn, p, .15), in_); return vec4(c, 1.);
}
#elif uWorld == 19
// marble: broad grey clouds, veins that follow old breaks and thin out, gold where the breaks were filled
float vein(vec2 p, float S, float warp, float w){ vec2 q = p * S + warp * (vec2(fbm(p * S * .7), fbm(p * S * .7 + 9.)) - .5); float v = abs(fbm3(q) - .5), k = fbm3(p * S * 1.3 + 20.); return smoothstep(w * (.25 + 1.6 * k * k), 0., v); }
vec4 craft(vec3 p, vec3 a, vec3 b, vec3 s){
  vec2 q = rot(p.xy, .55) * vec2(1., 1.7); vec3 c, V = eye(p); vec2 par = V.xy / max(V.z, .3) * -.012; float d = inset(p.xy);
  vec2 l = q * vec2(.62, 1.25); float cloud = smoothstep(.34, .72, fbm(l * 1.5 + 1.1 * fbm3(l * 1.3))), deep = vein(l + par * 2., .85, 1.5, .085), mid = max(vein(l + par + 5., 1.5, 1.3, .034), vein(rot(l, -.5) + par + 11., 2.1, 1.5, .026) * .8), fine = vein(l + 2., 3.6, 1.2, .016) * smoothstep(.4, .6, fbm3(q * 2.)); float calm = smoothstep(.0, .55, length((p.xy - vec2(uA, 1. / uCt) * .5) / vec2(uA * .55, .62)));
  vec3 alb = mix(b, a, .62 * cloud); alb = mix(alb, a * .55, deep * mix(.40, .70, calm)); alb = mix(alb, a * .32, mid * mix(.40, .80, calm)); alb = mix(alb, a * .7, fine * .35); alb *= .97 + .06 * vnoise(q * 160.);
  float gold = max(vein(l + par * .5 + 5.03, 1.5, 1.3, .015), vein(rot(l, .35) + 17., 1.2, 1.5, .013)) * smoothstep(.36, .50, fbm3(q * 1.1 + 7.)); float line = smoothstep(.0052, .0036, abs(d - .070)) + smoothstep(.0026, .0012, abs(d - .088)); float m = clamp(gold + line, 0., 1.);
  float e = .003; vec3 n = vec3(0., 0., 1.); n.xy += (vec2(vnoise(p.xy * 90.), vnoise(p.xy * 90. + 5.)) - .5) * .10 * m; n = normalize(n);
  c = lit(alb, vec3(0., 0., 1.), p, 0.) + coat(vec3(0., 0., 1.), p, .42, sunlit(p), skylit(p)) * .42; c = mix(c, polish(s, n, p, .18, sunlit(p), skylit(p)), m); return vec4(c, 1.);
}
#elif uWorld <= 22
// ---- plate. Gold: rays turned on an engine. Silver: a turned rose in a brushed field. Bronze: an old casting, meander round the rim, green in the hollows
float rail(float d, float at_, float w){ return smoothstep(w, w * .4, abs(d - at_)); }
float meander(vec2 g){ vec2 f = fract(g) * 7.; ivec2 i = ivec2(floor(f)); int x = i.x, y = i.y; bool on = y == 0 || y == 6 && x < 6 || x == 5 && y > 1 || y == 2 && x > 1 && x < 6 || x == 2 && y > 1 && y < 5 || y == 4 && x > 1 && x < 4; return on ? 1. : 0.; }
#define SQ (uA > 1.6 ? (uWorld == 21 ? .56 : .72) : 1.)
// the marks of the hammer: shallow dishes of every size, each cut into its neighbours, so that only thin ridges are left standing between them
float beaten(vec2 p){ vec2 q = p * 25. + .35 * vec2(vnoise(p * 7.), vnoise(p * 7. + 7.)); float a = 9.; for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 c = floor(q) + vec2(i, j), h = hash22(c), v = rot(c + h - q, h.y * 6.); v.x *= 1. + .5 * h.x; float d = dot(v, v) * (.55 + .9 * fract(h.x * 7.)) + .30 * fract(h.y * 5.); a = -log(exp(-18. * a) + exp(-18. * d)) / 18.; } return a; }
float cut(float a, float n){ return 1. - abs(fract(a * n / 6.28318) * 2. - 1.); }
float relief(vec2 p){
  vec2 c = p - vec2(uA, 1. / uCt) * .5; float d = inset(p), r = length(c * vec2(SQ, 1.)), a = atan(c.y, c.x * SQ);
#if uWorld == 20
  // a sunburst of long cut rays in two rings: each is two flat faces meeting in a sharp ridge, the way struck metal is, plain steps between them
  float in_ = smoothstep(.118, .124, d), f1 = cut(a, 16.), f2 = cut(a, 32.), rays = r < .118 ? 0. : r < .30 ? f1 * r * .022 * smoothstep(.118, .15, r) : r < .325 ? 0. : f2 * min(r, .9) * .0135 * smoothstep(.325, .36, r);
  return in_ * rays + .007 * smoothstep(.125, .118, r) + .009 * smoothstep(.296, .306, r) * smoothstep(.329, .319, r) + .012 * rail(d, .110, .010) + .010 * rail(d, .020, .012);
#elif uWorld == 21
  float rose = smoothstep(.36, .35, r), L = log(max(r, .02)) * 11.; vec2 bc = vec2(sin(L * 2. + a * 18.), sin(L * 2. - a * 18.)); float w = max(abs(bc.x), abs(bc.y)); return rose * w * .011 * r * smoothstep(.045, .10, r) + .006 * rail(r, .045, .008) + .008 * rail(r, .365, .012) + .004 * rail(r, .392, .006) + .010 * rail(d, .118, .010);
#else
  // a cast wreath of beads between two rims
  float belt = smoothstep(.245, .252, r) * smoothstep(.330, .323, r), t = a / 6.28318 * 40.; vec2 bead = vec2((fract(t) - .5) * 6.28318 * r / 40., r - .2875); float ring = .010 * rail(r, .322, .011) + .010 * rail(r, .253, .011) + .013 * sqrt(max(0., 1. - dot(bead, bead) / (.0185 * .0185)));
  bool up = min(p.x, uA - p.x) < min(p.y, 1. / uCt - p.y); float L = (up ? 1. / uCt : uA) - .068, q = ((up ? p.y : p.x) - .034) / L * floor(L / .078 + .5), band = step(.034, d) * step(d, .104); float g = band * meander(vec2(q, (d - .034) / .070)); return .014 * g + .018 * rail(d, .022, .012) + .018 * rail(d, .118, .012) + (.0030 + .0034 * smoothstep(.35, .65, fbm3(p * 2.6 + 2.))) * beaten(p) * (.45 + .55 * smoothstep(.20, .34, r)) * step(.13, d) * (1. - belt) + .0014 * (fbm3(p * 5.) - .5) + .0004 * (fbm3(p * 40.) - .5) + ring;
#endif
}
vec4 craft(vec3 p, vec3 a, vec3 b, vec3 s){
  float e = uWorld == 20 ? max(.0011, fwidth(p.y) * 1.2) : .0011, H = relief(p.xy); vec3 n = slope(H, relief(p.xy + vec2(e, 0.)), relief(p.xy + vec2(0., e)), e, uWorld == 22 ? .85 : .6); float worn = fbm3(p.xy * 9.), scr = vnoise(vec2(p.x * 9. + p.y * 3., p.y * 700.)), sun = sunlit(p), ao = skylit(p);
  n = normalize(n + vec3(0., (scr - .5) * (uWorld == 21 ? .055 : uWorld == 22 ? .004 : .035), 0.)); float R = uWorld == 20 ? .17 + .06 * worn : uWorld == 21 ? .13 + .07 * worn : .20 + .12 * worn; vec3 c = polish(mix(a, b, smoothstep(.1, .9, worn)), n, p, R, sun, ao);
#if uWorld == 22
  { float h = max(0., dot(n, normalize(uL + eye(p)))); c = c * .92 + mix(vec3(1., .62, .30), vec3(1., .80, .55), worn) * uSunC * sun * (pow(h, 90.) * .34 + pow(h, 500.) * 1.1); float in_ = step(.13, inset(p.xy)), rim_ = beaten(p.xy); c *= mix(1., mix(.94, 1.10, smoothstep(.0, .26, rim_)) * (.90 + .20 * smoothstep(.55, .85, vnoise(rot(p.xy, .6) * vec2(14., 620.)))), in_); }   // each dish keeps its own glint; its ridge is rubbed bright, fine scratches run across
  c /= 1. + .55 * max(0., max(c.r, c.g) - .16);
  float low = smoothstep(.006, -.004, H - .004 * fbm3(p.xy * 30.)), d = inset(p.xy), green = clamp(step(.036, d) * step(d, .102) * low * .9 + smoothstep(.50, .70, fbm(p.xy * 3.1 + 8.)) * smoothstep(.62, .12, d), 0., 1.) * smoothstep(.30, .62, fbm3(p.xy * 60.) + .22 * low);
  c = mix(c, lit(s * (.6 + .8 * fbm3(p.xy * 90.)), normalize(n + vec3(vnoise(p.xy * 200.) - .5, vnoise(p.xy * 200. + 5.) - .5, 0.) * .5), p, .02), green * .9);
#endif
#if uWorld == 20
  { // every ray has one lit face, one in shade, a hair-thin bright ridge and a dark foot wherever it lies, and the far side of the table keeps its share of light
    vec2 w = p.xy - vec2(uA, 1. / uCt) * .5; float r = length(w * vec2(SQ, 1.)), g = atan(w.y, w.x * SQ), N = r < .30 ? 16. : 32., f = cut(g, N), side = step(.5, fract(g * N / 6.28318)), thin = clamp(.0030 * N / (r * 3.14159), .01, .3), face = dot(vec2(-sin(g), cos(g)) * (side * 2. - 1.), normalize(vec2(-.45, .9))), in_ = step(.124, inset(p.xy)) * step(.125, r) * (1. - step(.298, r) * step(r, .328)); c *= mix(1., mix(.50 + .26 * (1. - f), .92 + .34 * f, smoothstep(-.25, .35, face)) * (1. - .55 * smoothstep(thin * 1.6, 0., f)) + .50 * smoothstep(1. - thin, 1., f) + .75 * smoothstep(-.05, .6, face) * f * exp(-pow((r - .20 - .62 * hash11(floor(g * N / 6.28318) + N)) / .13, 2.)), in_ * smoothstep(.12, .24, r)); c *= 1. + .42 * smoothstep(.45, 1., p.x / uA);
  }
  { // black enamel fired into the border and the inner ring, a gold line left standing in it
    float d = inset(p.xy), r = length((p.xy - vec2(uA, 1. / uCt) * .5) * vec2(SQ, 1.)); float en = max(smoothstep(.033, .037, d) * smoothstep(.098, .094, d) * (1. - rail(d, .065, .004)), smoothstep(.304, .309, r) * smoothstep(.321, .316, r));
    c /= 1. + .22 * max(0., max(c.r, c.g) - .45);
    c = mix(c, vec3(.010, .012, .016) + coat(vec3(0., 0., 1.), p, .06, sun, ao) * 1.4, en);
  }
#endif
#if uWorld == 21
  c *= .60; c /= 1. + .42 * max(c.r, max(c.g, c.b));
#endif
  return vec4(c, 1.);
}
#endif
`;
