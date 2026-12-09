// JS reference of the particle kernel in wasm/src/lib.rs (identical formulas), Float32Array SoA.
const TAU = 6.2831855, INV_TAU = 0.15915494;
const fl = (v) => { const i = Math.fround(v | 0); return v < i ? i - 1 : i; };
const psin = (a) => { const w = a - fl(a * INV_TAU + 0.5) * TAU; return w * (1.2732395 - 0.4052847 * (w < 0 ? -w : w)); };
export class JsParticles {
  constructor(cap) { for (const k of ["x", "y", "z", "vx", "vy", "vz", "rot", "spin"]) this[k] = new Float32Array(cap); this.obst = new Float32Array(32); }
  step(n, dt, t, w, h, nob) {
    const { x: X, y: Y, z: Z, vx: VX, vy: VY, vz: VZ, rot: ROT, spin: SPIN, obst: O } = this;
    for (let i = 0; i < n; i++) {
      const x = X[i], y = Y[i], z = Z[i];
      const fx = 14 * psin(y * 0.021 + t * 0.7 + 1.3 * psin(x * 0.013 + z * 0.4));
      const fy = 6 + 9 * psin(x * 0.017 - t * 0.5 + 0.9 * psin(y * 0.011 + z * 0.3));
      let vx = VX[i] + (fx - VX[i]) * (1.8 * dt), vy = VY[i] + (fy - VY[i]) * (1.8 * dt);
      for (let k = 0; k < nob; k++) {
        const dx = x - O[k * 4], dy = y - O[k * 4 + 1], r = O[k * 4 + 2], s = O[k * 4 + 3];
        const d2 = dx * dx + dy * dy + 1, r24 = r * r * 4;
        const m = d2 < r24 ? (r24 - d2) / r24 : 0, inv = (m * s) / d2;
        vx += dx * inv * dt * 60; vy += dy * inv * dt * 60;
      }
      let nx = x + vx * dt, ny = y + vy * dt;
      if (nx > w) nx -= w; if (nx < 0) nx += w; if (ny > h) ny -= h; if (ny < 0) ny += h;
      X[i] = nx; Y[i] = ny; Z[i] = Z[i] + VZ[i] * dt; VX[i] = vx; VY[i] = vy; ROT[i] += SPIN[i] * dt;
    }
  }
}
// Same, but array-of-structs in one Float32Array (stride 8) to show the layout effect.
export class JsParticlesAoS {
  constructor(cap) { this.d = new Float32Array(cap * 8); this.obst = new Float32Array(32); }
  step(n, dt, t, w, h, nob) {
    const D = this.d, O = this.obst;
    for (let i = 0; i < n; i++) {
      const b = i * 8, x = D[b], y = D[b + 1], z = D[b + 2];
      const fx = 14 * psin(y * 0.021 + t * 0.7 + 1.3 * psin(x * 0.013 + z * 0.4));
      const fy = 6 + 9 * psin(x * 0.017 - t * 0.5 + 0.9 * psin(y * 0.011 + z * 0.3));
      let vx = D[b + 3] + (fx - D[b + 3]) * (1.8 * dt), vy = D[b + 4] + (fy - D[b + 4]) * (1.8 * dt);
      for (let k = 0; k < nob; k++) {
        const dx = x - O[k * 4], dy = y - O[k * 4 + 1], r = O[k * 4 + 2], s = O[k * 4 + 3];
        const d2 = dx * dx + dy * dy + 1, r24 = r * r * 4;
        const m = d2 < r24 ? (r24 - d2) / r24 : 0, inv = (m * s) / d2;
        vx += dx * inv * dt * 60; vy += dy * inv * dt * 60;
      }
      let nx = x + vx * dt, ny = y + vy * dt;
      if (nx > w) nx -= w; if (nx < 0) nx += w; if (ny > h) ny -= h; if (ny < 0) ny += h;
      D[b] = nx; D[b + 1] = ny; D[b + 2] = z + D[b + 5] * dt; D[b + 3] = vx; D[b + 4] = vy; D[b + 6] += D[b + 7] * dt;
    }
  }
}
export async function loadWasm(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports;
  const mem = () => e.memory.buffer;
  const view = (name, n) => new Float32Array(mem(), e[name + "_ptr"](), n);
  return { e, view, mem };
}
