// AI-MULTI-1: the C research harness's "DP Expert" must make the same decisions as the product dpDecision.
// usage: npx tsx scripts/research-multi/check-dp-agreement.ts <multi binary> <table.bin> [states]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import kernel from "../../src/dp-kernel.json";
import manifest from "../../src/dp-manifest.json";
import { setDPTable, dpDecision } from "../../src/dp";
import { categories, type Card, type Game } from "../../src/engine";

const [bin, table, count = "300"] = process.argv.slice(2);
const raw = gunzipSync(readFileSync(`public/ai/${manifest.asset}`));
setDPTable(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
let s = 20261130;
const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);
const index = new Map(kernel.states.map((v, i) => [v.join(""), i]));
let decisions = 0, mismatches = 0;
for (let t = 0; t < Number(count); t++) {
  const card: Card = {};
  let mask = 0;
  categories.forEach((c, i) => {
    if (rnd() < 0.5 && !(t % 7 === 0)) card[c] = i < 6 ? Math.floor(rnd() * 6) * (i + 1) : Math.floor(rnd() * 30);
    else mask |= 1 << i;
  });
  if (!mask) continue;
  const upper = categories.slice(0, 6).reduce((a, c) => a + (card[c] ?? 0), 0);
  const u = Math.min(63, upper);
  const dump = JSON.parse(execFileSync(bin, ["policy", table, String(mask), String(u)]).toString());
  for (let k = 0; k < 6; k++) {
    const dice = Array.from({ length: 5 }, () => 1 + Math.floor(rnd() * 6));
    const d = index.get([...dice].sort().join(""))! - 210;
    for (const rolls of [1, 2, 3]) {
      const game = { dice: dice.map((value, id) => ({ id, value, held: false })), order: [0, 1, 2, 3, 4], cards: [card, {}], player: 0, round: 1, rolls, done: false, winner: null, seed: 1, rng: [1, 1], actions: 0 } as unknown as Game;
      const js = dpDecision(game);
      const pick = rolls === 1 ? dump.p2[d] : rolls === 2 ? dump.p1[d] : -1;
      let same: boolean;
      if (pick < 0) same = js.type === "score" && categories.indexOf(js.category) === dump.cat[d];
      else same = js.type === "reroll" && index.get(js.ids.map((id) => dice[id]).sort().join("")) === pick;
      decisions++;
      if (!same) {
        mismatches++;
        const gap = js.candidates.length > 1 ? js.candidates[0].value - js.candidates[1].value : NaN;
        console.log(JSON.stringify({ mask, u, dice, rolls, js: js.type === "score" ? js.category : js.ids, c: pick < 0 ? categories[dump.cat[d]] : kernel.states[pick], topGap: gap }));
      }
    }
  }
}
console.log(JSON.stringify({ decisions, mismatches }));
