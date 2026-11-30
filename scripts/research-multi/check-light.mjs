// AI-MULTI-1: JS light policy == C gauss policy (decisions over all 252 dice x 3 decision points), and JS timing.
// usage: node scripts/research-multi/check-light.mjs <multi binary> <table.bin> <dp-var.f32> [states]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createRankLight } from "./rank-dp-light.mjs";
const kernel = JSON.parse(readFileSync("src/dp-kernel.json", "utf8"));
const manifest = JSON.parse(readFileSync("src/dp-manifest.json", "utf8"));
const [bin, table, varPath, count = "60"] = process.argv.slice(2);
const raw = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
const V = new Float64Array(raw.buffer, raw.byteOffset, raw.byteLength / 8);
const vb = readFileSync(varPath); const VAR = new Float32Array(vb.buffer, vb.byteOffset, vb.byteLength / 4);
const light = createRankLight({ kernel, V, VAR });
let s = 5701; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);
const utils = ["win", "rank", "mix"], code = { win: 0, rank: 2, mix: 3 };
function randomPlayer(round) {
  let mask = 4095, u = 0, total = 0;
  for (let r = 0; r < round; r++) {
    const open = [...Array(12).keys()].filter((c) => mask & (1 << c)), c = open[Math.floor(rnd() * open.length)];
    const p = c < 6 ? Math.floor(rnd() * 6) * (c + 1) : [0, 15, 20, 25, 28][Math.floor(rnd() * 5)];
    total += p + (c < 6 && u < 63 && u + p >= 63 ? 35 : 0); u = c < 6 ? Math.min(63, u + p) : u; mask ^= 1 << c;
  }
  return { mask, u: light.canonU(mask, u), total };
}
let compared = 0, diff = 0, maxValueDiff = 0; const times = [];
for (let t = 0; t < Number(count); t++) {
  const n = 3 + (t % 2), round = Math.floor(rnd() * 12), util = utils[t % 3];
  const players = Array.from({ length: n }, (_, i) => randomPlayer(Math.min(12, round + (i && rnd() < 0.5 ? 1 : 0))));
  if (players[0].mask === 0) continue;
  const t0 = performance.now(); const js = light.plan(players[0], players.slice(1), util); times.push(performance.now() - t0);
  const args = ["decide", table, String(code[util]), "1", ...players.flatMap((p) => [p.mask, p.u, p.total].map(String))];
  const c = JSON.parse(execFileSync(bin, args).toString());
  maxValueDiff = Math.max(maxValueDiff, Math.abs(c.value - js.value));
  for (let d = 0; d < 252; d++) for (const k of ["cat", "p1", "p2"]) { compared++; if (c[k][d] !== js[k][d]) diff++; }
}
times.sort((a, b) => a - b);
console.log(JSON.stringify({ compared, diff, maxValueDiff, planMsMedian: times[times.length >> 1], planMsP95: times[Math.floor(times.length * 0.95)], node: process.version }));
