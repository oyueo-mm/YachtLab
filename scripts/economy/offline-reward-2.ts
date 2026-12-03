/**
 * OFFLINE-REWARD-2 (research only): daily coins of verified offline play under candidate amounts, next to online play,
 * computed with the LIVE `applyOffline` / `applyMatch` (nothing live is changed; the candidates mutate OFFLINE in memory). REC-B was adopted by the OWNER on 2026-12-03 (OFF-O3@2).
 *
 * Assumptions, none measured: win rates by AI difficulty, scores (win 150 / loss 120), a member who already got the
 * first-match bonuses and every first-win-ever bonus (steady state; the one-time first wins are reported apart).
 * The difficulty and the AI's moves are claims of the device (the server replays only the wallet's own seat), so the
 * "forged" rows price the best a script can claim: hardest difficulty, a win in every one of the daily 10 matches.
 * Reproduce: npx tsx scripts/economy/offline-reward-2.ts [--out docs/economy/results/offline-reward-2.json]
 */
import { writeFileSync } from "node:fs";
import { OFFLINE } from "../../src/economy/live/offline";
import { applyMatch, applyOffline, newEconState, type EconState, type OfflineInput } from "../../src/economy/live/rewards";
import { categories, type Card } from "../../src/engine";

const OUT = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "docs/economy/results/offline-reward-2.json";
const T0 = Date.UTC(2026, 11, 3, 3, 0, 0);
const full: Card = Object.fromEntries(categories.map((c) => [c, 10])) as Card;
const acct = { userId: "u_" + "x".repeat(22), createdAt: T0 - 60 * 86_400_000, member: true };
/** AI win rates by difficulty 0..4 (assumption: a casual player). */
const WIN = [0.9, 0.75, 0.55, 0.35, 0.2];

type Cand = { name: string; ai: number; win: readonly number[]; solo: number; local: number; firstDaily: readonly number[]; cap: number };
const CUR: Cand = { name: "BEFORE (OFF-O3@1)", ai: 4, win: [1, 1, 2, 3, 3], solo: 3, local: 4, firstDaily: [0, 0, 4, 8, 12], cap: 10 };
const CANDS: Cand[] = [
  CUR,
  // the research candidates of the OWNER's message (2026-12-03): complete 5/8/12/16/20, win +2/+3/+5/+8/+12, solo / local 10
  { name: "OWNER-LIST", ai: 0, win: [2, 3, 5, 8, 12], solo: 10, local: 10, firstDaily: [0, 0, 4, 8, 12], cap: 10 },
  { name: "REC-A (+50%)", ai: 6, win: [1, 2, 3, 4, 5], solo: 5, local: 6, firstDaily: [0, 0, 4, 8, 12], cap: 10 },
  { name: "REC-B (+100%)", ai: 8, win: [1, 2, 3, 5, 6], solo: 6, local: 8, firstDaily: [0, 0, 4, 8, 12], cap: 10 },
];
const DIFF_BASE_LIST = [5, 8, 12, 16, 20];

function apply(c: Cand) {
  const o = OFFLINE as unknown as Record<string, any>;
  o.match = { ai: { complete: c.ai, win: 0 }, solo: { complete: c.solo, win: 0 }, local: { complete: c.local, win: 0 } };
  o.aiWin = c.win;
  o.firstWinDaily = c.firstDaily;
  o.dailyCap = c.cap;
}
/** Per-difficulty completion for the OWNER-LIST candidate (a base that depends on the claimed difficulty). */
function offlineDay(c: Cand, games: { mode: "ai" | "solo" | "local"; d: number; won: boolean }[]) {
  apply(c);
  let s: EconState = newEconState(acct.userId, T0);
  s = { ...s, counters: { ...s.counters, match: 10 }, offlineEverWins: 31, lastPlayDay: s.day };
  let coins = 0;
  games.forEach((g, i) => {
    const inp: OfflineInput = { matchId: "o" + i, mode: g.mode, won: g.won, endedAt: T0 + i * 1000, difficulty: g.d as 0 };
    const r = applyOffline(s, inp, acct);
    s = r.state;
    for (const gr of r.grants) if (gr.kind === "match" || gr.kind === "event" || gr.kind === "daily-bonus") coins += gr.coins;
    // OWNER-LIST: the difficulty base replaces the flat completion
    if (c.name === "OWNER-LIST" && g.mode === "ai") coins += DIFF_BASE_LIST[g.d];
  });
  return coins;
}
function onlineDay(n: number, wins: boolean[], score: (w: boolean) => number, kind: "random" | "friend" = "random") {
  let s: EconState = newEconState(acct.userId, T0);
  s = { ...s, counters: { ...s.counters, match: 10 }, lastPlayDay: s.day };
  let coins = 0;
  for (let i = 0; i < n; i++) {
    const w = wins[i % wins.length];
    const r = applyMatch(s, { matchId: "m" + i, kind, outcome: w ? "win" : "loss", endReason: "completed", score: score(w), card: full, opponentUserId: "u_" + String(i).padStart(22, "r"), endedAt: T0 + i * 1000 }, acct);
    s = r.state;
    for (const g of r.grants) if (g.kind === "match" || g.kind === "daily-bonus") coins += g.coins;
  }
  return coins;
}
const score = (w: boolean) => (w ? 150 : 120);
const rep = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
/** Expected wins deterministic: win rate p over n games -> round(p*n) wins spread evenly. */
const mix = (n: number, d: number) => rep(n, (i) => ({ mode: "ai" as const, d, won: Math.floor((i + 1) * WIN[d]) > Math.floor(i * WIN[d]) }));
const personas: Record<string, (c: Cand) => number> = {
  "casual 2 AI (보통)": (c) => offlineDay(c, mix(2, 2)),
  "commuter 5 AI (쉬움~어려움 섞음)": (c) => offlineDay(c, [...mix(1, 1), ...mix(2, 2), ...mix(2, 3)]),
  "5 solo": (c) => offlineDay(c, rep(5, () => ({ mode: "solo" as const, d: 0, won: false }))),
  "5 local multi": (c) => offlineDay(c, rep(5, () => ({ mode: "local" as const, d: 0, won: false }))),
  "heavy 10 AI (보통)": (c) => offlineDay(c, mix(10, 2)),
  "FORGED script: 10 AI 매우 어려움, all wins": (c) => offlineDay(c, rep(10, () => ({ mode: "ai" as const, d: 4, won: true }))),
};
const rows: Record<string, Record<string, number>> = {};
for (const [p, f] of Object.entries(personas)) { rows[p] = {}; for (const c of CANDS) rows[p][c.name] = f(c); }
const online: Record<string, number> = {
  "online 2 random (50% wins)": onlineDay(2, [true, false], score),
  "online 5 random (50% wins)": onlineDay(5, [true, false], score),
  "online 10 random (50% wins)": onlineDay(10, [true, false], score),
  "online 5 friend matches": onlineDay(5, [true, false], score, "friend"),
  "online 30 random wins, 200 points (daily ceiling)": onlineDay(30, [true], () => 200),
};
// restore the LIVE values (REC-B, OFF-O3@2) before anything else runs in this process
apply(CANDS[3]);
const out = { about: "OFFLINE-REWARD-2: daily coins by offline candidate (live applyOffline) and online reference (live applyMatch); assumptions in the header", assumptions: { winRateByDifficulty: WIN, score: { win: 150, loss: 120 } }, offline: rows, online };
writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
console.log("offline coins/day".padEnd(46), CANDS.map((c) => c.name.padEnd(20)).join(""));
for (const [p, r] of Object.entries(rows)) console.log(p.padEnd(46), CANDS.map((c) => String(r[c.name]).padEnd(20)).join(""));
for (const [p, v] of Object.entries(online)) console.log(p.padEnd(46), v);
