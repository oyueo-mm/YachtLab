// Bundled into headless Chromium by browser-review-bench.mjs: builds the product's PMF bank (WASM), then reviews 3/4-seat games.
import { setDPTable } from "../../src/dp";
import { bankFromWasm, buildBankWasm } from "../../src/research-v6/wasm-pmf";
import { playGame } from "../../src/research-multi/sim";
import { TurnCache, evaluateStep, type PmfSource } from "../../src/research-multi/review";

type Bench = { buildMs: number; heapMB: number | null; runs: Record<string, { median: number; p95: number; max: number; games: number }> };
(window as unknown as { bench: (games: number) => Promise<Bench> }).bench = async (games) => {
  const [table, wasm] = await Promise.all(["/table.f64", "/pmf.wasm"].map((u) => fetch(u).then((r) => r.arrayBuffer())));
  setDPTable(table);
  const t0 = performance.now();
  const bank = bankFromWasm(await buildBankWasm(wasm, new Float64Array(table), { f32: true }));
  const buildMs = performance.now() - t0;
  const source: PmfSource = { get: (m, u) => bank.get(m, u) };
  const runs: Bench["runs"] = {};
  for (const n of [3, 4]) {
    const set = Array.from({ length: games }, (_, g) => playGame({ players: n, seed: 500 + g, eps: Array(n).fill(0.1) }));
    for (const g of set.slice(0, 5)) { const c = new TurnCache(); g.steps.forEach((s) => evaluateStep(s, { metric: "share", bank: source }, c)); }
    const times = set.map((g) => { const c = new TurnCache(); const a = performance.now(); g.steps.forEach((s) => evaluateStep(s, { metric: "share", bank: source }, c)); return performance.now() - a; }).sort((a, b) => a - b);
    runs[`${n}p`] = { median: times[Math.floor(times.length / 2)], p95: times[Math.floor(times.length * 0.95)], max: times.at(-1)!, games };
  }
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return { buildMs, heapMB: mem ? mem.usedJSHeapSize / 1e6 : null, runs };
};
