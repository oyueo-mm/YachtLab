// Node CPU benchmark: particle integration kernel, JS (SoA, AoS) vs WASM scalar vs WASM SIMD, with and without JS<->WASM copies.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import { JsParticles, JsParticlesAoS, loadWasm } from "./particles-js.mjs";
import { stats, mulberry } from "../physics/scenario.mjs";

const W = 390, H = 300, DT = 1 / 60;
const counts = [100, 500, 1000, 5000, 10000, 100000];
const obst = [[100, 150, 40, 30], [190, 120, 40, 30], [280, 170, 40, 30], [150, 220, 40, 30], [240, 90, 40, 30]];
const out = { node: process.version, cpu: os.cpus()[0].model, cores: os.cpus().length, W, H, kernels: {} };

function fill(arrs, n, seed) { const r = mulberry(seed); for (let i = 0; i < n; i++) { arrs.x[i] = r() * W; arrs.y[i] = r() * H; arrs.z[i] = r() * 10; arrs.vx[i] = 0; arrs.vy[i] = 0; arrs.vz[i] = (r() - 0.5) * 0.2; arrs.rot[i] = r() * 6.28; arrs.spin[i] = (r() - 0.5) * 6; } }
function setObst(o) { obst.forEach((v, k) => o.set(v, k * 4)); }
const wasmS = await loadWasm(readFileSync(new URL("../wasm/out/particles-scalar.wasm", import.meta.url)));
const wasmV = await loadWasm(readFileSync(new URL("../wasm/out/particles-simd.wasm", import.meta.url)));
const names = ["x", "y", "z", "vx", "vy", "vz", "rot", "spin"];
const wasmArrs = (w, n) => Object.fromEntries(names.map((k) => [k, w.view(k, n)]));

// correctness: after 120 steps the three implementations must agree
{
  const n = 1000, js = new JsParticles(n), ws = wasmArrs(wasmS, n), wv = wasmArrs(wasmV, n);
  fill(js, n, 5); fill(ws, n, 5); fill(wv, n, 5); setObst(js.obst); setObst(new Float32Array(wasmS.mem(), wasmS.e.obst_ptr(), 32)); setObst(new Float32Array(wasmV.mem(), wasmV.e.obst_ptr(), 32));
  for (let s = 0; s < 120; s++) { js.step(n, DT, s * DT, W, H, 5); wasmS.e.step(n, DT, s * DT, W, H, 5); wasmV.e.step(n, DT, s * DT, W, H, 5); }
  const diff = (a, b) => { let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(a.x[i] - b.x[i]), Math.abs(a.y[i] - b.y[i])); return m; };
  out.agreement = { jsVsScalarMaxAbsPx: diff(js, ws), jsVsSimdMaxAbsPx: diff(js, wv) };
  console.log("agreement (max |Δ| px after 120 steps):", out.agreement);
}

function time(fn, frames, warm = 20) { for (let i = 0; i < warm; i++) fn(i); const ms = []; for (let i = 0; i < frames; i++) { const t = performance.now(); fn(i + warm); ms.push(performance.now() - t); } return stats(ms); }
for (const n of counts) {
  const frames = n >= 100000 ? 60 : 300;
  const row = {};
  const js = new JsParticles(n); fill(js, n, 1); setObst(js.obst);
  row["js-soa"] = time((i) => js.step(n, DT, i * DT, W, H, 5), frames);
  const jsa = new JsParticlesAoS(n); { const r = mulberry(1); for (let i = 0; i < n; i++) { jsa.d[i * 8] = r() * W; jsa.d[i * 8 + 1] = r() * H; jsa.d[i * 8 + 2] = r() * 10; jsa.d[i * 8 + 7] = (r() - 0.5) * 6; } } setObst(jsa.obst);
  row["js-aos"] = time((i) => jsa.step(n, DT, i * DT, W, H, 5), frames);
  for (const [label, w] of [["wasm-scalar", wasmS], ["wasm-simd128", wasmV]]) {
    const arrs = wasmArrs(w, n); fill(arrs, n, 1); setObst(new Float32Array(w.mem(), w.e.obst_ptr(), 32));
    row[label] = time((i) => w.e.step(n, DT, i * DT, W, H, 5), frames);
    // copy-in/copy-out: JS owns the data, copies positions to wasm each frame and reads the result back (worst case for transfer cost)
    const src = new JsParticles(n); fill(src, n, 1);
    row[label + "+copy"] = time((i) => { for (const k of names) arrs[k].set(src[k].subarray(0, n)); w.e.step(n, DT, i * DT, W, H, 5); for (const k of ["x", "y", "rot"]) src[k].set(arrs[k]); }, frames);
    // only the transfer (no kernel)
    row[label + " transfer-only"] = time(() => { for (const k of names) arrs[k].set(src[k].subarray(0, n)); for (const k of ["x", "y", "rot"]) src[k].set(arrs[k]); }, frames);
  }
  out.kernels[n] = row;
  const f = (s) => `${s.p50.toFixed(3)}/${s.p95.toFixed(3)}/${s.p99.toFixed(3)}`;
  console.log(String(n).padStart(6), Object.entries(row).map(([k, s]) => `${k} ${f(s)}`).join(" | "));
}
mkdirSync("bench/results", { recursive: true });
writeFileSync("bench/results/particles-node.json", JSON.stringify(out, null, 1));
