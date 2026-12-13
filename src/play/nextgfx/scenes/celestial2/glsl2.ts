/**
 * CELESTIAL-INFERNAL-2: the shared GLSL kit of the second-pass heaven and hell boards.
 *
 * The first pass drew its worlds from smooth gradients and bare primitives; this pass paints in one illustrated style so the world reads as one picture:
 * every solid is lit from ONE light direction in a few tone bands (a ramp of shadow / mid / light / glint per material), has a thin dark outline,
 * and carries its own detail (strata, flutes, reliefs, mortar, scales) instead of a flat fill. Prepended after DRAW_HEAD.
 */
export const KIT2 = `
const float PI = 3.14159265;
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, vec2(0.))) + min(max(d.x, d.y), 0.); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h); }
float sdEll(vec2 p, vec2 r){ float k = length(p / r); return (k - 1.) * min(r.x, r.y); }
float sdTri(vec2 p, float w, float h){ return max(abs(p.x) * h + p.y * w - w * h, -p.y); }       // a triangle with a base on y=0, half width w, apex at h
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float px;                                                          // one pixel in uv.y units
float cov(float d){ return smoothstep(px, -px, d); }
float cov2(float d, float w){ return smoothstep(w + px, w - px, d); }
// a tone ramp of four steps: t in 0..1 picks shadow, mid, light, glint with soft steps one pixel wide (cel shading, not a gradient)
vec3 ramp4(float t, vec3 a, vec3 b, vec3 c, vec3 d){
  float w = .06;
  vec3 r = mix(a, b, smoothstep(.3 - w, .3 + w, t));
  r = mix(r, c, smoothstep(.62 - w, .62 + w, t));
  return mix(r, d, smoothstep(.9 - w, .9 + w, t));
}
vec3 ramp3(float t, vec3 a, vec3 b, vec3 c){
  float w = .07;
  return mix(mix(a, b, smoothstep(.36 - w, .36 + w, t)), c, smoothstep(.7 - w, .7 + w, t));
}
// a solid: ink outline of width w around the fill; d = signed distance in uv.y units
vec3 solid(vec3 col, float d, vec3 fill, vec3 ink, float w){
  col = mix(col, ink, cov(d));
  return mix(col, fill, cov(d + w));
}
// lambert of a cylinder seen from the front lit by a light with x-component lx (-1..1): u is -1..1 across the cylinder
float cyl(float u, float lx){ float z = sqrt(max(1. - u * u, 0.)); return clamp(.55 + .5 * (u * lx + z * .55) , 0., 1.); }

// the distance to the nearest edge of a jittered cell pattern (cracks, veins), p in cell units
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

// distance gap to the second-nearest site (cell edges): 0 on an edge; .y is the cell's own random number
vec2 vcell(vec2 p, float jit){
  vec2 n = floor(p), f = fract(p);
  float d1 = 8., d2 = 8.; vec2 id = vec2(0.);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + .5 + (hash22(n + g) - .5) * jit - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = n + g; } else if (d < d2) d2 = d;
  }
  return vec2(sqrt(d2) - sqrt(d1), hash21(id));
}
`;
