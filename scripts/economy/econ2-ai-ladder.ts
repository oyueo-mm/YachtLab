/**
 * ECON-R (NEXT-2 §3.1) — how often a human of each skill tier beats each public AI difficulty.
 * Research only. Human tiers are the economy-study proxies (softmax over DP Expert values, tau per tier,
 * scripts/economy/policies.ts). AIs are the shipped difficulty models (src/GameDifficulty.tsx).
 *
 *   npx tsx scripts/economy/econ2-ai-ladder.ts <algorithm> [games=400] [seedBase=72000000] [fileSuffix]
 * Expectimax (~1.3 s a game) was run as 4 chunks of 100 games (seed bases 72000000/73000000/74000000/75000000) and merged.
 *
 * Seats alternate every game. Score rate = win 1 / draw 0.5. Seeds 72,000,000+ are development seeds.
 * Output: docs/economy/results/econ2-ai-ladder-<algorithm>.json
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { createGame, transition, total, type Game } from "../../src/engine";
import { decide, type Algorithm } from "../../src/ai";
import { loadDPTable, policyRng, softDPAction } from "./policies";

const ALG = (process.argv[2] ?? "Greedy") as Algorithm;
const GAMES = Number(process.argv[3] ?? 400);
const SEED_BASE = Number(process.argv[4] ?? 72_000_000);
const SUFFIX = process.argv[5] ?? "";
const TIERS = [
  { id: "beginner", tau: 2.5 },
  { id: "casual", tau: 1.6 },
  { id: "intermediate", tau: 1.0 },
  { id: "strong", tau: 0.5 },
];
loadDPTable();

function play(seed: number, humanSeat: 0 | 1, tau: number, rand: () => number) {
  let s: Game = createGame(seed, true);
  let aiMs = 0;
  while (!s.done) {
    if (!s.rolls) { s = transition(s, { type: "roll" }); continue; }
    if (s.player === humanSeat) {
      const a = softDPAction(s, tau, rand);
      if (a.kind === "score") s = transition(s, { type: "score", category: a.category });
      else { s = transition(s, { type: "hold", ids: a.ids }); s = transition(s, { type: "roll" }); }
    } else {
      const t = performance.now();
      const d = decide(s, ALG, { opponentAlgorithm: undefined });
      aiMs += performance.now() - t;
      if (d.type === "score") s = transition(s, { type: "score", category: d.category });
      else {
        // decide() returns the dice to keep (same as src/human-turn.ts)
        s = transition(s, { type: "hold", ids: d.ids });
        s = transition(s, { type: "roll" });
      }
    }
  }
  const h = total(s.cards[humanSeat]), a = total(s.cards[1 - humanSeat]);
  return { h, a, aiMs };
}

const out: Record<string, unknown> = { algorithm: ALG, games: GAMES, seedBase: SEED_BASE, tiers: {} as Record<string, unknown> };
const t0 = performance.now();
for (const [ti, t] of TIERS.entries()) {
  const rand = policyRng(SEED_BASE + 17 * ti + 3);
  let sr = 0, wins = 0, draws = 0, hs = 0, as = 0, ms = 0;
  const xs: number[] = [];
  for (let g = 0; g < GAMES; g++) {
    const r = play(SEED_BASE + ti * 100_000 + g, (g % 2) as 0 | 1, t.tau, rand);
    const x = r.h > r.a ? 1 : r.h === r.a ? 0.5 : 0;
    xs.push(x); sr += x; if (x === 1) wins++; if (x === 0.5) draws++;
    hs += r.h; as += r.a; ms += r.aiMs;
  }
  const p = sr / GAMES;
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - p) ** 2, 0) / (GAMES - 1));
  (out.tiers as Record<string, unknown>)[t.id] = { scoreRate: p, ci95: [p - 1.96 * sd / Math.sqrt(GAMES), p + 1.96 * sd / Math.sqrt(GAMES)], winRate: wins / GAMES, drawRate: draws / GAMES, humanMean: hs / GAMES, aiMean: as / GAMES, aiMsPerGame: ms / GAMES };
  console.log(ALG, t.id, p.toFixed(3), (as / GAMES).toFixed(1), ((performance.now() - t0) / 1000).toFixed(0) + "s");
}
mkdirSync("docs/economy/results", { recursive: true });
writeFileSync(`docs/economy/results/econ2-ai-ladder-${ALG.replace(/\s+/g, "-")}${SUFFIX}.json`, JSON.stringify(out, null, 1) + "\n");
