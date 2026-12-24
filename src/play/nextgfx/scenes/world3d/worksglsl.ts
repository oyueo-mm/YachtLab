/** Grounds of the boards that are a made world of their own: a sea chart, a circuit board, a city, a world of blocks, a raked garden. Same terms as craft.ts; the alpha is how much a point glows by itself (1 none, 0 full). */
export const WORKS = `
#if uWorld == 23
// land is where the noise stands high; the same field gives the shore, the tint along it and the depth lines
float landAt(vec2 p){ vec2 v = vec2(p.x / uA, p.y * uCt) - .5; float rim = smoothstep(.30, .62, max(abs(v.x) * 1.05, abs(v.y)) + .10 * sin(v.x * 5. + v.y * 3. + 1.)); return fbm(p * 2.6 + 21.) + .30 * rim + .035 * vnoise(p * 34.); }
float ink(float d, float w){ return smoothstep(w, w * .35, abs(d)); }
float paper(vec2 p){ vec2 v = vec2(p.x / uA, p.y * uCt); float f = (vnoise(rot(p, .4) * vec2(60., 420.)) + vnoise(rot(p, -1.) * vec2(420., 60.))) * .0010 + .010 * fbm3(p * 4.); for (int i = 1; i < (uA > 1.6 ? 4 : 3); i++) f += .0035 * exp(-abs(v.x - float(i) / (uA > 1.6 ? 4. : 3.)) * 90.) * (i == 2 ? -1. : 1.); return f - .0035 * exp(-abs(v.y - .5) * 90.); }
float star(vec2 q, float n, float R, float r){ float a = atan(q.y, q.x), s = 3.14159 / n; a = abs(mod(a + s, 2. * s) - s); vec2 u = length(q) * vec2(cos(a), sin(a)), A = vec2(R, 0.), B = r * vec2(cos(s), sin(s)), e = B - A; return ((u.x - A.x) * e.y - (u.y - A.y) * e.x) / length(e); }
vec4 craft(vec3 p, vec3 a, vec3 b, vec3 s){
  vec2 g = p.xy, m = vec2(uA, 1. / uCt); float d = inset(g) - .022 - .012 * fbm3(g * 16.), e = .0016, h = paper(g); bool wide = uA > 1.6;
  if (d < 0.) { float w = fbm3(vec2(g.x * 5., g.y * 70.)); return vec4(lit(mix(vec3(.020, .010, .006), vec3(.085, .040, .020), w), normalize(vec3(0., (w - .5) * .4, 1.)), p, .1) * (1. - .75 * smoothstep(-.030, .0, d)), 1.); }
  vec3 n = slope(h, paper(g + vec2(e, 0.)), paper(g + vec2(0., e)), e, .9); float old = fbm(g * 2.1 + 3.), stain = smoothstep(.62, .60, abs(length(g - m * vec2(.70, .66)) - .16) * 24. + .2 * vnoise(g * 30.)) * .10;
  vec3 c = mix(b, a, clamp(.15 + .9 * (old - .3) + .75 * smoothstep(.10, .0, d) + stain, 0., 1.)); c *= .93 + .14 * vnoise(g * 300.);
  float frame = step(.052, d), z = landAt(g), sea = smoothstep(.60, .585, z), l = 0.;
  c = mix(c, c * mix(vec3(.50, .80, .86), vec3(.26, .56, .62), smoothstep(.40, .60, z)), sea * frame * .85); c = mix(c, c * vec3(.92, .78, .48), (1. - sea) * frame);
  float px = .0021; float zx = landAt(g + vec2(.002, 0.)) - z, zy = landAt(g + vec2(0., .002)) - z, gr = max(length(vec2(zx, zy)) / .002, .25);
  l = max(l, ink((z - .592) / gr, px * 1.6)); for (int i = 1; i < 5; i++) l = max(l, ink((z - .592 + .0075 * float(i) * gr * .9) / gr, px * .6) * (.75 - .13 * float(i)));
  l = max(l, ink((z - .50) / gr, px * .5) * .35 * step(.35, fract(g.x * 34. + g.y * 21.))); l = max(l, ink((z - .43) / gr, px * .5) * .28 * step(.5, fract(g.x * 30. - g.y * 24.)));
  if (sea < .5) { // hills drawn one by one on the land
    vec2 q = g * vec2(13., 17.); q.x += .5 * mod(floor(q.y), 2.); vec2 id = floor(q), f = fract(q) - vec2(.5, .3); float on = step(.42, hash22(id).x) * step(.63, landAt((id + .5) / vec2(13., 17.))), hh = hash22(id + 5.).y; f.x += .22 * (hash22(id + 7.).x - .5); float pk = .20 + .26 * hh - abs(f.x) * (1.0 + .5 * hh) - .035 * sin(f.x * 23. + id.x) - f.y; l = max(l, on * (ink(pk * .066, px) * step(abs(f.x), .34) + step(0., f.x) * step(0., pk) * step(0., f.y + .02) * .55 * step(.45, fract((f.x * 1.3 + f.y) * 9.)))); }
  // two roses of the winds and the lines that sail from them
  vec2 R1 = m * (wide ? vec2(.80, .40) : vec2(.80, .60)), R2 = m * (wide ? vec2(.24, .58) : vec2(.22, .74)); vec2 q1 = g - R1, q2 = g - R2; float s16 = .392699;
  float t1 = abs(mod(atan(q1.y, q1.x) + s16 * .5, s16) - s16 * .5) * length(q1), t2 = abs(mod(atan(q2.y, q2.x) + s16 * .5, s16) - s16 * .5) * length(q2); float lines = max(ink(t1, px * .45), ink(t2, px * .45)) * sea * .62;
  float r1 = length(q1), RR = wide ? .150 : .125; if (r1 < RR * 1.35) { lines *= smoothstep(RR * 1.05, RR * 1.3, r1); vec2 q = q1 / RR; float s8 = star(rot(q, .3927), 8., .62, .22), s4 = star(q, 4., .96, .20), side = step(0., sin(4. * atan(q.y, q.x))), side2 = step(0., sin(8. * atan(q.y, q.x) + 3.1416));
    c = mix(c, vec3(.50, .36, .17), .22 * smoothstep(1.02, .98, length(q))); l = max(l, max(ink((length(q) - 1.02) * RR, px), ink((length(q) - .93) * RR, px * .5))); l = max(l, ink((length(q) - .975) * RR, .0035) * step(.5, fract(atan(q.y, q.x) * 5.0930)));
    if (s8 < 0.) { c = mix(c, mix(vec3(.10, .25, .27), b, side2 * .8), .9); } l = max(l, ink(s8 * RR, px * .6)); if (s4 < 0.) { c = mix(c, mix(s, b * 1.05, side), .94); l *= .0; } l = max(l, ink(s4 * RR, px * .7)); }
  l = max(l, lines);
  // the course: dashes from harbour to a cross
  float u = (g.x / uA - .12) / .60, cy = m.y * (.40 + .20 * sin(u * 5.2 + .5) * (1. - .3 * u)); float sl = m.y * .20 * 5.2 * cos(u * 5.2 + .5) / (.60 * uA); float cd = (g.y - cy) / sqrt(1. + sl * sl); vec3 red = vec3(.42, .040, .022); float co = smoothstep(.0052, .0034, abs(cd)) * step(0., u) * step(u, 1.) * step(.42, fract(u * uA * 19.)); c = mix(c, red, co * .85);
  vec2 X = g - vec2(uA * .72, m.y * (.40 + .20 * sin(5.7) * .7)); vec2 k = abs(rot(X, .6)); c = mix(c, red, .9 * smoothstep(.0065, .0045, min(k.x, k.y)) * step(max(k.x, k.y), .032));
  // the serpent: three coils, a neck, a tail
  vec2 S = (g - m * (wide ? vec2(.53, .79) : vec2(.60, .83))) / (wide ? .062 : .055); for (int i = 0; i < 4; i++) { float o_ = float(i), w = 1. - .16 * o_; vec2 q = S - vec2(o_ * 1.45 - (o_ * o_) * .10, 0.); float rr = length(q / w); if (q.y > 0.) { float body = smoothstep(.86, .84, rr) * smoothstep(.46, .48, rr); c = mix(c, vec3(.12, .27, .24) * (.7 + .5 * smoothstep(.5, .85, rr)), body * .85); l = max(l, max(ink((rr - .85) * w * .05, px * .8), ink((rr - .47) * w * .05, px * .7))); l = max(l, body * .5 * step(.8, fract(atan(q.y, q.x) * 3.6))); } l = max(l, ink((q.y + .05 + .07 * sin(q.x * 9.)) * .05, px * .7) * step(abs(q.x), .98) * .8); }
  { vec2 q = S + vec2(1.55, 0.); float bx = -.30 * sin(q.y * 1.25), nk = abs(q.x - bx) - (.24 - .05 * q.y); if (q.y > 0. && q.y < 1.9) { c = mix(c, vec3(.12, .27, .24), .85 * smoothstep(.02, -.02, nk)); l = max(l, ink(nk * .05, px * .8)); } vec2 hq = q - vec2(-.42, 1.98); float hd = min(length((hq - vec2(.10, .02)) * vec2(.85, 1.)) - .30, max(length((hq - vec2(-.30, -.10)) * vec2(.62, 1.5)) - .26, -max(abs(hq.y + .13) - .035 - .10 * max(0., -hq.x - .35), hq.x + .22))); c = mix(c, vec3(.13, .29, .25), .9 * smoothstep(.02, -.02, hd)); l = max(l, max(ink(hd * .05, px * .8), smoothstep(.09, .05, length(hq - vec2(-.10, .08))))); }
  // the graduated border
  float bw = smoothstep(.0, .0015, d - .026) * smoothstep(.0, .0015, .040 - d); bool up = min(g.x, uA - g.x) < min(g.y, m.y - g.y); l = max(l * frame, max(max(ink(d - .026, px * .7), ink(d - .040, px * .7)), ink(d - .049, px * .9))); l = max(l, bw * step(.5, fract((up ? g.y : g.x) * 9.)));
  c = mix(c, vec3(.075, .034, .016), clamp(l, 0., 1.) * (.74 + .26 * vnoise(g * 130.))); c *= 1. - .55 * smoothstep(.022, .0, d + .010 * vnoise(g * 40.)); return vec4(lit(c, n, p, .0), 1.);
}
#elif uWorld == 24
// copper under black lacquer: buses that jog at forty-five degrees, each ending in a ring; two layers, the lower one dimmer
float jog(float x, float k){ float f = 0.; for (int i = 0; i < 4; i++) { float c = (hash11(k * 7. + float(i) * 3.1) * 1.2 - .1) * uA, w = (hash11(k + float(i) * 5.7) - .5) * .26; f += sign(w) * clamp(x - c, 0., abs(w)); } return f; }
vec3 bus(vec2 q, float L, float seed){
  float best = 0., ring = 0., id = 0.; for (int b = 0; b < 5; b++) { float k = seed + float(b) * 3.; float y = q.y - (float(b) + .5 + .3 * (hash11(k + 1.) - .5)) / 5. * L - jog(q.x, k) + .05, w = .0155, n = 3. + floor(hash11(k + 2.) * 4.), i = floor(y / w); if (i < 0. || i >= n) continue;
    float a = (hash11(k + i * 1.7) - .25) * uA * .5, z = a + (.45 + .6 * hash11(k + i * 2.9 + 4.)) * uA, f = (fract(y / w) - .5) * w; float in_ = step(a, q.x) * step(q.x, z), t = smoothstep(.0030, .0021, abs(f)) * in_, e = min(length(vec2(q.x - a, f)), length(vec2(q.x - z, f))), r = smoothstep(.0068, .0060, e); ring = max(ring, r * smoothstep(.0022, .0030, e)); t = max(t, r); if (t > best) { best = t; id = k + i * .37; } }
  return vec3(best, ring, id); }
vec4 craft(vec3 p, vec3 a, vec3 b, vec3 s){
  vec2 g = p.xy, m = vec2(uA, 1. / uCt); float d = inset(g), H = m.y; vec3 u = bus(g, H, 3.), l = bus(vec2(g.y, g.x), uA, 40.); vec2 c0 = abs(g - m * .5) - vec2(uA > 1.6 ? .30 : .22, .20); float cpu = max(c0.x, c0.y);
  float t = u.x * step(.012, cpu), lo = l.x * (1. - t) * step(.012, cpu); float weave = .5 + .5 * sin(g.x * 620.) * sin(g.y * 620.); vec3 alb = mix(a, b, .25 + .35 * weave * .4 + .5 * fbm3(g * 5.)); alb = mix(alb, b * 2.4, lo * .8); alb = mix(alb, b * 3.6, t);
  float e = .0016; vec3 n = vec3(0., 0., 1.); n.xy -= vec2(bus(g + vec2(e, 0.), H, 3.).x - u.x, bus(g + vec2(0., e), H, 3.).x - u.x) * .55; n = normalize(n + vec3(vnoise(g * 260.) - .5, vnoise(g * 260. + 5.) - .5, 0.) * .03);
  if (cpu < 0.) { alb = mix(vec3(.012, .013, .017), vec3(.020, .021, .027), vnoise(vec2(g.x * 6., g.y * 700.))); }
  float rim = smoothstep(.0045, .0015, abs(cpu)), pads = step(.002, cpu) * step(cpu, .011) * step(.45, fract((c0.x > c0.y ? g.y : g.x) * 46.)); alb = mix(alb, vec3(.62, .40, .14), pads);
  vec3 k1 = vec3(.05, .85, 1.), k2 = vec3(1., .08, .55); float hue = hash11(floor(u.z) + .5), hueL = hash11(floor(l.z) + 8.5); vec3 cu = hue > .5 ? k1 : k2, cl = hueL > .5 ? k2 : k1; float live = step(.42, hash11(u.z * 5.3)), liveL = step(.6, hash11(l.z * 4.1));
  vec3 c = lit(alb, n, p, .3) + coat(n, p, .16, sunlit(p), skylit(p)) * .30; c = mix(c, polish(vec3(.85, .55, .22), n, p, .3, sunlit(p), skylit(p)), max(u.y * step(.012, cpu), pads) * .8);
  float lum = t * live * (1. - u.y); c += cu * lum * 1.05 + cl * lo * liveL * .22 + mix(k1, k2, smoothstep(-.1, .1, (g.x - m.x * .5) + (g.y - H * .5))) * rim * 1.3;
  c += k2 * .16 * exp(-pow((d - .075) / .045, 2.)) * smoothstep(uA * .55, uA * .35, g.x) + k1 * .13 * exp(-pow((d - .075) / .045, 2.)) * smoothstep(uA * .45, uA * .65, g.x);   // what the tubes throw on the board
  return vec4(c, 1. - clamp(lum + .35 * lo * liveL + rim * .8, 0., 1.));
}
#elif uWorld == 25
#define PITCH .30
#define ROAD .046
vec4 craft(vec3 p, vec3 a, vec3 b, vec3 s){
  vec2 g = p.xy, m = vec2(uA, 1. / uCt), q = (g - m * .5) / PITCH + .5, f = (fract(q) - .5) * PITCH, id = floor(q); vec2 e = PITCH * .5 - abs(f); float r = min(e.x, e.y); bool wide = uA > 1.6; bool plaza = abs(id.x) <= (wide ? 1. : .5) && abs(id.y) < .5;
  if (wide ? abs(g.x - m.x * .5) < PITCH * 1.5 - ROAD && abs(g.y - m.y * .5) < PITCH * .5 - ROAD * .5 : false) r = min(PITCH * 1.5 - abs(g.x - m.x * .5), e.y);
  float road = smoothstep(ROAD * .5 + .002, ROAD * .5 - .002, r), kerb = smoothstep(.004, .001, abs(r - ROAD * .5 - .002)), wet = smoothstep(.40, .62, fbm3(g * 7.)); vec3 k1 = vec3(.06, .70, 1.), k2 = vec3(1., .07, .52), k3 = vec3(1., .46, .12);
  vec3 alb = mix(b * (.75 + .35 * vnoise(g * 150.)), a * .7 * (.8 + .4 * vnoise(g * 380.)), road); bool alongX = e.y < e.x; float along_ = alongX ? g.x : g.y, cross_ = alongX ? e.y : e.x, gate = step(ROAD * .75, max(e.x, e.y));
  float dash = road * smoothstep(.0022, .0012, cross_) * step(.45, fract(along_ * 34.)) * gate, zebra = road * step(max(e.x, e.y), ROAD * .98) * step(ROAD * .60, max(e.x, e.y)) * step(.5, fract((alongX ? g.y : g.x) * 95.)); alb = mix(alb, vec3(.42, .42, .40), max(dash * .8, zebra * .55) * (.6 + .4 * vnoise(g * 90.))); alb = mix(alb, b * 1.9, kerb);
  vec3 n = normalize(vec3((vnoise(g * 200.) - .5) * .12, (vnoise(g * 200. + 5.) - .5) * .12, 1.)), c, neon = vec3(0.); float mask = 0.;
  if (plaza) { vec2 t = (g - m * .5) * 27.; vec2 j = abs(fract(t) - .5); alb = b * (.95 + .5 * hash22(floor(t)).x) * mix(.45, 1., smoothstep(.49, .455, max(j.x, j.y))); vec2 o_ = (g - m * .5); float R = length(o_ * vec2(wide ? .70 : 1., 1.)); float ringA = smoothstep(.0035, .0015, abs(R - .098)), ringB = smoothstep(.0022, .0010, abs(R - .086)); mask = max(ringA, ringB * .6) * (1. - road); neon = mix(k1, k2, smoothstep(-.1, .1, o_.x / (wide ? 3. : 1.) + o_.y)) * (mask * 1.1 + .10 * exp(-abs(R - .092) * 38.)); wet = .55; }
  c = lit(alb, n, p, .2) + coat(n, p, .12, 1., skylit(p)) * mix(.25, 1.1, max(road, .4) * wet) * .22;
  // colour the signs spill over the wet streets, streaked toward the eye
  float s1 = smoothstep(.52, .78, fbm3(vec2(g.x * 5.2, g.y * 2.1) + 3.)), s2 = smoothstep(.52, .78, fbm3(vec2(g.x * 5.2, g.y * 2.1) + 17.)), s3 = smoothstep(.56, .80, fbm3(vec2(g.x * 6., g.y * 2.4) + 31.)); c += (k1 * s1 + k2 * s2 + k3 * s3 * .8) * mix(.030, .20 * (.45 + .55 * wet), road) * (.7 + .6 * vnoise(vec2(g.x * 190., g.y * 26.))) * mix(.4, 1., skylit(p));
  float hd = smoothstep(.0050, .0016, abs(cross_ - ROAD * .24)); return vec4(c + neon, 1. - clamp(max(mask, road * gate * hd * .5), 0., 1.));
}
#elif uWorld == 26
#define TILE .052
// what stands on a tile: 0 water, 1 sand, 2 grass, 3 high grass, 4 path
float kind(vec2 id){ vec2 c = (id + .5) * TILE, v = vec2(c.x / uA, c.y * uCt); float river = v.x - (uA > 1.6 ? .25 : .20) - .10 * sin(v.y * 5. + .6), w = (uA > 1.6 ? .050 : .085); if (abs(river) < w) return 0.; if (abs(river) < w + (uA > 1.6 ? .024 : .055)) return 1.; float py = v.y - .47 - .13 * sin(v.x * 6.); if (abs(py) < .055) return 4.; return fbm3(id * .16 + 5.) + .28 * length(v - .5) > .70 ? 3. : 2.; }
float rise(float k){ return k == 0. ? 0. : k == 1. ? .010 : k == 3. ? .036 : k == 4. ? .014 : .018; }
vec4 craft(vec3 p, vec3 a, vec3 b, vec3 s){
  vec2 g = p.xy / TILE, id = floor(g), f = fract(g), sub = floor(g * 8.); float k = kind(id), h = rise(k), r = hash22(id).x, r2 = hash22(sub).x; vec3 alb, n = vec3(0., 0., 1.); float ao = 1., lum = 0.;
  if (k == 0.) { vec2 w = floor(g * 8.) / 8.; float wv = vnoise(vec2(w.x * 1.1, w.y * 3.) + 3.); alb = mix(vec3(.030, .060, .19), vec3(.090, .16, .34), step(.5, wv)); float glint = step(.80, vnoise(vec2(w.x * 1.3 + 9., w.y * 5.))); alb = mix(alb, vec3(1., .42, .38), glint); lum = glint; }
  else if (k == 1.) alb = mix(vec3(.50, .33, .22), vec3(.58, .40, .27), step(.5, r2)); else if (k == 4.) alb = mix(vec3(.36, .21, .17), vec3(.44, .27, .20), step(.62, r2)) * (mod(id.x + id.y, 2.) < 1. ? 1. : .92);
  else { float big = fbm3(id * .23 + 2.); alb = mix(a, b, .35 + .22 * step(.46, big) + .22 * step(.60, big)); vec2 tf = hash22(id + 11.); if (tf.x > .52) { vec2 o_ = floor(f * 8.) - floor(1. + tf.y * 4.); bool bl = (o_.x == 0. || o_.x == 2.) && o_.y >= 1. && o_.y <= 2. || o_.x == 1. && o_.y >= 0. && o_.y <= 1.; if (bl) alb = b * (tf.x > .78 ? 1.38 : 1.2); if (o_.y == -1. && o_.x >= 0. && o_.x <= 2.) alb *= .74; } if (k == 3.) alb *= vec3(1.18, 1.16, .95); vec2 fl = hash22(id + 40.); if (fl.x > .90) { vec2 o_ = floor(f * 8.) - floor(2. + fl.y * 3.); vec3 pet = fl.y > .5 ? vec3(.95, .26, .42) : vec3(1., .72, .24); if ((abs(o_.x) + abs(o_.y)) == 1.) alb = pet; if (o_ == vec2(0.)) alb = vec3(1., .92, .7); } }
  // neighbours: a step down shows a bright lip, a step up throws its shade
  for (int i = 0; i < 4; i++) { vec2 o_ = i == 0 ? vec2(1., 0.) : i == 1 ? vec2(-1., 0.) : i == 2 ? vec2(0., 1.) : vec2(0., -1.); float hn = rise(kind(id + o_)), e = i == 0 ? 1. - f.x : i == 1 ? f.x : i == 2 ? 1. - f.y : f.y; if (hn < h - .002) { if (e < .125) alb *= i == 1 || i == 2 ? 1.35 : .62; } else if (hn > h + .002) ao *= 1. - (i == 1 || i == 2 ? .58 : .26) * smoothstep((hn - h) * 26., 0., e); }
  float seam = max(smoothstep(.030, .0, min(f.x, f.y)), smoothstep(.030, .0, 1. - max(f.x, f.y))); if (k > 0.) alb *= 1. - .16 * seam; vec3 c = lit(alb, n, p, 0.) * ao; if (lum > 0.) c += vec3(.75, .30, .28) * .5; return vec4(c, 1. - (k == 0. ? .5 + .4 * lum : 0.));
}
#elif uWorld == 27
// where the rocks stand; made.ts and this list must agree
vec3 rockAt(int i){ vec3 r = uA > 1.6 ? (i == 0 ? vec3(.105, .70, .135) : i == 1 ? vec3(.905, .26, .150) : i == 2 ? vec3(.70, .885, .075) : vec3(.30, .10, .060)) : (i == 0 ? vec3(.15, .84, .135) : i == 1 ? vec3(.86, .13, .140) : i == 2 ? vec3(.86, .82, .070) : vec3(.12, .14, .055)); return vec3(r.x * uA, r.y / uCt, r.z); }
float isle(vec2 p){ float d = 9.; for (int i = 0; i < 4; i++) { vec3 r = rockAt(i); vec2 q = p - r.xy; d = min(d, length(q * vec2(.86, 1.12)) - r.z * (1. + .16 * sin(atan(q.y, q.x) * 3. + float(i) * 2.))); } return d; }
#define RAKE .0285
float raked(vec2 p){ float d = isle(p), near = 1. - smoothstep(RAKE * 4.4, RAKE * 5.2, d), w1 = d / RAKE, w2 = (p.y + .010 * sin(p.x * 3.) + .006 * vnoise(p * 3.)) / RAKE, w = mix(w2, w1, step(.5, near)); float f = abs(fract(w) - .5) * 2.; float ridge = smoothstep(0., 1., f) * (.86 + .28 * vnoise(p * 22.)); float edge = 1. - exp(-pow((d - RAKE * 4.8) / (RAKE * .30), 2.)); return .0066 * mix(.55, ridge, edge) + .0016 * vnoise(p * 210.) + .0010 * vnoise(p * 420.); }
vec4 craft(vec3 p, vec3 a, vec3 b, vec3 s){
  vec2 g = p.xy; float d = isle(g) + .018 * (fbm3(g * 24.) - .5); float e = .0013, h = raked(g); vec3 n = slope(h, raked(g + vec2(e, 0.)), raked(g + vec2(0., e)), e, .95), alb = mix(a, b, clamp(h / .0095, 0., 1.)); float gr = hash22(floor(g * 520.)).x; alb *= .86 + .26 * gr; if (gr > .985) alb *= 1.5; if (gr < .03) alb *= .45;
  if (d < 0.) { float q = fbm3(g * 62.), t = fbm3(g * 12.); alb = mix(s * .35, s * 1.5, clamp(q * 1.3 - .15 + .5 * (t - .5), 0., 1.)); alb = mix(alb, vec3(.16, .15, .035), smoothstep(.60, .78, t) * .6); n = normalize(vec3(fbm3(g * 62. + vec2(.12, 0.)) - q, fbm3(g * 62. + vec2(0., .12)) - q, .13)); }
  float lip = smoothstep(.014, .0, abs(d)); vec3 c = lit(alb * (1. - .45 * lip), n, p, 0.); return vec4(c, 1.);
}
#endif
`;
