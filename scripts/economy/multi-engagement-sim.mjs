// MULTI-ENGAGEMENT: reward-per-hour comparison of multiplayer formats. A MODEL with stated assumptions, not a measurement:
// time per turn (3 rolls + record) and the wait for the slowest player are assumptions until ANALYTICS-1/2 durations are read.
// Reads the published rules (ECONOMY.match.friend.complete = 10, BAL-HYBRID @4 scoreCoins 1/20 max 12) as constants below.
const COMPLETE = 10, SCORE_PER = 20, SCORE_MAX = 12;
const TURN_SEC = 25;            // assumption: one turn (up to 3 rolls + record)
const SIM_WAIT = 1.3;           // assumption: simultaneous round waits for the slowest of n (rounds are 1.3x one turn)
const scoreCoins = (score) => Math.min(SCORE_MAX, Math.floor(score / SCORE_PER));
const AVG_SCORE = 170;          // assumption: a typical 12-category total (the doc's tables use the 1:1 average of the live games)
const minutes = (n, mode) => (mode === "turns" ? 12 * n * TURN_SEC : 12 * TURN_SEC * SIM_WAIT) / 60;
const rows = [];
for (const n of [2, 3, 4, 6]) {
  for (const mode of n === 2 ? ["turns"] : ["turns", "simultaneous"]) {
    const m = minutes(n, mode);
    const base = COMPLETE + scoreCoins(AVG_SCORE);
    // candidate sizes: +2 coins per extra player for sequential matches only (cap +6), "time-fair" top-up
    const size = mode === "turns" ? Math.min(6, 2 * (n - 2)) : 0;
    rows.push({ players: n, mode, minutes: +m.toFixed(1), coinsPerMatch: base, coinsPerHour: Math.round((base * 60) / m), withSizeBonus: base + size, perHourWithSize: Math.round(((base + size) * 60) / m) });
  }
}
console.table(rows);
// What a flat completion reward gives each rank (it is rank-blind today): the marginal coin for finishing a lost match.
console.log("rank-blind completion:", COMPLETE, "+ score part", scoreCoins(AVG_SCORE), "= every finisher; a resigner gets 0 (rewards.ts ownForfeit)");
