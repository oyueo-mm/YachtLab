import { readFileSync } from "node:fs";
const d = JSON.parse(readFileSync("bench/results/browser-env.json"));
const g = new Map();
for (const r of d.results) { if (r.error) { console.log("ERR", JSON.stringify(r.cfg), r.error); continue; } const k = JSON.stringify({ ...r.cfg, rep: undefined, ms: undefined, warmMs: undefined }); (g.get(k) ?? g.set(k, []).get(k)).push(r); }
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const rows = [];
for (const [k, rs] of g) { const c = JSON.parse(k); rows.push({ ...c, runs: rs.length, jsP50: med(rs.map((r) => r.stats.jsMs.p50)), jsP95: med(rs.map((r) => r.stats.jsMs.p95)), workP50: med(rs.map((r) => r.stats.workMs.p50)), workP95: med(rs.map((r) => r.stats.workMs.p95)), workP99: med(rs.map((r) => r.stats.workMs.p99)), fps: med(rs.map((r) => r.stats.fpsAvg)), low1: med(rs.map((r) => r.stats.fps1Low)), heapDelta: med(rs.map((r) => r.heap.delta)), init: med(rs.map((r) => r.initMs)) }); }
for (const th of [1, 4]) { console.log(`\n=== CPU throttle x${th} (median of 3 runs) ===`); for (const r of rows.filter((x) => x.throttle === th)) console.log([r.scene, r.board ?? "", r.tech ?? "", r.n ?? "", r.hybrid !== undefined ? "hyb=" + r.hybrid : "", r.iter ? "it" + r.iter : "", r.ratio ? "r" + r.ratio : "", r.fps30 ? "30fps" : "", r.sand !== undefined ? "sand=" + r.sand : ""].filter(Boolean).join(" ").padEnd(44), `js ${r.jsP50.toFixed(2)}/${r.jsP95.toFixed(2)}  work ${r.workP50.toFixed(1)}/${r.workP95.toFixed(1)}/${r.workP99.toFixed(1)}  fps ${r.fps.toFixed(0)} 1%low ${r.low1.toFixed(0)}`); }
