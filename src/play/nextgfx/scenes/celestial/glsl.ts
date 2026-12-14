/** GLSL helpers shared by the heaven and hell scenes (CELESTIAL-INFERNAL-1). Prepended after DRAW_HEAD / UPDATE_HEAD. */
export const CEL_GLSL = `
const float PI = 3.14159265;
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, vec2(0.))) + min(max(d.x, d.y), 0.); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h); }
float sdEll(vec2 p, vec2 r){ float k = length(p / r); return (k - 1.) * min(r.x, r.y); }
// distance to the nearest cell edge of a jittered cell pattern (the cracks of the hell floor, the veins of the marble), p in cell units
vec2 vcell(vec2 p, float jit){
  vec2 n = floor(p), f = fract(p);
  float d1 = 8., d2 = 8.; vec2 id = vec2(0.);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o2 = hash22(n + g);
    vec2 r = g + .5 + (o2 - .5) * jit - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = n + g; } else if (d < d2) d2 = d;
  }
  return vec2(sqrt(d2) - sqrt(d1), hash21(id));
}
// the distance to the nearest edge (not just the gap of the two nearest sites): the exact way, for thin lines
float vedge(vec2 p, float jit){
  vec2 n = floor(p), f = fract(p);
  vec2 mg = vec2(0.), mr = vec2(0.); float md = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + .5 + (hash22(n + g) - .5) * jit - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j));
    vec2 r = g + .5 + (hash22(n + g) - .5) * jit - f;
    if (dot(mr - r, mr - r) > .00001) md = min(md, dot(.5 * (mr + r), normalize(r - mr)));
  }
  return md;
}
`;

/** Cloud clusters (draw shaders only: reads the field's burst channel `a` to part the clouds, and the clock). */
export const CEL_PUFF = `
// ── clouds drawn as clusters of round puffs (a metaball field): flat bases, towers lit from the sun side, a thin golden rim, hazier the farther the row ──
vec3 puffRowC(vec3 col, vec2 q, float yr, float sr, float seed, float haze, float drift, float lift, vec2 sunP, vec3 cLit, vec3 cShade, vec3 cGold, vec3 hazeCol){
  float w = sr * 2.1;
  float x = q.x + drift * uT + seed * 10.;
  float cj = floor(x / w);
  float f = 0.; vec2 g = vec2(0.);
  for (int j = -1; j <= 1; j++) {
    float id = cj + float(j);
    float h = hash11(id * 1.7 + seed);
    if (h < .12) continue;
    float cx = (id + .15 + .7 * hash11(id * 5.1 + seed)) * w - drift * uT - seed * 10.;
    float sc = sr * (.65 + .75 * hash11(id * 3.3 + seed));
    for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float hk = hash11(id * 9. + fk * 3.7 + seed);
      vec2 off = vec2((fk - 1.5) * .5 + (hk - .5) * .25, k == 1 || k == 2 ? .34 + .2 * hk : .02 + .08 * hk) * sc;
      float rr = sc * ((k == 1 || k == 2) ? .62 + .2 * hk : .46 + .14 * hk);
      vec2 d = q - vec2(cx, yr) - off;
      float r2 = dot(d, d) + 1e-7;
      f += rr * rr / r2;
      g += -2. * rr * rr * d / (r2 * r2);
    }
  }
  float la = texture(uS, vec2((q.x + uA * .5) / uA, q.y)).a;
  f *= 1. - clamp(la * 1.2 * lift, 0., .7);
  f *= smoothstep(yr - sr * .34, yr - sr * .22, q.y);                     // flat bases
  float inside = smoothstep(.92, 1.06, f);
  if (inside < .003) return col;
  vec2 n = normalize(-g + vec2(0., .0001));
  vec2 L = normalize(sunP - q);
  float lit = clamp(.5 + .5 * dot(n, L) + .12 * n.y, 0., 1.);
  lit *= smoothstep(yr - sr * .3, yr + sr * .55, q.y) * .5 + .5;
  vec3 cc = mix(cShade, cLit, lit);
  cc += cGold * smoothstep(1.7, 1.08, f) * max(0., dot(n, L)) * .35;      // a gold rim on the sun side
  cc = mix(cc, hazeCol, haze);
  return mix(col, cc, inside * (1. - haze * .35));
}

`;
