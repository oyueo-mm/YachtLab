// node: ours vs Gemini-25/yacht. Per-(seat,turn,throw,slot) dice; each seed played twice with seats swapped.
import { spawn } from "node:child_process"; import { createInterface } from "node:readline"; import { createHash } from "node:crypto"; import { appendFileSync } from "node:fs";
const Y = process.env.Y ?? new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
const { score, total, categories, available } = await import(Y + "/src/engine.ts");
const { AGENTS, initAgents, prepareAgents } = await import(Y + "/scripts/research-v5/agents.ts");
const [agents, from, to, rule, budget, tie, duel, out, secs] = process.argv.slice(2);
const names = agents.split(","); initAgents(true); prepareAgents(names);
const JV = Number(process.env.JV ?? 3);
function bridge() {
const J = spawn("java", ["-Xmx1600m", "-cp", process.env.BRIDGE_JAR ?? "bridge.jar", "BridgeKt", rule, budget, tie, duel], { stdio: ["pipe", "pipe", "ignore"] });
const it = createInterface({ input: J.stdout! })[Symbol.asyncIterator]();
const rd = async () => { const r = await it.next(); if (r.done) throw Error("bridge died"); return r.value as string; };
const ask = async (l: string) => { J.stdin!.write(l + "\n"); return rd(); };
return { rd, ask, end: () => J.stdin!.end() };
}
const face = (seed: string, seat: number, t: number, r: number, i: number) => { const h = createHash("sha256").update([ "yl-ext-1", seed, seat, t, r, i].join("|")).digest(); return 1 + Math.floor(h.readUIntBE(0, 6) / 2 ** 48 * 6); };
const ms: Record<string, number> = {}, nd: Record<string, number> = {};
async function play(ask: (l: string) => Promise<string>, seed: string, ours: string, seat: number) {
  const cards: any[] = [{}, {}]; const row = (c: any) => categories.map((k: string) => c[k] ?? -1).join(" ");
  for (let t = 0; t < 12; t++) for (const p of [0, 1]) {
    const mine = p === seat; let d = [0, 1, 2, 3, 4].map((i) => face(seed, p, t, 0, i)).sort(); let cat = ""; const t0 = performance.now();
    if (!mine && (await ask(`T ${row(cards[p])} ${row(cards[1 - p])}`)) !== "OK") throw Error("T");
    for (let r = 1; r <= 3; r++) {
      let held: number[] | null = null;
      if (mine) {
        const s = { dice: d.map((value, id) => ({ id, value, held: false })), order: [0, 1, 2, 3, 4], cards: [{ ...cards[0] }, { ...cards[1] }], player: p, round: t + 1, rolls: r, done: false, winner: null, seed: 0, rng: [0, 0], actions: 0 };
        const a = AGENTS[ours].act(s as any, "ext"); if (a.type === "score") { cat = a.category; break; } held = a.ids.map((i: number) => d[i]);
      } else {
        if (r < 3) { const h = (await ask(`K ${r} ${d.join(" ")}`)).split(" ").slice(1).filter(Boolean).map(Number); if (h.length < 5) held = h; }
        if (!held) { cat = categories[Number((await ask(`C ${d.join(" ")}`)).split(" ")[1])]; break; }
      }
      if (r === 3) throw Error("roll 4"); const pool = [...d]; for (const v of held!) { const i = pool.indexOf(v); if (i < 0) throw Error("bad hold"); pool.splice(i, 1); }
      const n = 5 - held!.length; d = [...held!, ...Array.from({ length: n }, (_, i) => face(seed, p, t, r, i))].sort();
    }
    if (!available(cards[p]).includes(cat)) throw Error("illegal " + cat);
    cards[p][cat] = score(d, cat as any); const k = mine ? ours : "ext"; ms[k] = (ms[k] ?? 0) + performance.now() - t0; nd[k] = (nd[k] ?? 0) + 1;
  }
  return [total(cards[seat]), total(cards[1 - seat])];
}
const T0 = performance.now(); let n = 0, next = Number(from);
await Promise.all(Array.from({ length: JV }, async () => {
  const b = bridge(); if (!(await b.rd()).startsWith("READY")) throw Error("bridge");
  while (next < Number(to) && (performance.now() - T0) / 1000 < Number(secs)) {
    const s = next++; let o = "";
    for (const a of names) { const g1 = await play(b.ask, "s" + s, a, 0), g2 = await play(b.ask, "s" + s, a, 1); o += [a, s, ...g1, ...g2].join(",") + "\n"; }
    appendFileSync(out, o); if (++n % 500 === 0) console.log(n, ((performance.now() - T0) / 1000).toFixed(0));
  }
  b.end();
}));
console.log(JSON.stringify({ from, seeds: n, next, sec: (performance.now() - T0) / 1000, msPerTurn: Object.fromEntries(Object.keys(ms).map((k) => [k, +(ms[k] / nd[k]).toFixed(1)])) }));
