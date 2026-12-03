/**
 * Action-rank stability study for duel positions (PUZZLE-PVP-1): for every decision of fresh simulated games, compare
 * the exact minimax ranking with the DP-Expert-opponent ranking and with the solitaire expected-score ranking.
 *   npx tsx scripts/daily/duel-stability.ts <fromGame> <toGame>   → one JSON line of rows (not part of the build)
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import manifest from "../../src/dp-manifest.json";
import { setDPTable } from "../../src/dp";
import { DuelContext, duelGame, DEFAULT_DUEL_OPTIONS } from "../../src/daily/puzzles/duel-generate";
import type { ValuedAction } from "../../src/daily/puzzles/types";

const from = Number(process.argv[2]), to = Number(process.argv[3]);
const bytes = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
setDPTable(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const ctx = new DuelContext();
const topSet = (a: ValuedAction[]) => a.filter((v) => v.value >= a[0].value - 1e-9).map((v) => v.key);
const rank = (a: ValuedAction[]) => new Map(a.map((v, i) => [v.key, i]));
function spearman(a: ValuedAction[], b: ValuedAction[]) {
  const ra = rank(a), rb = rank(b), n = a.length;
  let d2 = 0;
  for (const [k, i] of ra) d2 += (i - (rb.get(k) ?? i)) ** 2;
  return n > 1 ? 1 - (6 * d2) / (n * (n * n - 1)) : 1;
}
const rows: unknown[] = [];
ctx.observe = ({ open, M, D, EV }) => {
  const m = topSet(M), d = topSet(D), e = topSet(EV);
  const mGap = (() => {
    const rest = M.find((v) => !m.includes(v.key));
    return rest ? M[0].value - rest.value : 1;
  })();
  rows.push({ open, n: M.length, mGap, value: M[0].value, mInD: m.every((k) => d.includes(k)), mEqD: m.length === d.length && m.every((k) => d.includes(k)), mInEV: m.some((k) => e.includes(k)), rhoD: spearman(M, D), rhoEV: spearman(M, EV) });
};
for (let g = from; g < to; g++) duelGame(ctx, DEFAULT_DUEL_OPTIONS, g);
console.log(JSON.stringify(rows));
