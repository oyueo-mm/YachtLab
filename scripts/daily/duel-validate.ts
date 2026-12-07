/**
 * Engine playout validation of the shipped duel puzzles (PUZZLE-PVP-1):
 *   npx tsx scripts/daily/duel-validate.ts <fromIndex> <toIndex> [trials]
 * For every puzzle: (a) both seats play the exact optimal action in the REAL engine → win-score rate vs the stored best value;
 * (b) the opponent plays DP Expert (dpDecision), I play the exact best response to that model → rate vs the stored DP-Expert value;
 * (c) my first action is forced to the best non-optimal action, then optimal play → rate vs its stored value. Prints JSON lines.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import manifest from "../../src/dp-manifest.json";
import { setDPTable } from "../../src/dp";
import { DuelContext } from "../../src/daily/puzzles/duel-generate";
import { playDuel } from "../../src/daily/puzzles/duel-validate";
import type { DuelBank } from "../../src/daily/puzzles/types";

const bytes = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const bank = JSON.parse(readFileSync("src/daily/puzzles/duel-bank.json", "utf8")) as DuelBank;
const ids = Object.keys(bank.puzzles).sort();
const from = Number(process.argv[2]), to = Number(process.argv[3]), trials = Number(process.argv[4] ?? 5000);
const ctx = new DuelContext();
for (const id of ids.slice(from, to)) {
  const p = bank.puzzles[id];
  const best = p.key.values[0], worse = p.key.values.find((v) => !p.key.best.includes(v.key))!;
  const dBest = p.key.duel!.vsDpExpert[0];
  const a = playDuel(ctx, p, { trials, mode: "minimax", seed: 11 });
  const b = playDuel(ctx, p, { trials, mode: "dp-expert", seed: 12 });
  const c = playDuel(ctx, p, { trials, mode: "minimax", seed: 13, firstKey: worse.key });
  const z = (r: { rate: number; se: number }, v: number) => +((r.rate - v) / r.se).toFixed(2);
  console.log(JSON.stringify({ id, open: Object.keys(p.position!.card).length, trials, minimax: { exact: best.value, play: +a.rate.toFixed(4), z: z(a, best.value) }, vsDpExpert: { exact: dBest.value, play: +b.rate.toFixed(4), z: z(b, dBest.value) }, secondBest: { key: worse.key, exact: worse.value, play: +c.rate.toFixed(4), z: z(c, worse.value) } }));
}
