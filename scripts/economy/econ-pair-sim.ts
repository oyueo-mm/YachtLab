/**
 * ECON-PAIR-2 (same-opponent daily reward cap 3 -> 10): deterministic comparison with the LIVE `applyMatch`.
 *
 * RESEARCH ONLY: it changes `ECONOMY.daily.sameOpponentRewarded` in memory per run and never writes a live value.
 * Reproduce: npx tsx scripts/economy/econ-pair-sim.ts [--out docs/economy/results/econ-pair-2.json]
 * Assumptions (not measured): the score of every match (150, a win), a single KST day, a member created 30 days ago.
 */
import { writeFileSync } from "node:fs";
import { ECONOMY } from "../../src/economy/live/config";
import { applyMatch, guestTag, newEconState, type RewardInput } from "../../src/economy/live/rewards";
import { categories, type Card } from "../../src/engine";

const OUT = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "docs/economy/results/econ-pair-2.json";
const T0 = Date.UTC(2026, 10, 24, 3, 0, 0);
const full: Card = Object.fromEntries(categories.map((c) => [c, 10])) as Card;
const acct = { userId: "u_" + "x".repeat(22), createdAt: T0 - 30 * 86_400_000 };
const cap = (n: number) => ((ECONOMY.daily as { sameOpponentRewarded: number }).sameOpponentRewarded = n);
const m = (n: number, over: Partial<RewardInput>): RewardInput => ({ matchId: "m_" + n, kind: "friend", outcome: "win", endReason: "completed", score: 150, card: full, endedAt: T0 + n * 1000, ...over });

function day(inputs: RewardInput[]) {
  let s = newEconState(acct.userId, T0);
  let coins = 0, gems = 0, paid = 0, matchCoins = 0;
  const reasons: Record<string, number> = {};
  for (const i of inputs) {
    const r = applyMatch(s, i, acct);
    s = r.state;
    reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
    if (r.rewarded) paid++;
    for (const g of r.grants) { coins += g.coins; gems += g.gems; if (g.kind === "match") matchCoins += g.coins; }
  }
  const quest = s.daily.reduce((a, q) => a + q.progress, 0);
  return { played: inputs.length, paid, coins, matchCoins, gems, matchCounter: s.counters.match ?? 0, questProgress: quest, reasons };
}
const rep = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
const BEFORE = 3, AFTER = 10;
const rows: Record<string, unknown> = {};
const both = (name: string, build: () => RewardInput[]) => {
  const out: Record<string, unknown> = {};
  for (const c of [BEFORE, AFTER]) { cap(c); out["cap" + c] = day(build()); }
  rows[name] = out;
};

// A. two friends who keep playing each other (friend rooms), 1..14 matches
for (const n of [3, 5, 8, 10, 14]) both(`friend-pair-${n}-matches`, () => rep(n, (i) => m(i, { kind: "friend", opponentUserId: "u_" + "b".repeat(22) })));
// B. the same opponent found again through the random queue
both("random-rematch-12", () => rep(12, (i) => m(i, { kind: "random", opponentUserId: "u_" + "b".repeat(22) })));
// C. abuse: one controlled second member account (self-farming), best case
both("abuse-two-own-accounts-14", () => rep(14, (i) => m(i, { kind: "friend", opponentUserId: "u_" + "z".repeat(22) })));
// D. abuse: a new guest key every match (a free key), and one guest key repeated
both("abuse-fresh-guest-keys-14", () => rep(14, (i) => m(i, { kind: "friend", opponentGuest: guestTag("g_" + String(i).repeat(22)), vsGuest: true })));
both("abuse-one-guest-key-14", () => rep(14, (i) => m(i, { kind: "friend", opponentGuest: guestTag("g_" + "A".repeat(22)), vsGuest: true })));
// E. self play against the account's own linked guest key
both("abuse-self-play-14", () => rep(14, (i) => m(i, { kind: "friend", selfPlay: true, opponentGuest: guestTag("g_" + "Z".repeat(22)), vsGuest: true })));
// F. 4-player rooms with the same three friends (ring): multiplayer bonus keeps its own freshness limit (3)
both("ring-4p-same-three-12", () => rep(12, (i) => m(i, { kind: "friend", co: { users: ["u_" + "e".repeat(22), "u_" + "f".repeat(22), "u_" + "g".repeat(22)], guests: [], anon: 0, completed: { users: ["u_" + "e".repeat(22), "u_" + "f".repeat(22), "u_" + "g".repeat(22)], guests: [], anon: 0 } }, field: { players: 4, rank: 1, mode: "turns" } })));
cap(AFTER);
writeFileSync(OUT, JSON.stringify({ about: "ECON-PAIR-2 same-opponent cap 3 vs 10 (live applyMatch, one KST day, each match a 150-point win)", rows }, null, 2) + "\n");
for (const [k, v] of Object.entries(rows)) {
  const x = v as Record<string, ReturnType<typeof day>>;
  console.log(k.padEnd(30), `3: paid ${x.cap3.paid}/${x.cap3.played} coins ${x.cap3.coins} (match rows ${x.cap3.matchCoins}) quest ${x.cap3.questProgress} | 10: paid ${x.cap10.paid}/${x.cap10.played} coins ${x.cap10.coins} (match rows ${x.cap10.matchCoins}) quest ${x.cap10.questProgress}`);
}
