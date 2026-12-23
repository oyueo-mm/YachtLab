/** Shared shader chunks of the real-time board spaces. Light convention of the whole game: key light from the upper left. */
export const NOISE = /* glsl */ `
float h13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm3(vec3 p){ return n3(p) * .5 + n3(p * 2.03 + 7.) * .25 + n3(p * 4.1 + 3.) * .125 + n3(p * 8.2) * .0625; }
`;

/** Filmic curve (Narkowicz ACES fit) after exposure. The board spaces work in linear HDR up to here. */
export const TONE = /* glsl */ `
vec3 tone(vec3 c){ c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
`;
