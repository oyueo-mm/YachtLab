/**
 * ECONOMY-3 · DRAW-2 · ECON-SIM (MASTER-ROADMAP §3, NEXT-3 §2) — research only. Nothing here grants,
 * charges or changes a live value. The live economy (M3i-W30@3 = BAL, OFF-O3@1, C5-CORE, draw 250/25) is
 * the baseline ("CURRENT" and "BAL" are the same policy since the 2026-11-30 Worker release).
 *
 *   npx tsx scripts/economy/econ3-sim.ts [--users 60] [--seeds dev|eval|both] [--out docs/economy/results/econ3.json]
 *
 * Reuse: behaviour logs and the BAL reward overlay come from scripts/economy/econ2-sim.ts (live `applyMatch`,
 * `applyOffline`, C5-CORE, quest pools, ACHIEVE-2 budget). This script adds
 *  - a fine time grid: cumulative PLAY minutes (1…600) and CALENDAR days since sign-up (1…365), kept apart;
 *  - 17 §2.8 personas (new accounts unless marked) plus existing-account references;
 *  - earn-side candidates on top of BAL (score-linked match coins, light-user support, start support);
 *  - spend-side candidates (tier prices, upgrade ratios, draw cost/refund) and goal-based spenders that
 *    report the day a wanted item is actually bought after earlier spending (not just "earned ≥ price");
 *  - the draw economy on the real standard pool (exact tier odds from the 7,776 dice outcomes), gem role
 *    numbers, and per-hour honest-vs-abuse comparisons.
 * Assumptions (persona activity, mode mix, wants, spending order, match minutes) are not live data. Behaviour
 * is fixed across policies: no engagement response, no claim that a policy raises retention or satisfaction.
 * Seeds: development 6301..6303 (candidates were shaped on these), evaluation 6401..6403 (reported).
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { hashSeed, mulberry32, normal, type Rng } from "../../src/economy/rng";
import { ITEMS, priceOf, upgradeCost, type ItemDef } from "../../src/economy/live/catalog";
import { TIER_PRICES } from "../../src/economy/live/config";
import { ECONOMY } from "../../src/economy/live/config";
import { DRAW_COST, HANDS, drawHand, drawItems, type DrawTier } from "../../src/economy/live/draw";
/** The flat duplicate refund of the study baseline (M3i-W30@3; @4 pays by tier, D-566). */
const DUPLICATE_COINS = 25;
import { COLLECTIONS, collectionItems } from "../../src/economy/live/collections";
import { APPROVED_POLICY, applyWeeklyStreak, claimAttendance, dailyPlayEligible, markActiveDay, newRetentionState } from "../../src/economy/retention/policy";
import { DAY, PERIOD, P, PERSONAS, START, TRACE, buildPath, mirror, type M, type Path, type Persona, type Tier } from "./econ2-sim";

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : d;
};
const USERS = Number(arg("users", "60"));
const SEEDSET = arg("seeds", "both");
const OUT = arg("out", "docs/economy/results/econ3.json");

/* ------------------------------------------------------------------ personas (§2.8) ------------------------------------------------------------------ */
const NEW_MIX = { random: 0.4, offAi: 0.4, solo: 0.1, ai: 0.1 } as const;
const always = (x: number) => () => x;
const dow = (d: number) => ((d % 7) + 7) % 7; // START is a Monday: 5 = Sat, 6 = Sun
const N = (id: string, label: string, pActive: (d: number) => number, meanMatches: number, tier: Tier, mix: Persona["mix"] = NEW_MIX, weight = 0) =>
  P({ id, label, member: true, existing: false, warmup: 0, tier, pActive, meanMatches, mix, weight });
const ref = (id: string) => ({ ...PERSONAS.find((p) => p.id === id)!, id: `${id}_old`, label: PERSONAS.find((p) => p.id === id)!.label + " · 기존 계정" });
// weights: an assumed NEW-USER cohort (sums to 1 over weighted rows); research view only.
const PERSONAS3: Persona[] = [
  N("trial", "첫 경기만 체험", (d) => (d === 0 ? 1 : 0), 1, "beginner", NEW_MIX, 0.2),
  N("m5", "하루 5분(1판, 주 4일)", always(0.6), 1, "beginner", NEW_MIX, 0.1),
  N("m10", "하루 10분(1~2판)", always(0.7), 1.3, "beginner", NEW_MIX, 0.1),
  N("m15", "하루 15분(2판)", always(0.7), 2, "casual", NEW_MIX, 0.1),
  N("m20", "하루 20분(2~3판)", always(0.75), 2.5, "casual", NEW_MIX, 0.08),
  N("m30", "하루 30분(3~4판)", always(0.75), 3.5, "casual", NEW_MIX, 0.08),
  N("m45", "하루 45분(5판)", always(0.8), 5, "casual", NEW_MIX, 0.05),
  N("m60", "하루 1시간(7판)", always(0.85), 7, "intermediate", { random: 0.5, offAi: 0.3, solo: 0.1, ai: 0.1 }, 0.04),
  N("m120", "하루 2시간(14판)", always(0.9), 14, "intermediate", { random: 0.55, offAi: 0.25, friend: 0.1, ai: 0.1 }, 0.02),
  N("m240", "하루 4시간 이상(28판)", always(0.95), 28, "strong", { random: 0.6, offAi: 0.2, friend: 0.1, ai: 0.1 }, 0.01),
  N("w1", "주 1회(토요일 5판)", (d) => (dow(d) === 5 ? 0.9 : 0), 5, "casual", NEW_MIX, 0.05),
  N("w2", "주 2회(수·토 4판)", (d) => (dow(d) === 2 || dow(d) === 5 ? 0.85 : 0), 4, "casual", NEW_MIX, 0.04),
  N("weekend", "주말만(토·일 6판)", (d) => (dow(d) >= 5 ? 0.9 : 0), 6, "casual", NEW_MIX, 0.04),
  N("friendN", "친구 대전 중심", always(0.6), 4, "casual", { friend: 0.8, random: 0.2 }, 0.03),
  N("offN", "오프라인 중심(AI·1인·로컬)", always(0.75), 4, "casual", { offAi: 0.6, solo: 0.3, local: 0.1 }, 0.03),
  { ...PERSONAS.find((p) => p.id === "guest")!, label: "비회원(게스트 지갑)", weight: 0.03 },
  { ...PERSONAS.find((p) => p.id === "returning")!, label: "장기 미접속 후 복귀(기존 계정)", weight: 0 },
  ref("t15"),
  ref("t60"),
];

/* ------------------------------------------------------------------ time grid (§2.7) ------------------------------------------------------------------ */
const MINUTES_GRID = [1, 5, 10, 15, 30, 60, 120, 180, 300, 600] as const;
const DAYS_GRID = [1, 2, 3, 5, 7, 10, 14, 21, 28, 30, 42, 56, 60, 90, 120, 180, 270, 365] as const;

/* ------------------------------------------------------------------ earn-side candidates ------------------------------------------------------------------ */
export type ScoreRule = { id: string; label: string; online: (s: number, win: boolean, kind: string, draw?: boolean) => number; base: Record<string, number> };
// Returns the COMPLETION+WIN coins of a full-reward match under the rule; the delta against BAL is applied.
/** Per-match coins of the study baseline M3i-W30@3 (frozen: the live table changed with @4, D-563). */
export const BAL3_MATCH = { random: { complete: 10, win: 3, draw: 2 }, friend: { complete: 10, win: 0, draw: 0 }, ai: { complete: 7, win: 2, draw: 0 } } as const;
export const BAL_MATCH = (kind: string, win: boolean, draw: boolean) => {
  const m = BAL3_MATCH[kind as keyof typeof BAL3_MATCH];
  return m.complete + (win ? m.win : draw ? m.draw : 0);
};
export const SCORE_RULES: ScoreRule[] = [
  { id: "SC0", label: "현행 고정(완료 10·승리 3)", base: {}, online: (_s, w, k) => BAL_MATCH(k, w, false) },
  { id: "SC-PROP", label: "점수 정비례(점수/15, 승리 +3)", base: {}, online: (s, w, k) => Math.round(s / 15) + (w ? BAL3_MATCH[k as "random"].win : 0) },
  { id: "SC-LIN", label: "현행 + (점수−100)/20, 최대 +8", base: {}, online: (s, w, k) => BAL_MATCH(k, w, false) + Math.min(8, Math.floor(Math.max(0, s - 100) / 20)) },
  { id: "SC-STEP", label: "현행 + 구간형(120·160·200·240점 → +2·4·6·8)", base: {}, online: (s, w, k) => BAL_MATCH(k, w, false) + (s >= 240 ? 8 : s >= 200 ? 6 : s >= 160 ? 4 : s >= 120 ? 2 : 0) },
  { id: "SC-SQRT", label: "현행 + 0.8·√(점수−90), 최대 +10(체감형)", base: {}, online: (s, w, k) => BAL_MATCH(k, w, false) + Math.min(10, Math.round(0.8 * Math.sqrt(Math.max(0, s - 90)))) },
  { id: "SC-MIX12", label: "완료 4 + 점수 20점당 1(최대 12) + 승리 3", base: {}, online: (s, w, k, d) => (BAL_MATCH(k, false, false) - 6) + Math.min(12, Math.floor(s / 20)) + (w ? BAL3_MATCH[k as "random"].win : d ? BAL3_MATCH[k as "random"].draw : 0) },
  { id: "SC-MIX10", label: "완료 5 + 점수 25점당 1(최대 10) + 승리 3", base: {}, online: (s, w, k) => (BAL_MATCH(k, false, false) - 5) + Math.min(10, Math.floor(s / 25)) + (w ? BAL3_MATCH[k as "random"].win : 0) },
];
/** DMB amounts by position 1..5 (BAL = flat 4 online / 2 offline, +15 at the 5th). */
export type Dmb = { on: number[]; off: number[]; completionOn: number; completionOff: number };
export const DMB_BAL: Dmb = { on: [4, 4, 4, 4, 4], off: [2, 2, 2, 2, 2], completionOn: 15, completionOff: 15 };
export const DMB_FRONT: Dmb = { on: [12, 8, 6, 4, 2], off: [6, 4, 3, 2, 1], completionOn: 5, completionOff: 10 };
export type Earn = { id: string; label: string; score: string; dmb: Dmb; rest: number; restMaxDays: number; welcomeExtra: number; milestones: number[]; starter: boolean };
export const E_BAL: Earn = { id: "BAL", label: "현행(BAL)", score: "SC0", dmb: DMB_BAL, rest: 0, restMaxDays: 0, welcomeExtra: 0, milestones: [], starter: false };
export const EARNS: Earn[] = [
  E_BAL,
  ...SCORE_RULES.filter((r) => r.id !== "SC0").map((r) => ({ ...E_BAL, id: r.id, label: r.label, score: r.id })),
  { ...E_BAL, id: "L-FRONT", label: "일일 경기 보너스 앞당김(온 12·8·6·4·2 +5 / 오프 6·4·3·2·1 +10)", dmb: DMB_FRONT },
  { ...E_BAL, id: "L-REST", label: "휴식 보너스: 쉰 날 1일당 15(최대 2일), 다음 첫 보상 경기에", rest: 15, restMaxDays: 2 },
  { ...E_BAL, id: "S-WELCOME", label: "가입 보상 200→500코인", welcomeExtra: 300 },
  { ...E_BAL, id: "S-MILE", label: "첫 1·2·3번째 보상 경기 +50(평생 1회)", milestones: [50, 50, 50] },
  { ...E_BAL, id: "S-PICK", label: "시작 상품 선택권(고급 이하 주사위·보드 1개)", starter: true },
  // packages (NEXT-3 §2.14)
  { ...E_BAL, id: "BAL-SCORE", label: "점수 연동(SC-MIX12)", score: "SC-MIX12" },
  { ...E_BAL, id: "BAL-LIGHT", label: "라이트(앞당김 + 휴식 보너스)", dmb: DMB_FRONT, rest: 15, restMaxDays: 2 },
  { ...E_BAL, id: "BAL-START", label: "시작 지원(가입 500 + 첫 3판 50 + 선택권)", welcomeExtra: 300, milestones: [50, 50, 50], starter: true },
  { ...E_BAL, id: "BAL-START-LIGHT", label: "가격 유지 + 라이트 + 시작 지원(대안 2)", dmb: DMB_FRONT, rest: 15, restMaxDays: 2, welcomeExtra: 300, milestones: [50, 50, 50], starter: true },
  { ...E_BAL, id: "BAL-HYBRID", label: "복합(점수 SC-MIX12 + 라이트 + 시작 지원)", score: "SC-MIX12", dmb: DMB_FRONT, rest: 15, restMaxDays: 2, welcomeExtra: 300, milestones: [50, 50, 50], starter: true },
];

/* ------------------------------------------------------------------ spend-side candidates ------------------------------------------------------------------ */
type TierId = "common" | "rare" | "epic" | "legendary" | "mythic";
const TIERS: TierId[] = ["common", "rare", "epic", "legendary", "mythic"];
export type PriceTable = { id: string; label: string; coins: Record<TierId, number> };
export const PRICE_TABLES: PriceTable[] = [
  { id: "P-CUR", label: "현행 300·1,000·3,000·10,000·25,000", coins: { common: 300, rare: 1000, epic: 3000, legendary: 10000, mythic: 25000 } },
  { id: "P-A", label: "A 완만 300·900·2,500·7,500·18,000", coins: { common: 300, rare: 900, epic: 2500, legendary: 7500, mythic: 18000 } },
  { id: "P-B", label: "B 균형 압축 300·800·2,000·5,000·10,000", coins: { common: 300, rare: 800, epic: 2000, legendary: 5000, mythic: 10000 } },
  { id: "P-C", label: "C 접근성 200·600·1,500·3,500·7,500", coins: { common: 200, rare: 600, epic: 1500, legendary: 3500, mythic: 7500 } },
  // R: reverse-designed from the §2.9 targets for a 15–30 minute player (see report): constant ×2.5 steps
  { id: "P-R", label: "R 목표 역산 250·700·1,800·4,500·11,000", coins: { common: 250, rare: 700, epic: 1800, legendary: 4500, mythic: 11000 } },
];
export type UpgradeRule = { id: string; label: string; ratio: (t: TierId) => [number, number] };
export const UPGRADE_RULES: UpgradeRule[] = [
  { id: "U-CUR", label: "현행 구매가의 50%·100%", ratio: () => [0.5, 1] },
  { id: "U-30", label: "30%·60%", ratio: () => [0.3, 0.6] },
  { id: "U-20", label: "20%·40%", ratio: () => [0.2, 0.4] },
  { id: "U-TIER", label: "등급별 차등(일반·고급 30·60, 영웅 40·80, 전설·신화 50·100)", ratio: (t) => (t === "common" || t === "rare" ? [0.3, 0.6] : t === "epic" ? [0.4, 0.8] : [0.5, 1]) },
  { id: "U-GROW", label: "구매 접근성↑·강화 장기 목표(40%·100%)", ratio: () => [0.4, 1] },
];
export type DrawRule = { id: string; label: string; cost: number; refund: (t: TierId) => number; dupProtect: TierId[] };
export const DRAW_RULES: DrawRule[] = [
  { id: "D-CUR", label: "현행 250·중복 25(10%)", cost: DRAW_COST, refund: () => DUPLICATE_COINS, dupProtect: [] },
  { id: "D-200-20", label: "200·중복 40(20%)", cost: 200, refund: () => 40, dupProtect: [] },
  { id: "D-150-30", label: "150·중복 45(30%)", cost: 150, refund: () => 45, dupProtect: [] },
  { id: "D-100-50", label: "100·중복 50(50%)", cost: 100, refund: () => 50, dupProtect: [] },
  { id: "D-250-T", label: "250·등급별 환급(일반 25·고급 50·영웅 100·전설 250·신화 500)", cost: 250, refund: (t) => ({ common: 25, rare: 50, epic: 100, legendary: 250, mythic: 500 })[t], dupProtect: [] },
  { id: "D-250-DP", label: "250·25 + 전설·신화 중복 방지(같은 등급 미보유 상품으로)", cost: 250, refund: () => DUPLICATE_COINS, dupProtect: ["legendary", "mythic"] },
];

/* ------------------------------------------------------------------ catalog views ------------------------------------------------------------------ */
const SELL = ITEMS.filter((i) => !i.retired && i.tier !== "basic" && i.tier !== "special" && !i.season) as ItemDef[];
const curCoin = (i: ItemDef) => priceOf(i, "coins");
const curGem = (i: ItemDef) => priceOf(i, "gems");
/** Coin price of an item under a tier table: the live price scaled by the tier ratio (category multipliers kept). */
const coinPrice = (i: ItemDef, pt: PriceTable) => {
  const c = curCoin(i);
  if (c === null) return null;
  const t = i.tier as TierId;
  return Math.max(5, Math.round((c * pt.coins[t]) / TIER_PRICES[t].coins / 5) * 5);
};
const upgPrice = (i: ItemDef, pt: PriceTable, ur: UpgradeRule, lv: 1 | 2) => {
  // list coin price even for gem-only items (the live rule: upgrades always cost coins)
  const t = i.tier as TierId;
  const live = upgradeCost(i, lv);
  if (live === null) return null;
  const base = (TIER_PRICES[t].coins * pt.coins[t]) / TIER_PRICES[t].coins;
  const cat = live / (lv === 1 ? 0.5 : 1) / TIER_PRICES[t].coins; // category multiplier
  return Math.max(5, Math.round((base * cat * ur.ratio(t)[lv - 1]) / 5) * 5);
};
const POOL = Object.fromEntries(TIERS.map((t) => [t, drawItems("standard", t)])) as Record<TierId, ItemDef[]>;
/** Exact tier odds from the 7,776 equally likely rolls. */
const ODDS = (() => {
  const c: Record<string, number> = {};
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let x = 1; x <= 6; x++) for (let y = 1; y <= 6; y++) for (let z = 1; z <= 6; z++) {
    const t = HANDS[drawHand([a, b, x, y, z])].tier;
    c[t] = (c[t] ?? 0) + 1;
  }
  return Object.fromEntries(TIERS.map((t) => [t, (c[t] ?? 0) / 7776])) as Record<TierId, number>;
})();

/* ------------------------------------------------------------------ helpers ------------------------------------------------------------------ */
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const ci = (xs: number[]) => { const m = mean(xs); const sd = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1)); const h = 1.96 * sd / Math.sqrt(Math.max(1, xs.length)); return [m - h, m + h]; };
const S = (xs: number[]) => ({ n: xs.length, mean: mean(xs), p10: q(xs, 0.1), p25: q(xs, 0.25), p50: q(xs, 0.5), p75: q(xs, 0.75), p90: q(xs, 0.9), ci95: ci(xs) });
const NEVER = 9999;
/** Time stats where NEVER = not reached in the year: quantiles include NEVER (shown as "미도달"). */
const T = (xs: number[]) => ({ n: xs.length, p10: q(xs, 0.1), p25: q(xs, 0.25), p50: q(xs, 0.5), p75: q(xs, 0.75), p90: q(xs, 0.9), unreached: xs.filter((x) => x >= NEVER).length / Math.max(1, xs.length) });
const r4 = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(4)) : x);
const round = (o: unknown): unknown => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === "number" && !Number.isInteger(v) ? r4(v) : v)));
const OFFLINE = new Set(["offAi", "solo", "local"]);

/** Score of a finished match, correlated with the result (mirror-match approximation: win = max of two draws). */
function scoreFor(r: Rng, tier: Tier, outcome: "win" | "loss" | "draw") {
  const m = mirror[tier === "strong" ? "strong" : tier];
  const one = () => Math.max(40, Math.min(323, Math.round(m.meanTotal + m.sdTotal * normal(r))));
  const a = one(), b = one();
  return outcome === "win" ? Math.max(a, b) : outcome === "loss" ? Math.min(a, b) : Math.round((a + b) / 2);
}

/* ------------------------------------------------------------------ live baseline (CURRENT = BAL) ------------------------------------------------------------------ */
/**
 * Since M3i-W30@3 the live `applyMatch` / `applyOffline` already pay everything BAL adopted (4 daily quest slots,
 * daily match bonus, OFF-O3 difficulty table, ACHIEVE-2 at the BAL scale). The baseline is therefore the live
 * grants of the behaviour log as they are (quests WITHOUT assumed re-rolls), plus C5-CORE (separate module, members)
 * and the welcome grant (new members). econ2's `overlay(BAL)` must not be stacked on top of these: it would pay the
 * daily match bonus and the new achievements twice (checked 2026-11-30, see ECONOMY-3 §1).
 * Existing accounts: achievements their warm-up history unlocked are not re-paid in the period (the live backfill
 * of ACHIEVE-2 counters is a one-time grant outside this model).
 */
function liveBase(persona: Persona, path: Path): { trace: number[][] } {
  const W = persona.warmup;
  const trace: number[][] = [];
  const push = (d: number, mins: number, c: number, g: number, name: string) => {
    if (!c && !g) return;
    let k = TRACE.sources.indexOf(name);
    if (k < 0) k = TRACE.sources.push(name) - 1;
    trace.push([d, mins, c, g, k]);
  };
  let rs = newRetentionState(), cum = 0;
  for (let d = W; d < path.days.length; d++) {
    const pd = d - W, log = path.days[d];
    if (!log.active) continue;
    if (persona.member && APPROVED_POLICY.attendance) {
      const s = claimAttendance(rs, APPROVED_POLICY.attendance, START + pd * DAY + 10 * 3600_000 - 60_000);
      rs = s.state;
      for (const g of s.grants) push(pd, cum, g.coins, g.gems, "c5");
    }
    for (const m of log.matches as M[]) {
      cum += m.minutes;
      const isOff = OFFLINE.has(m.mode);
      push(pd, cum, m.liveCoins, m.liveGems, isOff ? "offline" : "online");
      push(pd, cum, m.liveQuestCoins, m.liveQuestGems, "quest");
      push(pd, cum, m.liveAchCoins, m.liveAchGems, "achievement");
      if (persona.member && !isOff && m.input && m.countable) {
        if (APPROVED_POLICY.activity && dailyPlayEligible(m.input, { countable: m.countable, reason: m.reason })) { const s = markActiveDay(rs, APPROVED_POLICY.activity, m.endedAt); rs = s.state; for (const g of s.grants) push(pd, cum, g.coins, g.gems, "c5"); }
        if (APPROVED_POLICY.weeklyStreak) { const s = applyWeeklyStreak(rs, APPROVED_POLICY.weeklyStreak, m.input); rs = s.state; for (const g of s.grants) push(pd, cum, g.coins, g.gems, "c5"); }
      }
    }
  }
  if (persona.member && !persona.existing) {
    const first = path.days.findIndex((l, i) => i >= W && l.active);
    if (first >= 0) push(first - W, 0, ECONOMY.newUser.coins, ECONOMY.newUser.gems, "welcome");
  }
  return { trace };
}

/* ------------------------------------------------------------------ earn deltas on top of the live baseline ------------------------------------------------------------------ */
type Daily = { coins: Float64Array; gems: Float64Array; minEnd: Float64Array; active: Uint8Array; events: number[][]; starter: boolean; firstMatchMin: number; bySource: Record<string, number>; gemsBySource: Record<string, number> };
function earn(persona: Persona, path: Path, base: { trace?: number[][] }, e: Earn, seed: number, idx: number): Daily {
  const r = mulberry32(hashSeed(seed, persona.id, idx, "econ3-score"));
  const W = persona.warmup;
  const ev: number[][] = (base.trace ?? []).map((x) => [x[0], x[1], x[2], x[3], x[4]]);
  const bySource: Record<string, number> = {}, gemsBySource: Record<string, number> = {};
  const src = (k: number) => TRACE.sources[k] ?? "?";
  const push = (d: number, mins: number, c: number, g: number, name: string) => {
    if (!c && !g) return;
    let k = TRACE.sources.indexOf(name);
    if (k < 0) k = TRACE.sources.push(name) - 1;
    ev.push([d, mins, c, g, k]);
  };
  const rule = SCORE_RULES.find((s) => s.id === e.score)!;
  let cum = 0, lastActive = -1, firstMatchMin = NEVER, lifetime = 0, dmbDay = -1, dmbPos = 0, offDay = -1, offN = 0;
  for (let d = W; d < path.days.length; d++) {
    const pd = d - W;
    const log = path.days[d];
    if (!log.active) continue;
    let restPending = e.rest && lastActive >= 0 ? Math.min(e.restMaxDays, pd - lastActive - 1) * e.rest : 0;
    lastActive = pd;
    for (const m of log.matches as M[]) {
      cum += m.minutes;
      if (firstMatchMin === NEVER && m.completed) firstMatchMin = cum;
      if (!m.countable) continue;
      const isOff = OFFLINE.has(m.mode);
      // offline coins are paid for the first 10 completed a day (BAL off cap); over-cap matches earn nothing
      if (isOff) {
        if (!m.completed) continue;
        if (offDay !== pd) [offDay, offN] = [pd, 0];
        if (++offN > 10) continue;
      }
      const full = !isOff && m.liveCoins >= 7; // reduced tier pays exactly 3, beyond 30 pays 0
      // score rule: delta on full-reward online matches (offline scores are client claims: no score pay, D-331)
      if (full && m.input && e.score !== "SC0") {
        const kind = m.input.kind;
        const win = m.input.outcome === "win" && m.completed;
        const s = m.completed ? scoreFor(r, persona.tier, m.input.outcome) : 0;
        const now = m.completed ? rule.online(s, win, kind, m.input.outcome === "draw") : BAL_MATCH(kind, false, false);
        const before = BAL_MATCH(kind, win, m.input.outcome === "draw" && m.completed);
        push(pd, cum, now - before, 0, "scoreDelta");
      }
      // daily match bonus position (shared count, completed, not capped)
      if (m.completed && !m.capped) {
        if (dmbDay !== pd) [dmbDay, dmbPos] = [pd, 0];
        if (dmbPos < 5) {
          const k = dmbPos++;
          const delta = (isOff ? e.dmb.off[k] - DMB_BAL.off[k] : e.dmb.on[k] - DMB_BAL.on[k]);
          push(pd, cum, delta, 0, "dmbDelta");
          if (dmbPos === 5) push(pd, cum, (isOff ? e.dmb.completionOff : e.dmb.completionOn) - DMB_BAL.completionOn, 0, "dmbDelta");
        }
      }
      if (restPending && m.completed) { push(pd, cum, restPending, 0, "rest"); restPending = 0; }
      if (m.completed && persona.member && lifetime < e.milestones.length) push(pd, cum, e.milestones[lifetime], 0, "milestone");
      if (m.completed) lifetime++;
    }
  }
  if (e.welcomeExtra && persona.member && !persona.existing) {
    const first = path.days.findIndex((l, i) => i >= W && l.active);
    if (first >= 0) push(first - W, 0, e.welcomeExtra, 0, "welcome");
  }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Daily = { coins: new Float64Array(PERIOD), gems: new Float64Array(PERIOD), minEnd: new Float64Array(PERIOD), active: new Uint8Array(PERIOD), events: ev, starter: e.starter && persona.member, firstMatchMin, bySource, gemsBySource };
  for (const [d, , c, g, k] of ev) {
    out.coins[d] += c; out.gems[d] += g;
    bySource[src(k)] = (bySource[src(k)] ?? 0) + c;
    gemsBySource[src(k)] = (gemsBySource[src(k)] ?? 0) + g;
  }
  let mins = 0;
  for (let d = W; d < path.days.length; d++) {
    const pd = d - W;
    if (path.days[d].active) out.active[pd] = 1;
    for (const m of path.days[d].matches) mins += m.minutes;
    out.minEnd[pd] = mins;
  }
  return out;
}

/* ------------------------------------------------------------------ goal-based spending (§2.9) ------------------------------------------------------------------ */
type Wants = { dice: Record<TierId, ItemDef>; board: Record<TierId, ItemDef> };
const pick = (r: Rng, xs: ItemDef[]) => xs[Math.floor(r() * xs.length)];
function wants(seed: number, persona: string, idx: number): Wants {
  const r = mulberry32(hashSeed(seed, persona, idx, "econ3-wants"));
  const ok = (i: ItemDef) => curCoin(i) !== null; // a coin path exists (gem-only items are wanted by gem buyers only)
  const by = (cat: string, t: TierId) => SELL.filter((i) => i.category === cat && i.tier === t && ok(i));
  const dice = Object.fromEntries(TIERS.map((t) => [t, pick(r, by("dice", t))])) as Wants["dice"];
  const board = Object.fromEntries(TIERS.map((t) => [t, pick(r, by("board", t).length ? by("board", t) : by("board", "rare"))])) as Wants["board"];
  return { dice, board };
}
const GOALS = ["firstAny", "common", "rare", "epic", "comboEpic", "upgLv2", "upgLv3", "legendary", "mythic", "comboLegendary", "maxComboEpic", "firstDraw", "themeForest", "themeSakura", "saveRare", "saveEpic", "saveLegendary", "saveMythic", "saveComboEpicMax"] as const;
type Goal = (typeof GOALS)[number];
type SpendOut = { bought: [number, ItemDef, 0 | 1 | 2, number][]; day: Record<Goal, number>; min: Record<Goal, number>; balance: Record<number, number>; gemBalance: Record<number, number>; owned: Record<number, number>; draws: number; dups: number; spent: { buy: number; upg: number; draw: number; gemsBuy: number } };
const SNAP = [7, 30, 90, 365];
const FOREST = collectionItems(COLLECTIONS.find((c) => c.id === "forest")!);
const SAKURA = collectionItems(COLLECTIONS.find((c) => c.id === "sakura")!);
/**
 * Spender (assumption, the same for every policy):
 *  ladder  — buys the wanted die of each tier in order (common → rare → epic), the wanted epic board (combo),
 *            upgrades the epic die to Lv.2 / Lv.3, then the legendary die, the mythic die, the legendary board.
 *            Uses gems for an item when its gem price is affordable (gems are spent before coins).
 *  drawer  — same ladder, but first draws once on every active day when coins ≥ draw cost.
 * "firstDraw" = the first day coins ≥ draw cost. Theme goals = cumulative EARNED coins ≥ the theme's list total
 * (saving-only lower bound, labelled as such). "save*" = a saver who wants only that one item (bought with
 * coins, or with gems when the earned gems cover its gem price): the §2.9 "first X" time without other spending.
 */
function spend(dl: Daily, w: Wants, pt: PriceTable, ur: UpgradeRule, dr: DrawRule, type: "ladder" | "drawer", seed: number, idx: number): SpendOut {
  const r = mulberry32(hashSeed(seed, idx, "econ3-draw", type));
  const day = Object.fromEntries(GOALS.map((g) => [g, NEVER])) as Record<Goal, number>;
  const min = Object.fromEntries(GOALS.map((g) => [g, NEVER])) as Record<Goal, number>;
  const out: SpendOut = { bought: [], day, min, balance: {}, gemBalance: {}, owned: {}, draws: 0, dups: 0, spent: { buy: 0, upg: 0, draw: 0, gemsBuy: 0 } };
  const owned = new Set<string>();
  let coins = 0, gems = 0, earned = 0, epicLv = 0;
  const hit = (g: Goal, d: number) => { if (day[g] === NEVER) { day[g] = d + 1; min[g] = dl.minEnd[d]; } };
  const own = (i: ItemDef, d: number) => {
    owned.add(i.id);
    hit("firstAny", d);
    const t = i.tier as TierId;
    if (i.category === "dice" && w.dice[t]?.id === i.id) hit(t as Goal, d);
  };
  if (dl.starter) { own(w.dice.rare, 0); }
  const ladder: { kind: "item" | "upg"; item: ItemDef; lv?: 1 | 2; goal: Goal }[] = [
    { kind: "item", item: w.dice.common, goal: "common" },
    { kind: "item", item: w.dice.rare, goal: "rare" },
    { kind: "item", item: w.dice.epic, goal: "epic" },
    { kind: "item", item: w.board.epic, goal: "comboEpic" },
    { kind: "upg", item: w.dice.epic, lv: 1, goal: "upgLv2" },
    { kind: "upg", item: w.dice.epic, lv: 2, goal: "upgLv3" },
    { kind: "item", item: w.dice.legendary, goal: "legendary" },
    { kind: "item", item: w.dice.mythic, goal: "mythic" },
    { kind: "item", item: w.board.legendary, goal: "comboLegendary" },
  ];
  let k = 0;
  const themeF = FOREST.reduce((s, i) => s + (coinPrice(i, pt) ?? 0), 0), themeS = SAKURA.reduce((s, i) => s + (coinPrice(i, pt) ?? 0), 0);
  const saveT: [Goal, ItemDef][] = [["saveRare", w.dice.rare], ["saveEpic", w.dice.epic], ["saveLegendary", w.dice.legendary], ["saveMythic", w.dice.mythic]];
  const comboMax = (coinPrice(w.dice.epic, pt) ?? 0) + (coinPrice(w.board.epic, pt) ?? 0) + [w.dice.epic, w.board.epic].reduce((s, i) => s + (upgPrice(i, pt, ur, 1) ?? 0) + (upgPrice(i, pt, ur, 2) ?? 0), 0);
  let gemsEarned = 0;
  for (let d = 0; d < PERIOD; d++) {
    coins += dl.coins[d]; gems += dl.gems[d]; earned += dl.coins[d]; gemsEarned += dl.gems[d];
    if (earned >= dr.cost) hit("firstDraw", d);
    for (const [g, it] of saveT) { const cp = coinPrice(it, pt), gp = curGem(it); if ((cp !== null && earned >= cp) || (gp !== null && gemsEarned >= gp) || (dl.starter && g === "saveRare")) hit(g, d); }
    if (earned >= comboMax) hit("saveComboEpicMax", d);
    if (earned >= themeF) hit("themeForest", d);
    if (earned >= themeS) hit("themeSakura", d);
    if (!dl.active[d] && !dl.coins[d]) { if (SNAP.includes(d + 1)) [out.balance[d + 1], out.gemBalance[d + 1], out.owned[d + 1]] = [coins, gems, owned.size]; continue; }
    if (type === "drawer" && dl.active[d] && coins >= dr.cost) {
      const hand = drawHand(Array.from({ length: 5 }, () => 1 + Math.floor(r() * 6)));
      const t = HANDS[hand].tier as TierId;
      const pool = POOL[t];
      let it = pool[Math.floor(r() * pool.length)];
      if (owned.has(it.id) && dr.dupProtect.includes(t)) { const left = pool.filter((i) => !owned.has(i.id)); if (left.length) it = left[Math.floor(r() * left.length)]; }
      coins -= dr.cost; out.spent.draw += dr.cost; out.draws++;
      if (owned.has(it.id)) { coins += dr.refund(t); out.spent.draw -= dr.refund(t); out.dups++; } else own(it, d);
    }
    while (k < ladder.length) {
      const g = ladder[k];
      if (g.kind === "item") {
        if (owned.has(g.item.id)) { hit(g.goal, d); k++; continue; }
        const gp = curGem(g.item), cp = coinPrice(g.item, pt);
        if (gp !== null && gems >= gp) { gems -= gp; out.spent.gemsBuy += gp; }
        else if (cp !== null && coins >= cp) { coins -= cp; out.spent.buy += cp; out.bought.push([d, g.item, 0, cp]); }
        else break;
        own(g.item, d); hit(g.goal, d);
        if (g.goal === "comboEpic" && owned.has(w.dice.epic.id)) hit("comboEpic", d);
      } else {
        if (!owned.has(g.item.id)) break;
        const c = upgPrice(g.item, pt, ur, g.lv!);
        if (c === null) { k++; continue; }
        if (coins < c) break;
        coins -= c; out.spent.upg += c; epicLv = g.lv! + 1; hit(g.goal, d); out.bought.push([d, g.item, g.lv!, c]);
      }
      k++;
    }
    if (epicLv >= 3 && owned.has(w.board.epic.id)) hit("maxComboEpic", d);
    if (SNAP.includes(d + 1)) [out.balance[d + 1], out.gemBalance[d + 1], out.owned[d + 1]] = [coins, gems, owned.size];
  }
  return out;
}

/* ------------------------------------------------------------------ run ------------------------------------------------------------------ */
/** The research run (only when executed directly; tests import the rule tables above). */
export function main() {
  if ((ECONOMY.version as string) !== "M3i-W30@3" && !process.argv.includes("--allow-live")) {
    // The baseline (liveBase) replays the LIVE reward code and prices. The published results were made on
    // M3i-W30@3 (= BAL); after the BAL-HYBRID release (@4) the live code already contains the candidate, so a
    // rerun would stack it twice. Reproduce on the research commit (docs/economy/ECONOMY-3-RESEARCH.md §15).
    console.error(`econ3-sim: live economy is ${ECONOMY.version}, the study baseline is M3i-W30@3. Check out the research commit to reproduce (or pass --allow-live for a run on the live policy as its own baseline).`);
    process.exit(2);
  }
const seeds = SEEDSET === "dev" ? [6301, 6302, 6303] : SEEDSET === "eval" ? [6401, 6402, 6403] : [6301, 6302, 6303, 6401, 6402, 6403];
const pt = (id: string) => PRICE_TABLES.find((p) => p.id === id)!;
const ur = (id: string) => UPGRADE_RULES.find((p) => p.id === id)!;
const drr = (id: string) => DRAW_RULES.find((p) => p.id === id)!;
type Combo = { id: string; earn: string; price: string; upg: string; draw: string };
const COMBOS: Combo[] = [
  // price grid (BAL earn, live upgrade ratio applied to the new price)
  ...PRICE_TABLES.map((p) => ({ id: `${p.id}`, earn: "BAL", price: p.id, upg: "U-CUR", draw: "D-CUR" })),
  // upgrade grid
  ...UPGRADE_RULES.filter((u) => u.id !== "U-CUR").flatMap((u) => ["P-CUR", "P-R"].map((p) => ({ id: `${p}+${u.id}`, earn: "BAL", price: p, upg: u.id, draw: "D-CUR" }))),
  // draw grid (drawer only matters)
  ...DRAW_RULES.filter((d) => d.id !== "D-CUR").flatMap((d) => ["P-CUR", "P-R"].map((p) => ({ id: `${p}+${d.id}`, earn: "BAL", price: p, upg: "U-CUR", draw: d.id }))),
  // earn grid at live prices
  ...EARNS.filter((e) => e.id !== "BAL").map((e) => ({ id: `E:${e.id}`, earn: e.id, price: "P-CUR", upg: "U-CUR", draw: "D-CUR" })),
  // named packages (§2.14)
  { id: "PKG:CURRENT=BAL", earn: "BAL", price: "P-CUR", upg: "U-CUR", draw: "D-CUR" },
  { id: "PKG:BAL-SCORE", earn: "BAL-SCORE", price: "P-CUR", upg: "U-CUR", draw: "D-CUR" },
  { id: "PKG:BAL-LIGHT", earn: "BAL-LIGHT", price: "P-CUR", upg: "U-CUR", draw: "D-CUR" },
  { id: "PKG:BAL-PRICE", earn: "BAL", price: "P-R", upg: "U-TIER", draw: "D-CUR" },
  { id: "PKG:BAL-PRICE-B", earn: "BAL", price: "P-B", upg: "U-30", draw: "D-CUR" },
  { id: "PKG:BAL-START", earn: "BAL-START", price: "P-CUR", upg: "U-CUR", draw: "D-CUR" },
  { id: "PKG:BAL-HYBRID", earn: "BAL-HYBRID", price: "P-R", upg: "U-TIER", draw: "D-250-T" },
  { id: "PKG:BAL-START-LIGHT", earn: "BAL-START-LIGHT", price: "P-CUR", upg: "U-CUR", draw: "D-CUR" },
  { id: "PKG:BAL-HYBRID-B", earn: "BAL-HYBRID", price: "P-B", upg: "U-TIER", draw: "D-250-T" },
  // ECON-REVIEW-1 (12-21): the LIVE @4 policy as its own baseline (run with --allow-live: earn "BAL" = the live reward code, live R prices, U-TIER, tiered refunds).
  { id: "PKG:LIVE@4", earn: "BAL", price: "P-R", upg: "U-TIER", draw: "D-250-T" },
  { id: "PKG:BAL-HYBRID-LITE", earn: "BAL-SCORE", price: "P-R", upg: "U-TIER", draw: "D-250-T" },
];

type Acc = {
  coinsAtMin: Record<number, number[]>; coinsAtDay: Record<number, number[]>; gemsAtDay: Record<number, number[]>; gemsAtMin: Record<number, number[]>;
  firstMatchMin: number[]; perHour: number[]; minutesYear: number[]; bySource: Record<string, number>; gemsBySource: Record<string, number>; users: number;
};
const accEarn: Record<string, Record<string, Record<string, Acc>>> = {}; // seedset → persona → earn
type SAcc = { day: Record<Goal, number[]>; min: Record<Goal, number[]>; balance: Record<number, number[]>; gemBalance: Record<number, number[]>; owned: Record<number, number[]>; draws: number[]; dups: number[]; spent: Record<string, number[]> };
const accSpend: Record<string, Record<string, Record<string, SAcc>>> = {}; // seedset → persona → combo:type
const blankS = (): SAcc => ({ day: Object.fromEntries(GOALS.map((g) => [g, []])) as unknown as SAcc["day"], min: Object.fromEntries(GOALS.map((g) => [g, []])) as unknown as SAcc["min"], balance: Object.fromEntries(SNAP.map((s) => [s, []])), gemBalance: Object.fromEntries(SNAP.map((s) => [s, []])), owned: Object.fromEntries(SNAP.map((s) => [s, []])), draws: [], dups: [], spent: { buy: [], upg: [], draw: [], gemsBuy: [] } });
const blankE = (): Acc => ({ coinsAtMin: Object.fromEntries(MINUTES_GRID.map((m) => [m, []])), coinsAtDay: Object.fromEntries(DAYS_GRID.map((m) => [m, []])), gemsAtDay: Object.fromEntries(DAYS_GRID.map((m) => [m, []])), gemsAtMin: Object.fromEntries(MINUTES_GRID.map((m) => [m, []])), firstMatchMin: [], perHour: [], minutesYear: [], bySource: {}, gemsBySource: {}, users: 0 });
const PROTECT: [string, string, string][] = [["P-R+U-TIER", "P-R", "U-TIER"], ["P-B+U-30", "P-B", "U-30"], ["P-A+U-CUR", "P-A", "U-CUR"]];
const liab: Record<string, { d30: number[]; d90: number[]; d365: number[] }> = {};
const t0 = Date.now();
for (const seedSet of ["dev", "eval"] as const) {
  const ss = seeds.filter((s) => (seedSet === "dev" ? s < 6400 : s > 6400));
  if (!ss.length) continue;
  accEarn[seedSet] = {}; accSpend[seedSet] = {};
  for (const persona of PERSONAS3) {
    const ea = (accEarn[seedSet][persona.id] = Object.fromEntries(EARNS.map((e) => [e.id, blankE()])));
    const sa = (accSpend[seedSet][persona.id] = {} as Record<string, SAcc>);
    for (const seed of ss) for (let i = 0; i < USERS; i++) {
      const path = buildPath(persona, seed, i);
      const base = liveBase(persona, path);
      const w = wants(seed, persona.id, i);
      const daily: Record<string, Daily> = {};
      for (const e of EARNS) {
        const dl = (daily[e.id] = earn(persona, path, base, e, seed, i));
        const a = ea[e.id];
        a.users++;
        let c = 0, g = 0, mi = 0;
        for (const mm of MINUTES_GRID) { while (mi < dl.events.length && dl.events[mi][1] <= mm) { c += dl.events[mi][2]; g += dl.events[mi][3]; mi++; } a.coinsAtMin[mm].push(dl.minEnd[PERIOD - 1] >= mm ? c : NaN); a.gemsAtMin[mm].push(dl.minEnd[PERIOD - 1] >= mm ? g : NaN); }
        let cd = 0, gd = 0;
        for (let d = 0; d < PERIOD; d++) { cd += dl.coins[d]; gd += dl.gems[d]; if ((DAYS_GRID as readonly number[]).includes(d + 1)) { a.coinsAtDay[d + 1].push(cd); a.gemsAtDay[d + 1].push(gd); } }
        a.firstMatchMin.push(dl.firstMatchMin);
        a.minutesYear.push(dl.minEnd[PERIOD - 1]);
        a.perHour.push(dl.minEnd[PERIOD - 1] ? cd / (dl.minEnd[PERIOD - 1] / 60) : NaN);
        for (const [k, v] of Object.entries(dl.bySource)) a.bySource[k] = (a.bySource[k] ?? 0) + v;
        for (const [k, v] of Object.entries(dl.gemsBySource)) a.gemsBySource[k] = (a.gemsBySource[k] ?? 0) + v;
      }
      for (const cb of COMBOS) for (const type of ["ladder", "drawer"] as const) {
        if (type === "drawer" && !cb.id.includes("D-") && !cb.id.startsWith("PKG") && cb.id !== "P-CUR" && cb.id !== "P-R" && cb.id !== "P-B") continue;
        const so = spend(daily[cb.earn], w, pt(cb.price), ur(cb.upg), drr(cb.draw), type, seed, i);
        if (cb.id === "P-CUR" && type === "ladder" && seedSet === "eval") for (const [nid, npt, nur] of PROTECT) {
          // coins an account paid at live prices minus what the same purchases cost under the new tables
          const L = (liab[`${nid}|${persona.id}`] ??= { d30: [], d90: [], d365: [] });
          let a30 = 0, a90 = 0, a365 = 0;
          for (const [d, it, lv, paid] of so.bought) {
            const now = lv === 0 ? coinPrice(it, pt(npt)) ?? paid : upgPrice(it, pt(npt), ur(nur), lv as 1 | 2) ?? paid;
            const diff = Math.max(0, paid - now);
            if (d < 30) a30 += diff; if (d < 90) a90 += diff; a365 += diff;
          }
          L.d30.push(a30); L.d90.push(a90); L.d365.push(a365);
        }
        const s = (sa[`${cb.id}|${type}`] ??= blankS());
        for (const g of GOALS) { s.day[g].push(so.day[g]); s.min[g].push(so.min[g]); }
        for (const sn of SNAP) { s.balance[sn].push(so.balance[sn] ?? 0); s.gemBalance[sn].push(so.gemBalance[sn] ?? 0); s.owned[sn].push(so.owned[sn] ?? 0); }
        s.draws.push(so.draws); s.dups.push(so.dups);
        for (const [k, v] of Object.entries(so.spent)) s.spent[k].push(v);
      }
    }
    console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${seedSet} ${persona.id}`);
  }
}

/* ------------------------------------------------------------------ draw economy (exact / Monte Carlo on the real pool) ------------------------------------------------------------------ */
const CUM = (() => { let c = 0; return TIERS.map((t) => (c += ODDS[t])); })();
const tierOf = (u: number) => TIERS[Math.min(TIERS.length - 1, CUM.findIndex((c) => u < c))];
const fullCache = new Map<string, { draws: unknown; netCoins: unknown; tierCompleteDraws: unknown }>();
/** Collecting the whole standard pool from nothing (price independent): 200 Monte Carlo runs on exact tier odds. */
function fullPool(dr: DrawRule) {
  const hit = fullCache.get(dr.id);
  if (hit) return hit;
  const r = mulberry32(hashSeed(777, dr.id));
  const fulls: number[] = [], nets: number[] = [], tierDone: Record<TierId, number[]> = { common: [], rare: [], epic: [], legendary: [], mythic: [] };
  const total = TIERS.reduce((s, t) => s + POOL[t].length, 0);
  for (let rep = 0; rep < 200; rep++) {
    const own = TIERS.map((t) => new Uint8Array(POOL[t].length));
    const left = TIERS.map((t) => POOL[t].length);
    let n = 0, net = 0, have = 0;
    while (have < total) {
      n++;
      const ti = TIERS.indexOf(tierOf(r()));
      const t = TIERS[ti];
      let j = Math.floor(r() * POOL[t].length);
      if (own[ti][j] && dr.dupProtect.includes(t) && left[ti] > 0) { let k = Math.floor(r() * left[ti]); for (j = 0; j < own[ti].length; j++) if (!own[ti][j] && k-- === 0) break; }
      net += dr.cost;
      if (own[ti][j]) net -= dr.refund(t); else { own[ti][j] = 1; have++; if (--left[ti] === 0) tierDone[t].push(n); }
    }
    fulls.push(n); nets.push(net);
  }
  const res = { draws: S(fulls), netCoins: S(nets), tierCompleteDraws: Object.fromEntries(TIERS.map((t) => [t, S(tierDone[t])])) };
  fullCache.set(dr.id, res);
  return res;
}
function drawStudy() {
  const res: Record<string, unknown> = { odds: ODDS, poolSize: Object.fromEntries(TIERS.map((t) => [t, POOL[t].length])) };
  const tables: Record<string, unknown> = {};
  for (const p of PRICE_TABLES) {
    const v = Object.fromEntries(TIERS.map((t) => [t, mean(POOL[t].map((i) => coinPrice(i, p) ?? 0))])) as Record<TierId, number>;
    const rows: Record<string, unknown> = {};
    for (const dr of DRAW_RULES) {
      // owned fraction f (uniform across tiers): EV of NEW list value per draw, net cost per new item
      const byF: Record<string, unknown> = {};
      for (const f of [0, 0.25, 0.5, 0.75, 0.9]) {
        const pNew = TIERS.reduce((s, t) => s + ODDS[t] * (dr.dupProtect.includes(t) ? 1 : 1 - f), 0);
        const refund = TIERS.reduce((s, t) => s + ODDS[t] * (dr.dupProtect.includes(t) ? 0 : f) * dr.refund(t), 0);
        const evNew = TIERS.reduce((s, t) => s + ODDS[t] * (dr.dupProtect.includes(t) ? 1 : 1 - f) * v[t], 0);
        byF[f] = { newItemChance: pNew, netCostPerDraw: dr.cost - refund, netCostPerNewItem: (dr.cost - refund) / pNew, newListValuePerCoin: evNew / (dr.cost - refund) };
      }
      // a specific wanted item of each tier: expected draws (= n_t / p_t) and expected net coins (others dup-refunded at most)
      const target = Object.fromEntries(TIERS.map((t) => {
        const draws = POOL[t].length / ODDS[t];
        return [t, { expectedDraws: draws, grossCoins: draws * dr.cost, directPrice: v[t], ratioGrossToDirect: (draws * dr.cost) / v[t] }];
      }));
      const mc = fullPool(dr);
      rows[dr.id] = { byOwnedFraction: byF, targetItem: target, fullPool: { draws: mc.draws, netCoins: mc.netCoins, directTotal: TIERS.reduce((s, t) => s + v[t] * POOL[t].length, 0) }, tierCompleteDraws: mc.tierCompleteDraws };
    }
    tables[p.id] = { tierListValue: v, rules: rows };
  }
  res.byPrice = tables;
  // satisfaction proxies (odds only): chance of ≥1 epic+/legendary+/mythic in n draws
  const pe = ODDS.epic + ODDS.legendary + ODDS.mythic, pl = ODDS.legendary + ODDS.mythic, pm = ODDS.mythic;
  res.atLeastOne = Object.fromEntries([1, 5, 10, 20, 50, 100].map((n) => [n, { epicPlus: 1 - (1 - pe) ** n, legendaryPlus: 1 - (1 - pl) ** n, mythic: 1 - (1 - pm) ** n }]));
  // gem premium draw candidate: tiers shifted up one (common→rare … legendary/mythic→mythic), no duplicates
  const shift: Record<TierId, TierId> = { common: "rare", rare: "epic", epic: "legendary", legendary: "mythic", mythic: "mythic" };
  const gOdds = Object.fromEntries(TIERS.map((t) => [t, 0])) as Record<TierId, number>;
  for (const t of TIERS) gOdds[shift[t]] += ODDS[t];
  const gemList = Object.fromEntries(TIERS.map((t) => [t, mean(POOL[t].map((i) => curGem(i) ?? TIER_PRICES[t].gems))])) as Record<TierId, number>;
  const evGem = TIERS.reduce((s, t) => s + gOdds[t] * gemList[t], 0);
  res.gemPremiumDraw = { odds: gOdds, gemListValue: gemList, evGemListPerDraw: evGem, costFor: Object.fromEntries([60, 100, 120, 150, 200].map((c) => [c, { valuePerGem: evGem / c }])) };
  // the same ratio for the live coin draw at live prices (benchmark)
  const vCur = Object.fromEntries(TIERS.map((t) => [t, mean(POOL[t].map((i) => curCoin(i) ?? 0))])) as Record<TierId, number>;
  res.coinDrawValuePerCoinLive = TIERS.reduce((s, t) => s + ODDS[t] * vCur[t], 0) / DRAW_COST;
  return res;
}

/* ------------------------------------------------------------------ gem role (ECONOMY-3) ------------------------------------------------------------------ */
function gemStudy() {
  const rows = SELL.map((i) => ({ id: i.id, tier: i.tier as TierId, cat: i.category, acq: i.acquisition, c: curCoin(i), g: curGem(i) }));
  const byTier = Object.fromEntries(TIERS.map((t) => {
    const xs = rows.filter((x) => x.tier === t);
    const both = xs.filter((x) => x.c !== null && x.g !== null);
    return [t, { items: xs.length, coinsOnly: xs.filter((x) => x.g === null).length, gemsOnly: xs.filter((x) => x.c === null).length, either: both.length, coinsPerGem: both.length ? mean(both.map((x) => x.c! / x.g!)) : null }];
  }));
  const gemOnly = rows.filter((x) => x.c === null).map((x) => `${x.id}(${x.tier})`);
  return { byTier, gemOnly, slotGemPrices: [25, 50, 80, 120] };
}

/* ------------------------------------------------------------------ abuse per hour (§2.6) ------------------------------------------------------------------ */
function abuseStudy() {
  // online random, first 10 full-reward matches of a day (the only place match coins differ), 50% win, mean scores by tier.
  // honest: 9 min a match; "dump" = scratches every box at once (score ≈ 25, loses) — ≈ 4 min bounded by the opponent's turns.
  const r = mulberry32(hashSeed(99, "abuse"));
  const rows: Record<string, unknown> = {};
  for (const rule of SCORE_RULES) {
    const per = (tier: Tier | "dump", minutes: number) => {
      let c = 0;
      for (let k = 0; k < 4000; k++) {
        if (tier === "dump") { c += rule.online(25, false, "random") + 4; continue; }
        const win = r() < 0.5;
        const s = scoreFor(r, tier, win ? "win" : "loss");
        c += rule.online(s, win, "random") + 4; // + BAL daily match bonus share (first 5)
      }
      return { perMatch: c / 4000, perHour: (c / 4000) * (60 / minutes) };
    };
    rows[rule.id] = { beginner: per("beginner", 9), casual: per("casual", 9), intermediate: per("intermediate", 9), strong: per("strong", 9), dump: per("dump", 4), lossAt200: rule.online(200, false, "random"), winAt120: rule.online(120, true, "random"), beginnerLoss: rule.online(110, false, "random") };
  }
  return rows;
}

/* ------------------------------------------------------------------ buyer protection (§2.12) ------------------------------------------------------------------ */
// Liability if price cuts refunded the difference: purchases made by the live-price ladder in its first 30 / 90 / 365
// days (a stand-in for an account's purchase history; real accounts would be read from their `buy:`/`up:` ledger rows).
function protectionStudy() {
  return Object.fromEntries(Object.entries(liab).map(([k, v]) => [k, { last30: S(v.d30), last90: S(v.d90), last365: S(v.d365) }]));
}

/* ------------------------------------------------------------------ summaries ------------------------------------------------------------------ */
const out: Record<string, unknown> = {
  generatedBy: "scripts/economy/econ3-sim.ts", usersPerPersonaPerSeed: USERS, seeds: { dev: seeds.filter((s) => s < 6400), eval: seeds.filter((s) => s > 6400) },
  baseline: { economy: ECONOMY.version, draw: { cost: DRAW_COST, duplicate: DUPLICATE_COINS }, note: "CURRENT = BAL since the 2026-11-30 Worker release (main b0aa68e)" },
  grids: { minutes: MINUTES_GRID, days: DAYS_GRID },
  personas: PERSONAS3.map((p) => ({ id: p.id, label: p.label, member: p.member, existing: p.existing, tier: p.tier, meanMatches: p.meanMatches, mix: p.mix, weight: p.weight })),
  earns: EARNS.map((e) => ({ id: e.id, label: e.label })), prices: PRICE_TABLES, upgrades: UPGRADE_RULES.map((u) => ({ id: u.id, label: u.label, byTier: Object.fromEntries(TIERS.map((t) => [t, u.ratio(t)])) })), draws: DRAW_RULES.map((d) => ({ id: d.id, label: d.label, cost: d.cost, refund: Object.fromEntries(TIERS.map((t) => [t, d.refund(t)])), dupProtect: d.dupProtect })), combos: COMBOS,
};
const nn = (xs: number[]) => xs.filter((x) => Number.isFinite(x));
const sumE: Record<string, unknown> = {}, sumS: Record<string, unknown> = {};
for (const [ss, byP] of Object.entries(accEarn)) {
  const full = ss === "eval"; // development seeds keep only what the dev/eval agreement check needs
  const pe: Record<string, unknown> = {};
  for (const [pid, byE] of Object.entries(byP)) {
    pe[pid] = Object.fromEntries(Object.entries(byE).map(([eid, a]) => [eid, full ? {
      coinsAtMinutes: Object.fromEntries(MINUTES_GRID.map((m) => [m, { ...S(nn(a.coinsAtMin[m])), reachedShare: nn(a.coinsAtMin[m]).length / a.users }])),
      gemsAtMinutes: Object.fromEntries(MINUTES_GRID.map((m) => [m, S(nn(a.gemsAtMin[m]))])),
      coinsAtDays: Object.fromEntries(DAYS_GRID.map((m) => [m, S(a.coinsAtDay[m])])), gemsAtDays: Object.fromEntries(DAYS_GRID.map((m) => [m, S(a.gemsAtDay[m])])),
      firstMatchMinutes: S(nn(a.firstMatchMin.filter((x) => x < NEVER))), perHour: S(nn(a.perHour)), playMinutesYear: S(a.minutesYear),
      coinsBySourcePerUserYear: Object.fromEntries(Object.entries(a.bySource).map(([k, v]) => [k, v / a.users])),
      gemsBySourcePerUserYear: Object.fromEntries(Object.entries(a.gemsBySource).map(([k, v]) => [k, v / a.users])),
    } : { coinsAtDays: Object.fromEntries([30, 365].map((m) => [m, { mean: mean(a.coinsAtDay[m]), p50: q(a.coinsAtDay[m], 0.5) }])), gems365: mean(a.gemsAtDay[365]) }]));
  }
  sumE[ss] = pe;
  const ps: Record<string, unknown> = {};
  for (const [pid, byC] of Object.entries(accSpend[ss])) {
    ps[pid] = Object.fromEntries(Object.entries(byC).map(([k, s]) => [k, full ? {
      days: Object.fromEntries(GOALS.map((g) => [g, T(s.day[g])])), playMinutesP50: Object.fromEntries(GOALS.map((g) => [g, q(s.min[g], 0.5)])),
      balance: Object.fromEntries(SNAP.map((x) => [x, { mean: mean(s.balance[x]), p50: q(s.balance[x], 0.5) }])), gemBalance: Object.fromEntries(SNAP.map((x) => [x, { mean: mean(s.gemBalance[x]), p50: q(s.gemBalance[x], 0.5) }])), owned: Object.fromEntries(SNAP.map((x) => [x, { mean: mean(s.owned[x]), p50: q(s.owned[x], 0.5) }])),
      draws: S(s.draws), dups: S(s.dups), spent: Object.fromEntries(Object.entries(s.spent).map(([kk, v]) => [kk, mean(v)])),
    } : { daysP50: Object.fromEntries(GOALS.map((g) => [g, q(s.day[g], 0.5)])) }]));
  }
  sumS[ss] = ps;
}
out.earn = sumE;
out.spend = sumS;
// population (new-user cohort, assumed weights): mean coins/gems at the day grid per earn package
const popW = PERSONAS3.filter((p) => p.weight > 0);
const wsum = popW.reduce((s, p) => s + p.weight, 0);
out.cohort = Object.fromEntries(Object.keys(accEarn).map((ss) => [ss, Object.fromEntries(EARNS.map((e) => [e.id, Object.fromEntries(DAYS_GRID.map((d) => [d, {
  coins: popW.reduce((s, p) => s + p.weight * mean(accEarn[ss][p.id][e.id].coinsAtDay[d]), 0) / wsum,
  gems: popW.reduce((s, p) => s + p.weight * mean(accEarn[ss][p.id][e.id].gemsAtDay[d]), 0) / wsum,
}]))]))]));
// catalog size in coins under each price/upgrade table: every coin-buyable standard item, bought and raised to Lv.3
out.catalog = Object.fromEntries(PRICE_TABLES.flatMap((p) => UPGRADE_RULES.map((u) => {
  let buy = 0, upg = 0;
  for (const i of SELL) { const c = coinPrice(i, p); if (c === null) continue; buy += c; upg += (upgPrice(i, p, u, 1) ?? 0) + (upgPrice(i, p, u, 2) ?? 0); }
  return [`${p.id}+${u.id}`, { items: SELL.filter((i) => coinPrice(i, p) !== null).length, buy, upgrade: upg, total: buy + upg }];
})));
out.draw = drawStudy();
out.gem = gemStudy();
out.abuse = abuseStudy();
out.protection = protectionStudy();
mkdirSync("docs/economy/results", { recursive: true });
writeFileSync(OUT, JSON.stringify(round(out)) + "\n"); // compact: the file is large
console.log(`wrote ${OUT} in ${((Date.now() - t0) / 1000).toFixed(0)}s`);

}
if (process.argv[1]?.endsWith("econ3-sim.ts")) main();