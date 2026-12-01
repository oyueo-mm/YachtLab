/**
 * ECON-R (NEXT-2 §3, ECONOMY-2) — integrated economy simulation for the reward-increase packages.
 * Research only: nothing here grants anything, and no production value changes.
 *
 *   npx tsx scripts/economy/econ2-sim.ts [--users 80] [--seeds dev|eval|both] [--out docs/economy/results/econ2.json]
 *
 * What is real and what is assumed
 *  - Online match coins, the new-member grant/boost and the 38 live achievements come from the live
 *    `applyMatch` / `applyOffline` (src/economy/live/rewards.ts, M3i-W30@2 + OFF-O2@1).
 *  - C5-CORE (attendance ATT-150, activity streak ACT-REST1, weekly best streak WS-15-30-50) comes from
 *    src/economy/retention/policy.ts — it is live (RETENTION on) and members only.
 *  - Quests are re-simulated by this script (same pools, amounts, one daily re-roll, one weekly re-roll)
 *    so that quest variants can be compared on the same match log. The baseline is checked against the
 *    live quest grants (`calibration` in the output).
 *  - Offline AI win rates per difficulty come from engine games (scripts/economy/econ2-ai-ladder.ts):
 *    human skill tiers = softmax over DP Expert (scripts/economy/policies.ts) vs the shipped AI models.
 *  - The new achievements (ACHIEVE-2) and the new upgrade support (FX-2 §5.5) are not designed yet:
 *    they are modelled as budgets (see A2 and UPG below) and marked as assumptions in the report.
 *  - Players, activity, match length, mode mix, difficulty choice and spending are ASSUMPTIONS (no live
 *    play data was used). Behaviour is held fixed across policies (no engagement response) except in the
 *    `lift` sensitivity row. Higher rewards are not assumed to raise retention.
 *
 * Seeds: development 6101..6103 (packages were tuned on these), evaluation 6201..6203 (not used for tuning).
 *
 * NOTE (ECONOMY-3, 2026-11-30): results/econ2.json was produced when the live code was M3i-W30@2. Since BAL
 * shipped (@3) the live `applyMatch`/`applyOffline` already pay the daily match bonus, the 4th quest slot and the
 * ACHIEVE-2 achievements, so re-running this script now counts those twice for BAL-like packages (and KEEP is no
 * longer the pre-BAL policy). For the post-BAL baseline use scripts/economy/econ3-sim.ts (`liveBase`), which
 * imports the behaviour log from here.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { categories, type Card, type Category } from "../../src/engine";
import matchEvents from "../../src/economy/data/match-events.json";
import { hashSeed, mulberry32, normal, type Rng } from "../../src/economy/rng";
import { ITEMS, priceOf, upgradeCost, type ItemDef } from "../../src/economy/live/catalog";
import { UPGRADE_COINS } from "../../src/economy/live/config";
import { ECONOMY, QUESTS, economyDay, economyWeek, type MatchKind, type QuestDef } from "../../src/economy/live/config";
import { OFFLINE, type OfflineMode } from "../../src/economy/live/offline";
import { DRAW_COST, HANDS, drawHand, drawItems, type DrawTier } from "../../src/economy/live/draw";
const DUPLICATE_COINS = 25; // research baseline (@3 flat refund); live @4 refunds by tier
import { applyMatch, applyOffline, newEconState, type RewardInput } from "../../src/economy/live/rewards";
import { APPROVED_POLICY, applyWeeklyStreak, claimAttendance, dailyPlayEligible, markActiveDay, newRetentionState, type RetentionState } from "../../src/economy/retention/policy";

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : d;
};
const USERS = Number(arg("users", "80"));
const SEEDSET = arg("seeds", "both");
const OUT = arg("out", "docs/economy/results/econ2.json");
export const DAY = 86_400_000;
export const START = Date.parse("2027-01-04T00:00:00+09:00"); // Monday
export const PERIOD = 365;
const CHECKPOINTS = [30, 90, 180, 365] as const;

/* ------------------------------------------------------------- AI ladder ------------------------------------------------------------- */
const DIFFS = ["Random", "PPO", "Greedy", "Expectimax", "Win DP v4-D"] as const;
const DIFF_LABEL = ["매우 쉬움", "쉬움", "보통", "어려움", "매우 어려움"];
export type Tier = "beginner" | "casual" | "intermediate" | "strong";
export const LADDER: Record<Tier, number[]> = { beginner: [], casual: [], intermediate: [], strong: [] };
for (const a of DIFFS) {
  const f = `docs/economy/results/econ2-ai-ladder-${a.replace(/\s+/g, "-")}.json`;
  const j = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
  for (const t of Object.keys(LADDER) as Tier[]) LADDER[t].push(j ? j.tiers[t].winRate + 0.5 * j.tiers[t].drawRate : NaN);
}
/** Honest difficulty choice by skill (assumption): mostly near one's level. */
const DIFF_CHOICE: Record<Tier, number[]> = {
  beginner: [0.3, 0.35, 0.25, 0.08, 0.02],
  casual: [0.12, 0.3, 0.35, 0.17, 0.06],
  intermediate: [0.05, 0.15, 0.4, 0.28, 0.12],
  strong: [0.02, 0.08, 0.3, 0.33, 0.27],
};
/** Minutes per match incl. setup/queue (assumption). Harder AIs think longer on phones. */
export const MINUTES = { random: 9, friend: 9, ai: 8, offAi: [6, 6.5, 7, 7.5, 8], solo: 6, local: 12 };

/* --------------------------------------------------------------- personas --------------------------------------------------------------- */
export type Mode = "random" | "friend" | "ai" | "offAi" | "solo" | "local";
export type Persona = {
  id: string; label: string; member: boolean; existing: boolean; warmup: number; tier: Tier;
  pActive: (d: number) => number; meanMatches: number; mix: Partial<Record<Mode, number>>;
  /** Picks the offline AI difficulty that pays most per minute (reward-optimizer sensitivity). */
  optimizer?: boolean;
  weight: number;
};
export const P = (p: Omit<Persona, "weight"> & { weight?: number }): Persona => ({ weight: 0, ...p });
export const always = (x: number) => () => x;
export const PERSONAS: Persona[] = [
  P({ id: "t15", label: "하루 15~30분(혼합)", member: true, existing: true, warmup: 60, tier: "casual", pActive: always(0.7), meanMatches: 3, mix: { random: 0.45, offAi: 0.35, solo: 0.1, friend: 0.1 }, weight: 0.3 }),
  P({ id: "t60", label: "하루 1시간(혼합)", member: true, existing: true, warmup: 60, tier: "intermediate", pActive: always(0.85), meanMatches: 7, mix: { random: 0.5, offAi: 0.25, friend: 0.1, solo: 0.1, ai: 0.05 }, weight: 0.17 }),
  P({ id: "t120", label: "하루 2시간(혼합)", member: true, existing: true, warmup: 60, tier: "intermediate", pActive: always(0.9), meanMatches: 14, mix: { random: 0.55, offAi: 0.25, friend: 0.1, solo: 0.05, ai: 0.05 }, weight: 0.06 }),
  P({ id: "t240", label: "하루 4시간 이상(혼합)", member: true, existing: true, warmup: 60, tier: "strong", pActive: always(0.95), meanMatches: 28, mix: { random: 0.6, offAi: 0.2, friend: 0.1, ai: 0.1 }, weight: 0.02 }),
  P({ id: "solo", label: "오프라인 1인 플레이 중심", member: true, existing: true, warmup: 60, tier: "casual", pActive: always(0.75), meanMatches: 5, mix: { solo: 0.85, offAi: 0.1, random: 0.05 }, weight: 0.05 }),
  P({ id: "offai", label: "오프라인 AI 중심", member: true, existing: true, warmup: 60, tier: "intermediate", pActive: always(0.8), meanMatches: 6, mix: { offAi: 0.9, random: 0.1 }, weight: 0.08 }),
  P({ id: "local", label: "로컬 다인전 중심", member: true, existing: true, warmup: 60, tier: "casual", pActive: always(0.45), meanMatches: 4, mix: { local: 0.85, offAi: 0.15 }, weight: 0.03 }),
  P({ id: "friend", label: "온라인 친구 대전 중심", member: true, existing: true, warmup: 60, tier: "intermediate", pActive: always(0.6), meanMatches: 6, mix: { friend: 0.8, random: 0.2 }, weight: 0.06 }),
  P({ id: "quick", label: "빠른 대전 중심", member: true, existing: true, warmup: 60, tier: "intermediate", pActive: always(0.8), meanMatches: 8, mix: { random: 1 }, weight: 0.06 }),
  P({ id: "new", label: "신규 회원(혼합)", member: true, existing: false, warmup: 0, tier: "beginner", pActive: (d) => (d < 7 ? 0.9 : d < 30 ? 0.6 : 0.45), meanMatches: 4, mix: { random: 0.4, offAi: 0.4, solo: 0.1, ai: 0.1 }, weight: 0.08 }),
  P({ id: "guest", label: "비회원(게스트 지갑)", member: false, existing: false, warmup: 0, tier: "casual", pActive: (d) => (d < 7 ? 0.8 : 0.55), meanMatches: 4, mix: { random: 0.4, offAi: 0.45, solo: 0.15 }, weight: 0.07 }),
  P({ id: "returning", label: "복귀 회원", member: true, existing: true, warmup: 105, tier: "intermediate", pActive: (d) => (d < -45 ? 0.8 : d < 0 ? 0 : d < 14 ? 0.85 : 0.5), meanMatches: 4, mix: { random: 0.5, offAi: 0.35, solo: 0.15 }, weight: 0.02 }),
  // sensitivity: an offline-AI player who always picks the most paying difficulty
  P({ id: "offai_opt", label: "오프라인 AI·보상 최적화(민감도)", member: true, existing: true, warmup: 60, tier: "intermediate", pActive: always(0.8), meanMatches: 6, mix: { offAi: 0.9, random: 0.1 }, optimizer: true }),
  P({ id: "offai_strong", label: "오프라인 AI·고수(민감도)", member: true, existing: true, warmup: 60, tier: "strong", pActive: always(0.85), meanMatches: 8, mix: { offAi: 0.9, random: 0.1 } }),
];

/* --------------------------------------------------------------- matches --------------------------------------------------------------- */
type Mirror = { meanTotal: number; sdTotal: number; events: Record<string, { p: number }>; counts: Record<string, { mean: number }> };
export const mirror = (matchEvents as unknown as { mirror: Record<string, Mirror> }).mirror;
export function sampleOnline(r: Rng, tier: Tier, winRate: number) {
  const m = mirror[tier === "strong" ? "strong" : tier];
  const p = (k: string) => m.events[k]?.p ?? 0;
  const card: Card = {};
  for (const c of categories) card[c] = 1;
  const hit = (c: Category, key: string, pts: number) => (card[c] = r() < p(key) ? pts : 0);
  hit("full", "fullScored", 25); hit("small", "smallScored", 15); hit("large", "largeScored", 30); hit("four", "fourScored", 24); hit("yacht", "yachtScored", 50);
  card.sixes = r() < p("sixesMax") ? 30 : 18;
  const allHit = !!(card.full && card.small && card.large && card.four && card.yacht);
  const pAll = p("fullScored") * p("smallScored") * p("largeScored") * p("fourScored") * p("yachtScored");
  (card as Record<string, number>).ones = allHit && r() < Math.min(1, p("noZero") / Math.max(1e-9, pAll)) ? 1 : 0;
  const score = Math.max(40, Math.min(323, Math.round(m.meanTotal + m.sdTotal * normal(r))));
  const u = r(), dp = p("draw");
  const outcome: RewardInput["outcome"] = u < dp ? "draw" : u < dp + (1 - dp) * winRate ? "win" : "loss";
  const stats = {
    firstRollYachts: r() < m.counts.firstRollYacht.mean ? 1 : 0,
    firstRollLarge: r() < m.counts.largeFirstRoll.mean ? 1 : 0,
    finalRoundYacht: card.yacht ? r() < p("finalRoundYacht") / Math.max(1e-9, p("yachtScored")) : false,
    yachtFaces: card.yacht ? [1 + Math.floor(r() * 6)] : [],
    comeback30: outcome === "win" && r() < p("comeback30") / 0.5,
  };
  return { card, score, outcome, stats };
}

/** One match of the fixed behaviour log (policy independent). */
export type M = {
  mode: Mode; endedAt: number; minutes: number;
  /** online: live grants by kind (match coins, achievements, welcome); offline: live achievement grants. */
  liveCoins: number; liveGems: number; liveAchCoins: number; liveAchGems: number; liveQuestCoins: number; liveQuestGems: number;
  countable: boolean; capped: boolean; completed: boolean; win: boolean; diff: number;
  card: Card | null; input: RewardInput | null; reason: string;
};
export type DayLog = { active: boolean; matches: M[] };
export type Path = { days: DayLog[]; warmMatches: number; warmOnline: number; warmDays: number };

/* ------------------------------------------------------------- packages ------------------------------------------------------------- */
export type OffPolicy = {
  /** Per difficulty (매우 쉬움..매우 어려움): completion coins, win bonus. */
  ai: { complete: number; win: number }[];
  solo: number; local: number; dailyCap: number;
  /** Once per KST day per difficulty, the first offline AI win pays this (index = difficulty). */
  firstWinDaily: number[];
  /** Once per account per difficulty, the first win ever (one-time). */
  firstWinEver: number[];
};
export type DmbPolicy = null | {
  scope: "online" | "all";
  /** Shared count of eligible matches a day; per-match amounts by mode family. */
  matches: number; online: number; offline: number;
  /** Paid once when `matches` eligible matches are done. */
  completion: number;
  /** Separate offline cap (E): offline matches count at most this many toward the shared count. */
  offlineMax?: number;
  members: boolean; guests: boolean;
};
export type QuestPolicy = {
  mult: number; gemMult: number;
  /** Extra daily / weekly slots (difficulty 1 pools, offline-creditable variants included). */
  extraDaily: { coins: number; gems: number }[]; extraWeekly: { coins: number; gems: number }[];
  /** All-done bonus after this many of the slots (null = all). */
  dailyBonusAt: number | null; weeklyBonusAt: number | null;
  /** Mode-agnostic play quests in every pool + re-roll prefers quests the player can progress. */
  offlineFriendly: boolean;
};
/** Scales relative to the live achievement formula (gems = 1.5·√E capped 100, coins = gems × 7). */
export type A2Policy = { id: string; coinScale: number; gemScale: number; deviceCurrency: boolean };
export type Package = { id: string; label: string; off: OffPolicy; dmb: DmbPolicy; quest: QuestPolicy; a2: A2Policy; upg: "A" | "B" | "C" | "D" | "E" };

const flat = (c: number, w: number) => Array.from({ length: 5 }, () => ({ complete: c, win: w }));
const OFF_LIVE: OffPolicy = { ai: flat(4, 1), solo: 3, local: 3, dailyCap: 10, firstWinDaily: [0, 0, 0, 0, 0], firstWinEver: [0, 0, 0, 0, 0] };
const Q_LIVE: QuestPolicy = { mult: 1, gemMult: 1, extraDaily: [], extraWeekly: [], dailyBonusAt: null, weeklyBonusAt: null, offlineFriendly: false };
const A2_NONE: A2Policy = { id: "A2-0", coinScale: 0, gemScale: 0, deviceCurrency: false };

export const KEEP: Package = { id: "KEEP", label: "현행 유지", off: OFF_LIVE, dmb: null, quest: Q_LIVE, a2: A2_NONE, upg: "A" };
const CONS: Package = {
  id: "CONS", label: "보수적 상향",
  off: { ...OFF_LIVE, ai: [{ complete: 4, win: 1 }, { complete: 4, win: 1 }, { complete: 4, win: 2 }, { complete: 4, win: 3 }, { complete: 4, win: 4 }], firstWinEver: [0, 10, 20, 40, 80] },
  dmb: { scope: "all", matches: 3, online: 0, offline: 0, completion: 15, members: true, guests: true },
  quest: { ...Q_LIVE, offlineFriendly: true },
  a2: { id: "A2-S", coinScale: 0.5, gemScale: 0.25, deviceCurrency: false }, upg: "B",
};
export const BAL: Package = {
  id: "BAL", label: "균형 상향",
  off: { ...OFF_LIVE, ai: [{ complete: 4, win: 1 }, { complete: 4, win: 1 }, { complete: 4, win: 2 }, { complete: 4, win: 3 }, { complete: 4, win: 3 }], solo: 3, local: 4, firstWinDaily: [0, 0, 4, 8, 12], firstWinEver: [0, 20, 50, 100, 200] },
  dmb: { scope: "all", matches: 5, online: 4, offline: 2, completion: 15, members: true, guests: true },
  quest: { ...Q_LIVE, mult: 1.1, gemMult: 1, extraDaily: [{ coins: 20, gems: 0 }], extraWeekly: [], dailyBonusAt: 3, weeklyBonusAt: null, offlineFriendly: true },
  a2: { id: "A2-M", coinScale: 1, gemScale: 0.5, deviceCurrency: false }, upg: "E",
};
const AGG: Package = {
  id: "AGG", label: "적극적 상향",
  off: { ...OFF_LIVE, ai: [{ complete: 4, win: 1 }, { complete: 4, win: 2 }, { complete: 4, win: 4 }, { complete: 4, win: 7 }, { complete: 4, win: 11 }], solo: 4, local: 5, dailyCap: 15, firstWinDaily: [0, 0, 5, 10, 20], firstWinEver: [0, 20, 50, 100, 200] },
  dmb: { scope: "all", matches: 5, online: 5, offline: 3, completion: 20, members: true, guests: true },
  quest: { ...Q_LIVE, mult: 1.3, gemMult: 1.5, extraDaily: [{ coins: 25, gems: 0 }], extraWeekly: [{ coins: 120, gems: 3 }], dailyBonusAt: 3, weeklyBonusAt: 3, offlineFriendly: true },
  a2: { id: "A2-L", coinScale: 1.5, gemScale: 1, deviceCurrency: false }, upg: "C",
};
const PACKAGES = [KEEP, CONS, BAL, AGG];

/** One-component variants on top of KEEP (component sweep). */
const VARIANTS: Package[] = [
  // offline AI
  { ...KEEP, id: "OFF-OWNER", label: "오프라인 AI: OWNER 후보표 1/2/4/7/11(경기마다)", off: { ...OFF_LIVE, ai: [1, 2, 4, 7, 11].map((w) => ({ complete: 4, win: w })) } },
  { ...KEEP, id: "OFF-BOTH", label: "오프라인 AI: 완료·승리 모두 차등 3/4/4/5/6 + 1/1/2/3/5", off: { ...OFF_LIVE, ai: [[3, 1], [4, 1], [4, 2], [5, 3], [6, 5]].map(([c, w]) => ({ complete: c, win: w })) } },
  { ...KEEP, id: "OFF-FWD", label: "오프라인 AI: 난이도별 일일 첫 승 0/0/5/10/15", off: { ...OFF_LIVE, firstWinDaily: [0, 0, 5, 10, 15] } },
  { ...KEEP, id: "OFF-FWE", label: "오프라인 AI: 난이도별 최초 승리(평생 1회) 0/20/50/100/200", off: { ...OFF_LIVE, firstWinEver: [0, 20, 50, 100, 200] } },
  { ...KEEP, id: "OFF-CAP15", label: "오프라인 하루 상한 10→15", off: { ...OFF_LIVE, dailyCap: 15 } },
  // daily match bonus (scope A..E)
  { ...KEEP, id: "DMB-A", label: "일일 경기 보너스 A 온라인 전용 3판 완료 15", dmb: { scope: "online", matches: 3, online: 0, offline: 0, completion: 15, members: true, guests: true } },
  { ...KEEP, id: "DMB-B", label: "B 모든 모드 동일 3판 완료 15(DP-3c15)", dmb: { scope: "all", matches: 3, online: 0, offline: 0, completion: 15, members: true, guests: true } },
  { ...KEEP, id: "DMB-C", label: "C 모드별 차등 경기당 온라인 5·오프라인 3, 5판", dmb: { scope: "all", matches: 5, online: 5, offline: 3, completion: 0, members: true, guests: true } },
  { ...KEEP, id: "DMB-D", label: "D 공용 5판 + 차등(온 5·오프 3) + 완료 15", dmb: { scope: "all", matches: 5, online: 5, offline: 3, completion: 15, members: true, guests: true } },
  { ...KEEP, id: "DMB-D4", label: "D' 공용 5판 + 차등(온 4·오프 2) + 완료 15", dmb: { scope: "all", matches: 5, online: 4, offline: 2, completion: 15, members: true, guests: true } },
  { ...KEEP, id: "DMB-E", label: "E 온라인·오프라인 별도 한도(5판·오프 3판까지)", dmb: { scope: "all", matches: 5, online: 5, offline: 3, completion: 15, offlineMax: 3, members: true, guests: true } },
  { ...KEEP, id: "DMB-D-M", label: "D, 회원만", dmb: { scope: "all", matches: 5, online: 5, offline: 3, completion: 15, members: true, guests: false } },
  { ...KEEP, id: "DMB-10", label: "공용 10판 × 3 + 완료 20", dmb: { scope: "all", matches: 10, online: 3, offline: 3, completion: 20, members: true, guests: true } },
  // quests
  { ...KEEP, id: "Q-x125", label: "퀘스트 3+3, 보상 ×1.25", quest: { ...Q_LIVE, mult: 1.25 } },
  { ...KEEP, id: "Q-OFF", label: "퀘스트 오프라인 친화 풀만(금액 동일)", quest: { ...Q_LIVE, offlineFriendly: true } },
  { ...KEEP, id: "Q-x120-OFF", label: "퀘스트 3+3, ×1.2 + 오프라인 친화", quest: { ...Q_LIVE, mult: 1.2, offlineFriendly: true } },
  { ...KEEP, id: "Q-4D", label: "일일 4개(+20), 3개 완료 시 보너스", quest: { ...Q_LIVE, extraDaily: [{ coins: 20, gems: 0 }], dailyBonusAt: 3, offlineFriendly: true } },
  { ...KEEP, id: "Q-5D4W", label: "일일 5개·주간 4개, ×1.5", quest: { ...Q_LIVE, mult: 1.5, gemMult: 1.5, extraDaily: [{ coins: 25, gems: 0 }, { coins: 30, gems: 0 }], extraWeekly: [{ coins: 120, gems: 3 }], dailyBonusAt: 4, weeklyBonusAt: 3, offlineFriendly: true } },
  // achievements budget
  { ...KEEP, id: "A2-S", label: "신규 업적 102개, 소액(현행 공식 대비 코인 ×0.5·보석 ×0.25)", a2: CONS.a2 },
  { ...KEEP, id: "A2-M", label: "신규 업적 102개, 코인 현행 공식·보석 ×0.5", a2: BAL.a2 },
  { ...KEEP, id: "A2-L", label: "신규 업적 102개, 코인 ×1.5·보석 현행 공식", a2: AGG.a2 },
];

/* ------------------------------------------------------------- new achievements (assumed set) ------------------------------------------------------------- */
// ACHIEVE-2 target 140 (38 live + 102 new). Until the ACHIEVE track publishes its list, the new set is a
// budget model: expected matches E (intermediate player) spread like the live set, by verification class.
//   any    — counted for every server-credited match (play counts, days, quests, collection): offline too
//   online — score / dice / win conditions: server-verified online matches only
//   device — offline difficulty challenges: device record, never currency (unless deviceCurrency)
//   hidden — symbolic, gems only, effectively unreachable in a year
type A2Def = { id: string; cls: "any" | "online" | "offline" | "economy" | "device"; E: number; coins: number; gems: number };
// ACHIEVE-2 final list (thread "업적 140개 규모로 확장", branch claude/project-thread-f0z6b6 @973d687,
// docs/economy/results/achieve2-design.json): rewards there are the live formula at scale 1·1, so a package
// multiplies them by its A2 scales. Progress proxy per achievement: its E (expected matches for an intermediate).
//   any     — server counters every mode feeds (matches, play days, daily/weekly quests)
//   online  — other server-verified records (scores, dice, wins, AI/friend/random): online matches only
//   offline — offline completion counts (offSolo/offLocal/offAi): offline matches, coins only
//   economy — inventory/upgrade/draw milestones: reached when coins earned ≥ E × 17.66 (the list's coins/match)
//   device  — device records, no currency
const ACH2_FILE = "docs/economy/results/achieve2-design.json";
const ANY_KEYS = new Set(["match", "days", "dailyQuests", "weeklyAll"]);
export const A2_SET: A2Def[] = (JSON.parse(readFileSync(ACH2_FILE, "utf8")).achievements as { id: string; key: string; verify: string; E: number; coins: number; gems: number }[]).map((x) => ({
  id: x.id, E: x.E, coins: x.coins, gems: x.gems,
  cls: x.verify === "device" ? "device" : x.verify === "offline" ? "offline" : x.verify === "economy" ? "economy" : ANY_KEYS.has(x.key) ? "any" : "online",
}));
const ACH2_COINS_PER_MATCH = 17.66;
const a2Reward = (a: A2Def, p: A2Policy) => {
  if ((p.gemScale === 0 && p.coinScale === 0) || a.cls === "device") return { coins: 0, gems: 0 };
  return { coins: Math.round(a.coins * p.coinScale), gems: Math.round(a.gems * p.gemScale) };
};
/* ------------------------------------------------------------- upgrade support (FX-2 §5.5) ------------------------------------------------------------- */
export const SELLABLE = ITEMS.filter((i) => !i.retired && i.tier !== "basic" && i.tier !== "special" && !i.season);
// FX-2 §5.5 options as defined by the in-match cosmetics thread (2026-11-29 14:50Z, main 7402a36).
// B epic+: bubble.gold · C rare+: + cloud/check/dots/christmas + 4 rare names · D common+: + 5 common bubbles
// E selective (FX recommendation): gold, cloud, dots, christmas — flat-colour names stay Lv.1.
const UPG_IDS: Record<Package["upg"], string[]> = {
  A: [],
  B: ["bubble.gold"],
  C: ["bubble.gold", "bubble.cloud", "bubble.check", "bubble.dots", "bubble.christmas", "nameFx.sky", "nameFx.mint", "nameFx.coral", "nameFx.violet"],
  D: ["bubble.gold", "bubble.cloud", "bubble.check", "bubble.dots", "bubble.christmas", "nameFx.sky", "nameFx.mint", "nameFx.coral", "nameFx.violet",
      "bubble.mint", "bubble.sky", "bubble.lemon", "bubble.lavender", "bubble.peach"],
  E: ["bubble.gold", "bubble.cloud", "bubble.dots", "bubble.christmas"],
};
const upgSet = (opt: Package["upg"]) => UPG_IDS[opt].map((id) => ITEMS.find((i) => i.id === id)!).filter(Boolean);
// upgrade cost of a newly upgradable item: the live tier table (coins only), as FX-2 confirmed
const newUpgradeCost = (i: ItemDef) => [...UPGRADE_COINS[i.tier as keyof typeof UPGRADE_COINS]];

/* ------------------------------------------------------------- behaviour log ------------------------------------------------------------- */
export function buildPath(persona: Persona, seed: number, idx: number, lift = 1): Path {
  const r = mulberry32(hashSeed(seed, persona.id, idx, "path"));
  const userId = `sim-${persona.id}-${idx}`;
  const winRate = Math.max(0.36, Math.min(0.64, 0.5 + 0.05 * normal(r) + (persona.tier === "beginner" ? -0.06 : persona.tier === "strong" ? 0.06 : 0)));
  const createdAt = START - persona.warmup * DAY - (persona.existing ? 30 * DAY : 0);
  let state = newEconState(userId, START - persona.warmup * DAY);
  const days: DayLog[] = [];
  const modes = Object.entries(persona.mix) as [Mode, number][];
  let warmMatches = 0, warmOnline = 0, warmDays = 0;
  for (let d = 0; d < persona.warmup + PERIOD; d++) {
    const rel = d - persona.warmup;
    const log: DayLog = { active: false, matches: [] };
    days.push(log);
    if (r() >= Math.min(1, persona.pActive(rel) * (rel >= 0 ? lift : 1))) continue;
    log.active = true;
    const n = Math.max(1, Math.round(persona.meanMatches * Math.exp(0.45 * normal(r) - 0.1)));
    const dayStart = START + rel * DAY + 10 * 3600_000;
    let t = dayStart;
    for (let k = 0; k < n; k++) {
      let u = r();
      let mode: Mode = modes[modes.length - 1][0];
      for (const [m, w] of modes) if ((u -= w) < 0) { mode = m; break; }
      if (!persona.member && (mode === "ai")) mode = "random"; // server AI is members only
      let minutes = mode === "offAi" ? 0 : MINUTES[mode as Exclude<Mode, "offAi">];
      const m: M = { mode, endedAt: 0, minutes, liveCoins: 0, liveGems: 0, liveAchCoins: 0, liveAchGems: 0, liveQuestCoins: 0, liveQuestGems: 0, countable: true, capped: false, completed: true, win: false, diff: -1, card: null, input: null, reason: "ok" };
      if (mode === "offAi" || mode === "solo" || mode === "local") {
        let diff = -1;
        if (mode === "offAi") {
          if (persona.optimizer) diff = -2; // resolved per package (argmax pay per minute)
          else {
            let v = r();
            diff = 4;
            for (let i = 0; i < 5; i++) if ((v -= DIFF_CHOICE[persona.tier][i]) < 0) { diff = i; break; }
          }
          minutes = diff >= 0 ? MINUTES.offAi[diff] : 7;
        }
        // abandoned local games (no reward, no ticket burn assumed after BUG-SEED)
        const abandoned = r() < 0.05;
        m.completed = !abandoned;
        m.diff = diff;
        m.minutes = abandoned ? minutes / 2 : minutes;
        // win draw for every difficulty from the same uniform: a policy that resolves the optimizer's difficulty later reuses it
        m.win = mode === "offAi" && diff >= 0 ? r() < LADDER[persona.tier][diff] : false;
        (m as M & { u?: number }).u = r();
        t += m.minutes * 60_000;
        m.endedAt = t;
        if (!abandoned) {
          const res = applyOffline(state, { matchId: `${d}-${k}`, mode: mode === "offAi" ? "ai" : (mode as OfflineMode), won: m.win, endedAt: t, ...(diff >= 0 ? { difficulty: diff as 0 | 1 | 2 | 3 | 4 } : {}) }, { userId });
          state = res.state;
          for (const g of res.grants) {
            if (g.kind === "achievement") [m.liveAchCoins, m.liveAchGems] = [m.liveAchCoins + g.coins, m.liveAchGems + g.gems];
            else if (g.kind === "quest" || g.kind === "quest-bonus") [m.liveQuestCoins, m.liveQuestGems] = [m.liveQuestCoins + g.coins, m.liveQuestGems + g.gems];
            // live offline match coins (OFF-O3 + daily match bonus); econ2's overlay recomputes offline coins and ignores these (econ3 uses them)
            else [m.liveCoins, m.liveGems] = [m.liveCoins + g.coins, m.liveGems + g.gems];
          }
          m.capped = res.reason === "offline-cap";
        } else m.countable = false;
      } else {
        t += minutes * 60_000;
        m.endedAt = t;
        const kind = mode as MatchKind;
        const s = sampleOnline(r, persona.tier, kind === "ai" ? Math.min(0.8, LADDER[persona.tier][2] || 0.55) : winRate);
        const f = r();
        let endReason: RewardInput["endReason"] = "completed";
        let outcome = s.outcome;
        let card = s.card;
        if (f < 0.03) [endReason, outcome] = ["resign", "loss"];
        else if (f < 0.06 && kind !== "ai") {
          [endReason, outcome] = ["left", "win"];
          const keep = 1 + Math.floor(r() * 11);
          card = Object.fromEntries(categories.slice(0, keep).map((c) => [c, s.card[c] ?? 0])) as Card;
        }
        const opponentUserId = kind === "ai" ? undefined : kind === "friend" ? `f${Math.floor(r() * 3)}` : `o${Math.floor(r() * 2000)}`;
        const input: RewardInput = { matchId: `${d}-${k}`, kind, outcome, endReason, score: s.score, card, opponentUserId, stats: s.stats, endedAt: t };
        const res = applyMatch(state, input, { userId, createdAt });
        state = res.state;
        for (const g of res.grants) {
          if (g.kind === "achievement") [m.liveAchCoins, m.liveAchGems] = [m.liveAchCoins + g.coins, m.liveAchGems + g.gems];
          else if (g.kind === "quest" || g.kind === "quest-bonus") [m.liveQuestCoins, m.liveQuestGems] = [m.liveQuestCoins + g.coins, m.liveQuestGems + g.gems];
          else [m.liveCoins, m.liveGems] = [m.liveCoins + g.coins, m.liveGems + g.gems];
        }
        // guest wallet: no new-member boost (GW-P3)
        if (!persona.member && res.position !== null && res.position <= ECONOMY.daily.fullMatches && input.endedAt < createdAt + ECONOMY.newUser.boostDays * DAY)
          m.liveCoins = Math.max(0, m.liveCoins - ECONOMY.newUser.boostPerMatch);
        m.countable = res.countable;
        m.completed = endReason === "completed";
        m.win = outcome === "win" && m.completed;
        m.capped = res.reason === "friend-cap" || res.reason === "same-opponent-cap";
        m.card = card;
        m.input = input;
        m.reason = res.reason;
      }
      log.matches.push(m);
      if (rel < 0) {
        if (m.countable) warmMatches++;
        if (m.countable && !["offAi", "solo", "local"].includes(m.mode)) warmOnline++;
      }
    }
    if (rel < 0) warmDays++;
  }
  return { days, warmMatches, warmOnline, warmDays };
}

/* ------------------------------------------------------------- policy overlay ------------------------------------------------------------- */
const OFFLINE_MODES: ReadonlySet<Mode> = new Set(["offAi", "solo", "local"]);
const pools = (period: "daily" | "weekly", diff: number) => QUESTS.filter((q) => q.period === period && q.difficulty === diff);
const ANY_QUESTS: Record<string, QuestDef[]> = {
  "daily-0": [{ id: "n.d.play2", period: "daily", difficulty: 0, label: "아무 모드 경기 2회", metric: "play", count: 2 }],
  "daily-1": [{ id: "n.d.play4", period: "daily", difficulty: 1, label: "아무 모드 경기 4회", metric: "play", count: 4 }],
  // hard slots stay online / skill quests: an offline (unprovable) path never completes every slot (abuse bound)
  "daily-2": [],
  "weekly-0": [{ id: "n.w.days5", period: "weekly", difficulty: 0, label: "5일 플레이", metric: "days", count: 5 }],
  "weekly-1": [{ id: "n.w.play25", period: "weekly", difficulty: 1, label: "아무 모드 경기 25회", metric: "play", count: 25 }],
  "weekly-2": [],
};
type Slot = { def: QuestDef; progress: number; done: boolean; coins: number; gems: number };
const creditable = (def: QuestDef, offlineShare: number) => def.metric === "play" || def.metric === "days" || offlineShare < 0.5;

export type Result = {
  coins: number[]; gems: number[]; // per period day
  bySource: Record<string, number>; gemsBySource: Record<string, number>;
  minutes: number; matches: number; activeDays: number; maxDayCoins: number;
  retroCoins: number; retroGems: number; ledgerRows: number;
  /** econ3: every grant as [period day, cumulative play minutes, coins, gems, source index] (only when TRACE.on). */
  trace?: number[][];
};
/** econ3-sim switches this on to record a per-grant timeline (play minutes vs calendar days). */
export const TRACE = { on: false, sources: [] as string[] };

export function overlay(persona: Persona, path: Path, pkg: Package, seed: number, idx: number): Result {
  const r = mulberry32(hashSeed(seed, persona.id, idx, "overlay"));
  const W = persona.warmup;
  const res: Result = { coins: new Array(PERIOD).fill(0), gems: new Array(PERIOD).fill(0), bySource: {}, gemsBySource: {}, minutes: 0, matches: 0, activeDays: 0, maxDayCoins: 0, retroCoins: 0, retroGems: 0, ledgerRows: 0 };
  if (TRACE.on) res.trace = [];
  const add = (d: number, src: string, c: number, g = 0, mins = res.minutes) => {
    if (d < 0 || (!c && !g)) return;
    if (res.trace) {
      let k = TRACE.sources.indexOf(src);
      if (k < 0) k = TRACE.sources.push(src) - 1;
      res.trace.push([d, mins, c, g, k]);
    }
    res.coins[d] += c; res.gems[d] += g;
    res.bySource[src] = (res.bySource[src] ?? 0) + c;
    res.gemsBySource[src] = (res.gemsBySource[src] ?? 0) + g;
    res.ledgerRows++;
  };
  // optimizer: the difficulty with the best expected coins per minute under this package
  const off = pkg.off;
  const optDiff = (() => {
    let best = 0, bv = -1;
    for (let i = 0; i < 5; i++) {
      const v = (off.ai[i].complete + LADDER[persona.tier][i] * off.ai[i].win + LADDER[persona.tier][i] * off.firstWinDaily[i] / 6) / MINUTES.offAi[i];
      if (v > bv) [bv, best] = [v, i];
    }
    return best;
  })();
  // C5 (members only)
  let rs: RetentionState = newRetentionState();
  // quests
  let day = -1, week = -1;
  let daily: Slot[] = [], weekly: Slot[] = [], dailyAll = false, weeklyAll = false, dailyRerolled = false, weeklyRerolled = false;
  let offlineRecent = 0, totalRecent = 0;
  // offline
  let offDay = -1, offCount = 0;
  const firstWinDayMask = new Map<number, number>();
  let firstWinEverMask = 0;
  // daily match bonus
  let dmbDay = -1, dmbCount = 0, dmbOff = 0, dmbPaid = false;
  // new achievements
  const a2Done = new Uint8Array(A2_SET.length);
  let anyM = 0, onlineM = 0, offM = 0, deviceWins = 0, playDays = 0, earned = 0;
  const pickSlot = (period: "daily" | "weekly", diff: number, coins: number, gems: number, share: number): Slot => {
    let pool = pools(period, diff);
    if (pkg.quest.offlineFriendly) pool = [...pool, ...ANY_QUESTS[`${period}-${diff}`]];
    const def = pool[Math.floor(r() * pool.length)];
    void share;
    return { def, progress: 0, done: false, coins, gems };
  };
  const qc = (x: number) => Math.round(x * pkg.quest.mult / 5) * 5;
  const qg = (x: number) => Math.round(x * pkg.quest.gemMult);
  const newDaily = (share: number) => {
    const s = [0, 1, 2].map((i) => pickSlot("daily", i, qc(ECONOMY.quests.dailyCoins[i]), qg(ECONOMY.quests.dailyGems[i]), share));
    for (const x of pkg.quest.extraDaily) s.push(pickSlot("daily", 1, x.coins, x.gems, share));
    return s;
  };
  const newWeekly = (share: number) => {
    const s = [0, 1, 2].map((i) => pickSlot("weekly", i, qc(ECONOMY.quests.weeklyCoins[i]), qg(ECONOMY.quests.weeklyGems[i]), share));
    for (const x of pkg.quest.extraWeekly) s.push(pickSlot("weekly", 1, x.coins, x.gems, share));
    return s;
  };
  const reroll = (slots: Slot[], period: "daily" | "weekly", share: number) => {
    // one re-roll of every incomplete slot the player cannot (practically) progress
    return slots.map((s, i) => {
      if (s.done) return s;
      const hard = !creditable(s.def, share) || s.def.id === "d.yacht1";
      if (!hard) return s;
      const diff = i < 3 ? i : 1;
      let pool = pools(period, diff);
      if (pkg.quest.offlineFriendly) {
        pool = [...pool, ...ANY_QUESTS[`${period}-${diff}`]];
        const ok = pool.filter((q) => creditable(q, share) && q.id !== "d.yacht1");
        if (ok.length) pool = ok; // choice-style: the replacement is one the player can progress
      }
      return { ...s, def: pool[Math.floor(r() * pool.length)], progress: 0 };
    });
  };
  const memberC5 = persona.member;
  for (let d = W; d < path.days.length; d++) {
    const pd = d - W;
    const log = path.days[d];
    if (!log.active) continue;
    res.activeDays++;
    const now = START + pd * DAY + 10 * 3600_000 - 60_000;
    if (memberC5 && APPROVED_POLICY.attendance) {
      const s = claimAttendance(rs, APPROVED_POLICY.attendance, now);
      rs = s.state;
      for (const g of s.grants) add(pd, "c5", g.coins, g.gems);
    }
    for (const m of log.matches) {
      res.matches++;
      res.minutes += m.minutes;
      const ed = economyDay(m.endedAt), ew = economyWeek(m.endedAt);
      const isOff = OFFLINE_MODES.has(m.mode);
      totalRecent = totalRecent * 0.97 + 1;
      offlineRecent = offlineRecent * 0.97 + (isOff ? 1 : 0);
      const share = offlineRecent / Math.max(1e-9, totalRecent);
      if (ed !== day) {
        if (day >= 0) {
          // the live state machine re-rolls on its own day roll-over; nothing to carry
        }
        day = ed; daily = newDaily(share); dailyAll = false; dailyRerolled = false;
      }
      if (ew !== week) { week = ew; weekly = newWeekly(share); weeklyAll = false; weeklyRerolled = false; }
      if (!dailyRerolled) { daily = reroll(daily, "daily", share); dailyRerolled = true; }
      if (!weeklyRerolled) { weekly = reroll(weekly, "weekly", share); weeklyRerolled = true; }
      /* ---- live online coins / live achievements ---- */
      if (!isOff) add(pd, "online", m.liveCoins, m.liveGems);
      add(pd, "achievement", m.liveAchCoins, m.liveAchGems);
      if (!m.countable) continue;
      /* ---- offline coins ---- */
      let offPaid = false;
      if (isOff && m.completed) {
        if (offDay !== ed) [offDay, offCount] = [ed, 0];
        if (offCount < off.dailyCap) {
          offCount++;
          offPaid = true;
          let c = 0;
          const diff = m.diff === -2 ? optDiff : m.diff;
          const win = m.mode === "offAi" ? (m.diff === -2 ? ((m as M & { u?: number }).u ?? 1) < LADDER[persona.tier][diff] : m.win) : false;
          if (m.mode === "offAi") {
            c = off.ai[diff].complete + (win ? off.ai[diff].win : 0);
            if (win) {
              const mask = firstWinDayMask.get(ed) ?? 0;
              if (!(mask & (1 << diff)) && off.firstWinDaily[diff]) { firstWinDayMask.set(ed, mask | (1 << diff)); add(pd, "offFirstWin", off.firstWinDaily[diff]); }
              if (!(firstWinEverMask & (1 << diff)) && off.firstWinEver[diff]) { firstWinEverMask |= 1 << diff; add(pd, "offFirstEver", off.firstWinEver[diff]); }
              if (diff >= 3) deviceWins++;
            }
          } else c = m.mode === "solo" ? off.solo : off.local;
          add(pd, "offline", c);
        }
      }
      if (isOff && !offPaid) continue; // over the offline cap: no ticket credit beyond the cap (assumption: quests still need a credited match)
      /* ---- C5 activity / weekly streak (members, online only — OFF-O2 §4.5) ---- */
      if (memberC5 && !isOff && m.input) {
        const elig = dailyPlayEligible(m.input, { countable: m.countable, reason: m.reason });
        if (APPROVED_POLICY.activity && elig) { const s = markActiveDay(rs, APPROVED_POLICY.activity, m.endedAt); rs = s.state; for (const g of s.grants) add(pd, "c5", g.coins, g.gems); }
        if (APPROVED_POLICY.weeklyStreak) { const s = applyWeeklyStreak(rs, APPROVED_POLICY.weeklyStreak, m.input); rs = s.state; for (const g of s.grants) add(pd, "c5", g.coins, g.gems); }
      }
      /* ---- quests ---- */
      const newDay = playDays === 0 || (m === log.matches.find((x) => x.countable));
      if (newDay) playDays++;
      const gain = (def: QuestDef) => {
        if (def.metric === "play") return 1;
        if (def.metric === "days") return newDay ? 1 : 0;
        if (isOff) return 0;
        if (def.metric === "win") return m.win ? 1 : 0;
        return (m.card?.[def.metric as Category] ?? 0) > 0 ? 1 : 0;
      };
      const step = (slots: Slot[], period: string) => slots.map((s) => {
        if (s.done) return s;
        const p = Math.min(s.def.count, s.progress + gain(s.def));
        const done = p >= s.def.count;
        if (done) add(pd, "quest", s.coins, s.gems);
        return { ...s, progress: p, done };
      });
      daily = step(daily, "daily");
      weekly = step(weekly, "weekly");
      const dDone = daily.filter((s) => s.done).length, wDone = weekly.filter((s) => s.done).length;
      if (!dailyAll && dDone >= (pkg.quest.dailyBonusAt ?? daily.length)) { dailyAll = true; add(pd, "questBonus", qc(ECONOMY.quests.dailyAllBonus.coins), qg(ECONOMY.quests.dailyAllBonus.gems)); }
      if (!weeklyAll && wDone >= (pkg.quest.weeklyBonusAt ?? weekly.length)) { weeklyAll = true; add(pd, "questBonus", qc(ECONOMY.quests.weeklyAllBonus.coins), qg(ECONOMY.quests.weeklyAllBonus.gems)); }
      /* ---- daily match bonus ---- */
      const dmb = pkg.dmb;
      if (dmb && m.completed && !m.capped && (persona.member ? dmb.members : dmb.guests) && (dmb.scope === "all" || !isOff)) {
        if (dmbDay !== ed) [dmbDay, dmbCount, dmbOff, dmbPaid] = [ed, 0, 0, false];
        const offOk = !isOff || dmb.offlineMax === undefined || dmbOff < dmb.offlineMax;
        if (dmbCount < dmb.matches && offOk) {
          dmbCount++;
          if (isOff) dmbOff++;
          add(pd, "dailyBonus", isOff ? dmb.offline : dmb.online);
          if (dmbCount === dmb.matches && !dmbPaid && dmb.completion) { dmbPaid = true; add(pd, "dailyBonus", dmb.completion); }
        }
      }
      /* ---- new achievements ---- */
      anyM++;
      if (!isOff) onlineM++; else offM++;
    }
    if (pkg.a2.gemScale > 0 || pkg.a2.coinScale > 0) {
      // existing members: retroactive unlocks from their verifiable history on the first day (paid once)
      const retro = pd === 0 || (pd > 0 && res.activeDays === 1);
      for (let i = 0; i < A2_SET.length; i++) {
        if (a2Done[i]) continue;
        const a = A2_SET[i];
        const warmAny = retro ? path.warmMatches : 0, warmOn = retro ? path.warmOnline : 0;
        const have = a.cls === "any" ? anyM + warmAny : a.cls === "online" ? onlineM + warmOn : a.cls === "offline" ? offM
          : a.cls === "economy" ? (earned + res.coins[pd]) / ACH2_COINS_PER_MATCH + warmAny : 0;
        if (have >= a.E) {
          a2Done[i] = 1;
          const w = a2Reward(a, pkg.a2);
          if (retro && (a.cls === "any" || a.cls === "economy" ? warmAny : a.cls === "online" ? warmOn : 0) >= a.E) { res.retroCoins += w.coins; res.retroGems += w.gems; }
          add(pd, "achievement2", w.coins, w.gems);
        }
      }
      if (retro) { anyM += path.warmMatches; onlineM += path.warmOnline; }
    }
    res.maxDayCoins = Math.max(res.maxDayCoins, res.coins[pd]);
    earned += res.coins[pd];
  }
  // welcome (members only, new accounts): granted by the live store at first economy use
  if (persona.member && !persona.existing) {
    const first = path.days.findIndex((l, i) => i >= W && l.active);
    if (first >= 0) add(first - W, "welcome", ECONOMY.newUser.coins, ECONOMY.newUser.gems, 0);
  }
  return res;
}

/* ------------------------------------------------------------- spending ------------------------------------------------------------- */
export const POOL: Record<DrawTier, ItemDef[]> = Object.fromEntries((["common", "rare", "epic", "legendary", "mythic"] as const).map((t) => [t, drawItems("standard", t)])) as Record<DrawTier, ItemDef[]>;
const TIER_W: Record<string, number> = { common: 4, rare: 3, epic: 2, legendary: 1, mythic: 0.5 };
function wishlist(seed: number, idx: number, persona: string): ItemDef[] {
  const r = mulberry32(hashSeed(seed, persona, idx, "wish"));
  const left = [...SELLABLE];
  const out: ItemDef[] = [];
  while (out.length < 25) {
    const tot = left.reduce((a, i) => a + TIER_W[i.tier], 0);
    let u = r() * tot, k = 0;
    while ((u -= TIER_W[left[k].tier]) > 0) k++;
    out.push(left.splice(k, 1)[0]);
  }
  return out;
}
type Spend = { balance: number; gemBalance: number; items: number; draws: number; upgrades: number; spentBuy: number; spentDraw: number; spentUpgrade: number; spentNewUpg: number };
/** buyer: buys the next wished item when affordable (gems first); drawer: also draws once a day above 600 coins; upgrader: upgrades one owned item a day above 200. */
function spend(res: Result, wish: ItemDef[], type: "buyer" | "drawer" | "upgrader", upg: Package["upg"], seed: number, idx: number) {
  const r = mulberry32(hashSeed(seed, idx, "draw2"));
  const newUp = new Set(upgSet(upg).map((i) => i.id));
  const s: Spend = { balance: 0, gemBalance: 0, items: 0, draws: 0, upgrades: 0, spentBuy: 0, spentDraw: 0, spentUpgrade: 0, spentNewUpg: 0 };
  const owned = new Map<string, number>();
  const snaps: Record<number, Spend> = {};
  for (let d = 0; d < PERIOD; d++) {
    s.balance += res.coins[d];
    s.gemBalance += res.gems[d];
    if (res.coins[d] || res.gems[d]) {
      for (;;) {
        const t = wish.find((i) => !owned.has(i.id));
        if (!t) break;
        const pg = priceOf(t, "gems"), pc = priceOf(t, "coins");
        if (pg !== null && s.gemBalance >= pg) s.gemBalance -= pg;
        else if (pc !== null && s.balance >= pc) [s.balance, s.spentBuy] = [s.balance - pc, s.spentBuy + pc];
        else break;
        owned.set(t.id, 1);
        s.items++;
      }
      if (type === "drawer" && s.balance >= 600) {
        const hand = drawHand(Array.from({ length: 5 }, () => 1 + Math.floor(r() * 6)));
        const pool = POOL[HANDS[hand].tier];
        const it = pool[Math.floor(r() * pool.length)];
        s.balance -= DRAW_COST; s.spentDraw += DRAW_COST; s.draws++;
        if (owned.has(it.id)) s.balance += DUPLICATE_COINS; else { owned.set(it.id, 1); s.items++; }
      }
      if (type === "upgrader") {
        for (const [id, lv] of owned) {
          if (lv >= 3) continue;
          const it = SELLABLE.find((i) => i.id === id)!;
          const cost = newUp.has(id) ? newUpgradeCost(it)[lv - 1] : upgradeCost(it, lv);
          if (cost !== null && cost !== undefined && s.balance >= cost + 200) {
            s.balance -= cost; owned.set(id, lv + 1); s.upgrades++; s.spentUpgrade += cost;
            if (newUp.has(id)) s.spentNewUpg += cost;
            break;
          }
        }
      }
    }
    if ((CHECKPOINTS as readonly number[]).includes(d + 1)) snaps[d + 1] = { ...s };
  }
  return snaps;
}

/* ------------------------------------------------------------- run ------------------------------------------------------------- */
if (process.argv[1]?.endsWith("econ2-sim.ts")) main();
function main() {
const seeds = SEEDSET === "dev" ? [6101, 6102, 6103] : SEEDSET === "eval" ? [6201, 6202, 6203] : [6101, 6102, 6103, 6201, 6202, 6203];
const RUNS = [...PACKAGES, ...VARIANTS];
const TIER_PRICE = [300, 1000, 3000, 10000, 25000];
type Row = {
  coins: Record<number, number[]>; gems: Record<number, number[]>; perHour: number[]; gemsPerHour: number[]; perActiveDay: number[]; maxDay: number[];
  reach: number[][]; // days until cumulative coins reach each tier price (366 = not within a year)
  balance90: number[]; balance365: number[]; items365: number[]; draws365: number[]; upgrades365: number[]; spentNewUpg365: number[];
  bySource: Record<string, number>; gemsBySource: Record<string, number>; retroCoins: number[]; retroGems: number[]; rows: number[]; matches: number[];
};
const blank = (): Row => ({ coins: Object.fromEntries(CHECKPOINTS.map((c) => [c, []])), gems: Object.fromEntries(CHECKPOINTS.map((c) => [c, []])), perHour: [], gemsPerHour: [], perActiveDay: [], maxDay: [], reach: TIER_PRICE.map(() => []), balance90: [], balance365: [], items365: [], draws365: [], upgrades365: [], spentNewUpg365: [], bySource: {}, gemsBySource: {}, retroCoins: [], retroGems: [], rows: [], matches: [] });
const acc: Record<string, Record<string, Record<string, Row>>> = {}; // seedset → persona → run
const calibration: Record<string, { liveQuest: number; simQuest: number }> = {};
const t0 = Date.now();
for (const seedSet of ["dev", "eval"] as const) {
  const ss = seeds.filter((s) => (seedSet === "dev" ? s < 6200 : s > 6200));
  if (!ss.length) continue;
  acc[seedSet] = {};
  for (const persona of PERSONAS) {
    const pr = (acc[seedSet][persona.id] = Object.fromEntries(RUNS.map((p) => [p.id, blank()])));
    for (const seed of ss) for (let i = 0; i < USERS; i++) {
      const path = buildPath(persona, seed, i);
      const wish = wishlist(seed, i, persona.id);
      const type = (["buyer", "buyer", "drawer", "upgrader"] as const)[i % 4];
      let liveQ = 0;
      for (let d = persona.warmup; d < path.days.length; d++) for (const m of path.days[d].matches) liveQ += m.liveQuestCoins;
      for (const pkg of RUNS) {
        const res = overlay(persona, path, pkg, seed, i);
        const row = pr[pkg.id];
        if (pkg.id === "KEEP") {
          const c = (calibration[persona.id] ??= { liveQuest: 0, simQuest: 0 });
          c.liveQuest += liveQ; c.simQuest += (res.bySource.quest ?? 0) + (res.bySource.questBonus ?? 0);
        }
        let cum = 0, cumG = 0;
        const reach = TIER_PRICE.map(() => 366);
        for (let d = 0; d < PERIOD; d++) {
          cum += res.coins[d]; cumG += res.gems[d];
          for (let k = 0; k < TIER_PRICE.length; k++) if (reach[k] === 366 && cum >= TIER_PRICE[k]) reach[k] = d + 1;
          if ((CHECKPOINTS as readonly number[]).includes(d + 1)) { row.coins[d + 1].push(cum); row.gems[d + 1].push(cumG); }
        }
        reach.forEach((v, k) => row.reach[k].push(v));
        row.perHour.push(res.minutes ? cum / (res.minutes / 60) : 0);
        row.gemsPerHour.push(res.minutes ? cumG / (res.minutes / 60) : 0);
        row.perActiveDay.push(res.activeDays ? cum / res.activeDays : 0);
        row.maxDay.push(res.maxDayCoins);
        row.retroCoins.push(res.retroCoins); row.retroGems.push(res.retroGems);
        row.rows.push(res.activeDays ? res.ledgerRows / res.activeDays : 0);
        row.matches.push(res.matches);
        for (const [k, v] of Object.entries(res.bySource)) row.bySource[k] = (row.bySource[k] ?? 0) + v;
        for (const [k, v] of Object.entries(res.gemsBySource)) row.gemsBySource[k] = (row.gemsBySource[k] ?? 0) + v;
        if (PACKAGES.includes(pkg)) {
          const sp = spend(res, wish, type, pkg.upg, seed, i);
          row.balance90.push(sp[90].balance); row.balance365.push(sp[365].balance); row.items365.push(sp[365].items);
          if (type === "drawer") row.draws365.push(sp[365].draws);
          if (type === "upgrader") { row.upgrades365.push(sp[365].upgrades); row.spentNewUpg365.push(sp[365].spentNewUpg); }
        }
      }
    }
    console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${seedSet} ${persona.id}`);
  }
}

/* ------------------------------------------------------------- summaries ------------------------------------------------------------- */
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const ci = (xs: number[]) => { const m = mean(xs); const sd = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1)); const h = 1.96 * sd / Math.sqrt(Math.max(1, xs.length)); return [m - h, m + h]; };
const S = (xs: number[]) => ({ mean: mean(xs), p10: q(xs, 0.1), p50: q(xs, 0.5), p90: q(xs, 0.9), ci95: ci(xs) });
const r3 = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(4)) : x);
const round = (o: unknown): unknown => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === "number" && !Number.isInteger(v) ? r3(v) : v)));

const out: Record<string, unknown> = {
  generatedBy: "scripts/economy/econ2-sim.ts", usersPerPersonaPerSeed: USERS, seeds: { dev: seeds.filter((s) => s < 6200), eval: seeds.filter((s) => s > 6200) },
  ladder: Object.fromEntries((Object.keys(LADDER) as Tier[]).map((t) => [t, Object.fromEntries(DIFF_LABEL.map((l, i) => [l, LADDER[t][i]]))])),
  personas: PERSONAS.map((p) => ({ id: p.id, label: p.label, member: p.member, tier: p.tier, meanMatches: p.meanMatches, mix: p.mix, weight: p.weight })),
  packages: PACKAGES, variants: VARIANTS.map((v) => ({ id: v.id, label: v.label })),
  a2: { count: A2_SET.length, byClass: A2_SET.reduce((a, x) => ({ ...a, [x.cls]: (a[x.cls] ?? 0) + 1 }), {} as Record<string, number>), budget: Object.fromEntries([A2_NONE, CONS.a2, BAL.a2, AGG.a2].map((p) => [p.id, A2_SET.reduce((s, a) => { const w = a2Reward(a, p); return { coins: s.coins + w.coins, gems: s.gems + w.gems }; }, { coins: 0, gems: 0 })])) },
  upgrade: Object.fromEntries((["A", "B", "C", "D", "E"] as const).map((o) => [o, { items: upgSet(o).map((i) => `${i.id}(${i.tier})`), sinkCoins: upgSet(o).reduce((s, i) => s + newUpgradeCost(i)[0] + newUpgradeCost(i)[1], 0) }])),
  calibration: Object.fromEntries(Object.entries(calibration).map(([k, v]) => [k, { ...v, ratio: v.simQuest / Math.max(1, v.liveQuest) }])),
};
const summary: Record<string, unknown> = {};
for (const [ss, byP] of Object.entries(acc)) {
  const sp: Record<string, unknown> = {};
  for (const [pid, byRun] of Object.entries(byP)) {
    const rr: Record<string, unknown> = {};
    for (const [run, row] of Object.entries(byRun)) {
      const n = row.matches.length;
      rr[run] = {
        coins: Object.fromEntries(CHECKPOINTS.map((c) => [c, S(row.coins[c])])), gems: Object.fromEntries(CHECKPOINTS.map((c) => [c, S(row.gems[c])])),
        perHour: S(row.perHour), gemsPerHour: S(row.gemsPerHour), perActiveDay: S(row.perActiveDay), maxDay: { p50: q(row.maxDay, 0.5), max: Math.max(...row.maxDay) },
        reachDays: Object.fromEntries(TIER_PRICE.map((p, k) => [p, { p50: q(row.reach[k], 0.5), p90: q(row.reach[k], 0.9), within365: row.reach[k].filter((x) => x <= 365).length / n }])),
        spending: row.balance365.length ? { balance90: S(row.balance90), balance365: S(row.balance365), items365: S(row.items365), draws365: S(row.draws365), upgrades365: S(row.upgrades365), newUpgradeSpend365: S(row.spentNewUpg365) } : undefined,
        bySourcePerUserYear: Object.fromEntries(Object.entries(row.bySource).map(([k, v]) => [k, v / n])),
        gemsBySourcePerUserYear: Object.fromEntries(Object.entries(row.gemsBySource).map(([k, v]) => [k, v / n])),
        retro: { coins: mean(row.retroCoins), gems: mean(row.retroGems) }, ledgerRowsPerActiveDay: mean(row.rows),
      };
    }
    sp[pid] = rr;
  }
  summary[ss] = sp;
}
out.summary = summary;
// population view: weighted by persona weights (assumption), coins per average user-year and change vs KEEP
const popView: Record<string, unknown> = {};
for (const [ss, byP] of Object.entries(acc)) {
  const v: Record<string, unknown> = {};
  const tot = (run: string, cp: number, key: "coins" | "gems") => PERSONAS.filter((p) => p.weight > 0).reduce((s, p) => s + p.weight * mean(byP[p.id][run][key][cp]), 0);
  for (const run of RUNS.map((x) => x.id)) {
    v[run] = Object.fromEntries(CHECKPOINTS.map((cp) => [cp, { coins: tot(run, cp, "coins"), gems: tot(run, cp, "gems"), coinsVsKeep: tot(run, cp, "coins") / tot("KEEP", cp, "coins") - 1, gemsVsKeep: tot(run, cp, "gems") / tot("KEEP", cp, "gems") - 1 }]));
  }
  popView[ss] = v;
}
out.population = popView;
// Upper bounds per account and day (analytic, every claim forged where the server cannot check it)
const questMaxDay = (pkg: Package) => {
  const d = [0, 1, 2].reduce((a, i) => a + Math.round(ECONOMY.quests.dailyCoins[i] * pkg.quest.mult / 5) * 5, 0) + pkg.quest.extraDaily.reduce((a, x) => a + x.coins, 0) + Math.round(ECONOMY.quests.dailyAllBonus.coins * pkg.quest.mult / 5) * 5;
  const w = [0, 1, 2].reduce((a, i) => a + Math.round(ECONOMY.quests.weeklyCoins[i] * pkg.quest.mult / 5) * 5, 0) + pkg.quest.extraWeekly.reduce((a, x) => a + x.coins, 0) + Math.round(ECONOMY.quests.weeklyAllBonus.coins * pkg.quest.mult / 5) * 5;
  return { daily: d, weeklyPerDay: w / 7 };
};
out.abuse = Object.fromEntries([...PACKAGES, ...VARIANTS].map((pkg) => {
  const qm = questMaxDay(pkg);
  const offForged = pkg.off.dailyCap * (pkg.off.ai[4].complete + pkg.off.ai[4].win) + pkg.off.firstWinDaily.reduce((a, b) => a + b, 0);
  const offHonestMax = pkg.off.dailyCap * Math.max(...pkg.off.ai.map((x) => x.complete));
  const dmbOff = pkg.dmb && pkg.dmb.scope === "all" ? Math.min(pkg.dmb.matches, pkg.dmb.offlineMax ?? 99) * pkg.dmb.offline + (pkg.dmb.offlineMax === undefined || pkg.dmb.offlineMax >= pkg.dmb.matches ? pkg.dmb.completion : 0) : 0;
  const dmbOn = pkg.dmb ? pkg.dmb.matches * pkg.dmb.online + pkg.dmb.completion : 0;
  // script guest wallet: offline only. Creditable = play/days quests: easy + normal slots and the extra slots
  // (offline-friendly pools), never the hard slot; the all-done bonus only when bonusAt ≤ creditable slots.
  const credD = pkg.quest.offlineFriendly ? 2 + pkg.quest.extraDaily.length : 1.5, credW = pkg.quest.offlineFriendly ? 2 + pkg.quest.extraWeekly.length : 1.5;
  const qd = [0, 1].reduce((a, i) => a + Math.round(ECONOMY.quests.dailyCoins[i] * pkg.quest.mult / 5) * 5, 0) * (pkg.quest.offlineFriendly ? 1 : 0.75) + pkg.quest.extraDaily.reduce((a, x) => a + x.coins, 0) + ((pkg.quest.dailyBonusAt ?? 3 + pkg.quest.extraDaily.length) <= credD ? Math.round(ECONOMY.quests.dailyAllBonus.coins * pkg.quest.mult / 5) * 5 : 0);
  const qw = ([0, 1].reduce((a, i) => a + Math.round(ECONOMY.quests.weeklyCoins[i] * pkg.quest.mult / 5) * 5, 0) * (pkg.quest.offlineFriendly ? 1 : 0.75) + pkg.quest.extraWeekly.reduce((a, x) => a + x.coins, 0) + ((pkg.quest.weeklyBonusAt ?? 3 + pkg.quest.extraWeekly.length) <= credW ? Math.round(ECONOMY.quests.weeklyAllBonus.coins * pkg.quest.mult / 5) * 5 : 0)) / 7;
  const questScript = qd + qw;
  const scriptWallet = offForged + dmbOff + questScript;
  // online bot member: 30 server-verified random matches a day at 50% (live caps), all quests, DMB, C5 attendance ≈ 21/day
  const onlineBot = 10 * (10 + 1.5) + 20 * 3 + qm.daily + qm.weeklyPerDay + dmbOn + 150 / 7;
  return [pkg.id, { offlineForgedPerDay: offForged, offlineNoWinPerDay: offHonestMax, scriptGuestWalletPerDay: scriptWallet, scriptGuestWallet30d: scriptWallet * 30, onlineBotMemberPerDay: onlineBot, firstWinEverOnce: pkg.off.firstWinEver.reduce((a, b) => a + b, 0) }];
}));
mkdirSync("docs/economy/results", { recursive: true });
writeFileSync(OUT, JSON.stringify(round(out), null, 1) + "\n");
console.log(`wrote ${OUT} in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
