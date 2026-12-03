/**
 * ECON-PAIR-3 + 3b (research): same-opponent limit abolished for friends, friend matches beyond 10 pay 3 coins; what still bounds a day. Uses the LIVE `applyMatch`; the
 * friend cap and the guest-seat cap are changed in memory per run (never live). Assumptions (not measured): every match
 * is a 150-point win, one KST day, a member created 30 days ago who already got the first-match bonuses.
 * Reproduce: npx tsx scripts/economy/econ-pair-3.ts [--out docs/economy/results/econ-pair-3.json]
 */
import { writeFileSync } from "node:fs";
import { ECONOMY } from "../../src/economy/live/config";
import { applyMatch, guestTag, newEconState, type RewardInput } from "../../src/economy/live/rewards";
import { categories, type Card } from "../../src/engine";

const OUT = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "docs/economy/results/econ-pair-3.json";
const T0 = Date.UTC(2026, 11, 3, 3, 0, 0);
const full: Card = Object.fromEntries(categories.map((c) => [c, 10])) as Card;
const acct = { userId: "u_" + "x".repeat(22), createdAt: T0 - 30 * 86_400_000 };
const set = (friend: number, guest: number) => {
  (ECONOMY.daily as { friendRewarded: number }).friendRewarded = friend;
  (ECONOMY.daily as { guestOpponentRewarded: number }).guestOpponentRewarded = guest;
};
const m = (n: number, over: Partial<RewardInput>): RewardInput => ({ matchId: "m_" + n, kind: "friend", outcome: "win", endReason: "completed", score: 150, card: full, endedAt: T0 + n * 1000, ...over });
const rep = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
function day(inputs: RewardInput[]) {
  let s = newEconState(acct.userId, T0);
  s = { ...s, counters: { ...s.counters, match: 10 }, lastPlayDay: s.day };
  let coins = 0, paid = 0;
  const reasons: Record<string, number> = {};
  for (const i of inputs) {
    const r = applyMatch(s, i, acct);
    s = r.state;
    reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
    if (r.rewarded) paid++;
    for (const g of r.grants) coins += g.coins;
  }
  return { played: inputs.length, paid, coins, matchCounter: s.counters.match ?? 0, reasons };
}
const friend = (n: number) => rep(n, (i) => m(i, { opponentUserId: "u_" + "b".repeat(22) }));
const guestKey = guestTag("g_" + "A".repeat(22));
const rows: Record<string, Record<string, unknown>> = {};
const run = (name: string, build: () => RewardInput[], friendCaps: number[], guestCaps: number[]) => {
  rows[name] = {};
  for (const f of friendCaps) for (const g of guestCaps) { set(f, g); rows[name][`friend${f}/guest${g}`] = day(build()); }
};
run("one friend, 8 matches", () => friend(8), [10], [5]);
run("one friend, 10 matches", () => friend(10), [10], [5]);
run("one friend, 14 matches", () => friend(14), [10], [5]);
run("one friend, 25 matches", () => friend(25), [10], [5]);
run("one friend, 40 matches (daily positions end at 30)", () => friend(40), [10], [5]);
run("random rematch x12 (same member)", () => rep(12, (i) => m(i, { kind: "random", opponentUserId: "u_" + "b".repeat(22) })), [10], [5]);
run("abuse: two own member accounts, 14 matches", () => friend(14), [10], [5]);
run("abuse: new guest key every match, 14", () => rep(14, (i) => m(i, { opponentGuest: guestTag("g_" + String(i).repeat(22)), vsGuest: true })), [10], [5, 10]);
run("abuse: one guest key repeated, 14", () => rep(14, (i) => m(i, { opponentGuest: guestKey, vsGuest: true })), [10], [5, 10]);
run("abuse: self-play (own linked guest key), 14", () => rep(14, (i) => m(i, { selfPlay: true, opponentGuest: guestKey, vsGuest: true })), [10], [5]);
const ring = ["e", "f", "g"].map((c) => "u_" + c.repeat(22));
run("4-player room, same three friends, 12 rooms", () => rep(12, (i) => m(i, { co: { users: ring, guests: [], anon: 0, completed: { users: ring, guests: [], anon: 0 } }, field: { players: 4, rank: 1, mode: "turns" } })), [10], [5]);
set(10, 5);
writeFileSync(OUT, JSON.stringify({ about: "ECON-PAIR-3: what bounds a day without a same-opponent limit (live applyMatch, 150-point wins, one KST day)", rows }, null, 2) + "\n");
for (const [k, v] of Object.entries(rows)) for (const [c, r] of Object.entries(v as Record<string, ReturnType<typeof day>>)) console.log(k.padEnd(46), c.padEnd(16), `paid ${r.paid}/${r.played} coins ${r.coins} reasons ${JSON.stringify(r.reasons)}`);
