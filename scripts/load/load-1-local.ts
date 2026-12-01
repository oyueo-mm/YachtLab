/**
 * LOAD-1: local-only room load harness (wrangler dev --local / workerd). Never run against production.
 * Usage: npx tsx scripts/load/load-1-local.ts 10 50 100
 * Each step plays N concurrent two-player rooms to the end (24 turns) and reports ack latency,
 * wall time, Worker-process CPU seconds and SQLite file growth. Local numbers are relative, not Cloudflare's.
 */
import { execSync } from "node:child_process";
import { Client, api, closeAllClients } from "../../tests/helpers/online-client";
import { startLocalWorker } from "../../tests/helpers/wrangler";

const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0;
const cpuSec = () => {
  const out = execSync("ps -eo comm,cputimes | grep -E 'workerd|node' || true").toString();
  return out.split("\n").reduce((s, l) => s + (Number(l.trim().split(/\s+/)[1]) || 0), 0);
};
const dirBytes = (d: string) => Number(execSync(`du -sb ${d} | cut -f1`).toString().split("\t")[0]);

async function room(w: { url: string }, lat: number[]) {
  const c = await api(w.url, "/api/rooms", { name: "A" });
  const j = await api(w.url, `/api/rooms/${c.body.code}/join`, { name: "B" });
  if (c.status !== 201 || j.status !== 201) throw new Error(`create/join ${c.status}/${j.status}`);
  const a = new Client(w.url, c.body.code), b = new Client(w.url, c.body.code);
  await a.hello(c.body.token); await b.hello(j.body.token);
  await a.cmd({ type: "start" }); await a.settled();
  const cl = [a, b];
  for (let t = 0; t < 24; t++) {
    const cur = cl.find((x) => x.view?.legal)!;
    let t0 = performance.now();
    await cur.cmd({ type: "roll", keep: [] }); lat.push(performance.now() - t0);
    await cur.settled();
    const best = [...cur.view!.legal!.scores].sort((x, y) => y.points - x.points)[0];
    t0 = performance.now();
    await cur.cmd({ type: "score", category: best.category }); lat.push(performance.now() - t0);
    await cur.settled();
  }
}

const steps = process.argv.slice(2).map(Number);
const w = await startLocalWorker({ CREATE_PER_MINUTE: "100000", JOIN_PER_MINUTE: "100000", TURN_TIMEOUT_MS: "0", MAX_ROOMS: "5000", DAILY_ROOM_LIMIT: "1000000" });
console.log("rooms,ok,fail,wall_s,cmds,cmd_p50_ms,cmd_p95_ms,cmd_max_ms,cpu_s,sqlite_bytes");
for (const n of steps) {
  const lat: number[] = []; let fail = 0;
  const c0 = cpuSec(), t0 = performance.now();
  await Promise.all(Array.from({ length: n }, () => room(w, lat).catch(() => { fail++; })));
  const wall = (performance.now() - t0) / 1000;
  console.log([n, n - fail, fail, wall.toFixed(1), lat.length, pct(lat, 0.5).toFixed(1), pct(lat, 0.95).toFixed(1), Math.max(0, ...lat).toFixed(1), (cpuSec() - c0).toFixed(1), dirBytes(w.persistDir)].join(","));
  closeAllClients();
}
await w.stop();
process.exit(0);
