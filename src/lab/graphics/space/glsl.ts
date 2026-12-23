import * as THREE from "three";

/**
 * Shared shader chunks of the real-time board spaces. Light convention of the whole game: key light from the upper left.
 *
 * Surface detail (marble veins, rock, haze) reads one small tiling 3D noise texture: value in R, its gradient in GBA. One fetch replaces the ~64 hashes a
 * procedural fbm with a bump normal needs, which was the largest cost of the models.
 */
export const NOISE = /* glsl */ `
uniform highp sampler3D uNoise;
vec4 nz(vec3 p){ vec4 t = texture(uNoise, p / 6.); return vec4(t.x, (t.yzw - .5) * 4.); }
float fbm3(vec3 p){ return texture(uNoise, p / 6.).x; }
float n3(vec3 p){ return clamp((texture(uNoise, p / 6.).x - .47) * 1.35 + .5, 0., 1.); }
float h13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
`;

const N = 48, CELLS = 6;
let shared: { tex: THREE.Data3DTexture; users: number } | null = null;
/** The noise texture, built once and shared by every material of the mounted space. Call the returned `drop` when done. */
export function noiseTexture(): { tex: THREE.Data3DTexture; drop: () => void } {
  if (!shared) {
    const f = new Float32Array(N * N * N);
    let seed = 1;
    for (const [oct, amp] of [[1, 0.53], [2, 0.29], [4, 0.18]]) {
      const c = CELLS * oct, step = N / c, lat = new Float32Array(c * c * c), w = new Float32Array(step);
      for (let i = 0; i < lat.length; i++) { seed = (seed * 48271) % 2147483647; lat[i] = seed / 2147483647; }
      for (let i = 0; i < step; i++) { const x = i / step; w[i] = x * x * (3 - 2 * x); }
      for (let z = 0, o = 0; z < N; z++) {
        const zi = Math.floor(z / step), wz = w[z % step], z0 = zi * c * c, z1 = ((zi + 1) % c) * c * c;
        for (let y = 0; y < N; y++) {
          const yi = Math.floor(y / step), wy = w[y % step], y0 = yi * c, y1 = ((yi + 1) % c) * c;
          for (let xi = 0; xi < c; xi++) {
            const x1 = (xi + 1) % c, m = (x: number) => (lat[z0 + y0 + x] * (1 - wy) + lat[z0 + y1 + x] * wy) * (1 - wz) + (lat[z1 + y0 + x] * (1 - wy) + lat[z1 + y1 + x] * wy) * wz;
            const a = m(xi), b = m(x1);
            for (let i = 0; i < step; i++) f[o++] += amp * (a + (b - a) * w[i]);
          }
        }
      }
    }
    const d = new Uint8Array(N * N * N * 4), k = (N / CELLS / 2) * (255 / 4), at = (x: number, y: number, z: number) => f[((z + N) % N) * N * N + ((y + N) % N) * N + ((x + N) % N)];
    for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
      d[o] = f[o >> 2] * 255;
      d[o + 1] = 127.5 + (at(x + 1, y, z) - at(x - 1, y, z)) * k;
      d[o + 2] = 127.5 + (at(x, y + 1, z) - at(x, y - 1, z)) * k;
      d[o + 3] = 127.5 + (at(x, y, z + 1) - at(x, y, z - 1)) * k;
    }
    const tex = new THREE.Data3DTexture(d, N, N, N);
    tex.format = THREE.RGBAFormat;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
    tex.unpackAlignment = 4;
    tex.needsUpdate = true;
    shared = { tex, users: 0 };
  }
  const s = shared;
  s.users++;
  return { tex: s.tex, drop: () => { if (--s.users === 0) { s.tex.dispose(); if (shared === s) shared = null; } } };
}

/** Filmic curve (Narkowicz ACES fit) after exposure. The board spaces work in linear HDR up to here. */
export const TONE = /* glsl */ `
vec3 tone(vec3 c){ c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
`;
