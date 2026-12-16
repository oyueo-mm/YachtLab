/**
 * QUEST-EXPAND-1 — integrated economy simulation (research only; nothing here grants, charges or changes a live value).
 *
 *   npx tsx scripts/economy/quest-expand-1-sim.ts [--users 40] [--out docs/economy/results/quest-expand-1.json]
 *
 * One behaviour log per simulated new member (ECON-2/3 `buildPath`: live `applyMatch` / `applyOffline` per match), then
 * the income streams are stacked in four scenarios and the days to reach item prices are measured on each:
 *   S0 현행            live base (matches, daily + weekly quests, existing achievements, C5 retention, welcome)
 *                      + 오늘의 퍼즐 3문제(10/20/35 + 전체 클리어 30) + 일일 도전(공식 10 + 연습 2회 5+5)
 *   S1 +퍼즐 4문제     S0 with PR #711 후보 B (쉬움·보통·보통·어려움) and PR #708 (하루 1회, 연습 보상 없음)
 *   S2 +광고 재도전    S1 + 보상형 광고 재도전(모의 설계값: 퍼즐당 1회·하루 2회, 시청 선택 확률 가정)
 *   S3 +퀘스트·업적    S2 + 확대 주간 풀(플레이 이력 기반 배정) + 월간 도전(×0.5, 코인만) + 신규 업적 34종
 * Retired features: the server AI mode no longer exists (D-1291/1292), so no persona plays it and no candidate refers to it.
 *
 * Assumptions that are NOT live data (also in docs/economy/QUEST-ACHIEVE-EXPAND-1.md §6):
 *  - persona activity / mode mix / skill tiers (event rates of `match-events.json`), new accounts only;
 *  - 오늘의 요트·퍼즐 참여율(DAILY_ENGAGE), 퍼즐 정답률(PR #711 문서의 캐주얼·중간·숙련 값), 연습 사용률, 광고 시청 선택률;
 *  - upper-bonus and score thresholds are sampled from the measured tier rates (the log's card has no upper cells);
 *  - nobody re-rolls quests (lower bound for every scenario) and the behaviour is fixed (no engagement response to quests);
 *  - days-to-reach = cumulative income >= list price, saving for that one item (spending is not simulated).
 * Evaluation seeds 6401..6403; the candidate pools were fixed before the first run.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import matchEvents from "../../src/economy/data/match-events.json";
import { hashSeed, mulberry32, normal } from "../../src/economy/rng";
import { ECONOMY, TIER_PRICES } from "../../src/economy/live/config";
import { APPROVED_POLICY, applyWeeklyStreak, claimAttendance, dailyPlayEligible, markActiveDay, newRetentionState } from "../../src/economy/retention/policy";
import { DAY, PERIOD, START, P, buildPath, type M, type Persona, type Tier } from "./econ2-sim";

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : d;
};
const USERS = Number(arg("users", "40"));
const OUT = arg("out", "docs/economy/results/quest-expand-1.json");
const SEEDS = [6401, 6402, 6403];
const mirror = (matchEvents as unknown as { mirror: Record<string, { meanTotal: number; sdTotal: number; events: Record<string, { p: number }> }> }).mirror;
const ev = (tier: Tier, k: string) => mirror[tier].events[k]?.p ?? 0;
const NEVER = 9999;

/* ------------------------------------------------------------------ personas (no server AI) ------------------------------------------------------------------ */
const NEW_MIX = { random: 0.45, offAi: 0.45, solo: 0.1 } as const;
const dow = (d: number) => ((d % 7) + 7) % 7;
const N = (id: string, label: string, pActive: (d: number) => number, meanMatches: number, tier: Tier, mix: Persona["mix"] = NEW_MIX) =>
  P({ id, label, member: true, existing: false, warmup: 0, tier, pActive, meanMatches, mix });
const PERSONAS: Persona[] = [
  N("m5", "하루 5분(주 4일)", () => 0.6, 1, "beginner"),
  N("m10", "하루 10분", () => 0.7, 1.3, "beginner"),
  N("m20", "하루 20분", () => 0.75, 2.5, "casual"),
  N("m30", "하루 30분", () => 0.75, 3.5, "casual"),
  N("m60", "하루 1시간", () => 0.85, 7, "intermediate", { random: 0.5, offAi: 0.35, solo: 0.1, friend: 0.05 }),
  N("m120", "하루 2시간", () => 0.9, 14, "intermediate", { random: 0.55, offAi: 0.3, friend: 0.15 }),
  N("m240", "하루 4시간 이상", () => 0.95, 28, "strong", { random: 0.6, offAi: 0.25, friend: 0.15 }),
  N("off", "오프라인만(AI·1인·로컬)", () => 0.75, 5, "casual", { offAi: 0.6, solo: 0.3, local: 0.1 }),
  N("quick", "빠른 대전만", () => 0.8, 8, "intermediate", { random: 1 }),
  N("w1", "주 1회(토요일)", (d) => (dow(d) === 5 ? 0.9 : 0), 5, "casual"),
];
/** ASSUMPTION: share of active days on which the player also does the day's 오늘의 요트 / 퍼즐. */
const DAILY_ENGAGE: Record<string, number> = { m5: 0.3, m10: 0.45, m20: 0.6, m30: 0.7, m60: 0.8, m120: 0.85, m240: 0.9, off: 0.5, quick: 0.5, w1: 0.8 };
/** PR #711 PUZZLE-4-SIMULATION solve rates (assumed, not measured): casual / middle / skilled for 쉬움·보통·어려움. */
const SOLVE: Record<Tier, [number, number, number]> = { beginner: [0.8, 0.5, 0.25], casual: [0.8, 0.5, 0.25], intermediate: [0.9, 0.65, 0.4], strong: [0.97, 0.85, 0.65] };
const PUZZLE_PAY = { easy: 10, normal: 20, hard: 35, allClear: 30 }; // DAILY_PUZZLE_REWARDS
const CHALLENGE = { official: 10, extra1: 5, extra2: 5 }; // DAILY_CHALLENGE_REWARDS (extras stop with PR #708)
const PRACTICE_USE = 0.3; // ASSUMPTION: share of challenge days that also use both practice runs
const RETRY = { perDay: 2, watch: Number(arg("watch", "0.5")), gain: 0.25 }; // ASSUMPTION: watch-the-ad probability, success = min(0.9, p + gain)

/* ------------------------------------------------------------------ per-day facts ------------------------------------------------------------------ */
type Day = {
  rel: number; month: string; matches: M[]; active: boolean; practice: boolean;
  dy: boolean; dyScore: number;
  solved: boolean[]; // B (4 puzzles), easy · normal · normal2 · hard
  retrySolved: boolean[]; retries: number;
  ups: number;
};
const kstMonth = (rel: number) => new Date(START + rel * DAY + 9 * 3600_000).toISOString().slice(0, 7);
const countable = (m: M) => m.countable && !m.capped;
const online = (m: M) => m.mode === "random" || m.mode === "friend";

type Agg = {
  play: number; days: number; win: number; full: number; large: number; small: number; four: number; yacht: number; spMask: number;
  aiPlay: number; friend: number; random: number; solo: number; upper: number; s180: number; s200: number; s220: number; s250: number; streak3: boolean;
  dy: number; dyS200: number; pz: number; pzClear: number; pzDay3: number; modeCnt: Record<string, number>;
};
const bits = (n: number) => { let c = 0; for (let x = n; x; x &= x - 1) c++; return c; };
const modeKinds = (a: Agg) => Object.values(a.modeCnt).filter((n) => n > 0).length;
function aggregate(days: Day[]): Agg {
  const a: Agg = { play: 0, days: 0, win: 0, full: 0, large: 0, small: 0, four: 0, yacht: 0, spMask: 0, aiPlay: 0, friend: 0, random: 0, solo: 0, upper: 0, s180: 0, s200: 0, s220: 0, s250: 0, streak3: false, dy: 0, dyS200: 0, pz: 0, pzClear: 0, pzDay3: 0, modeCnt: {} };
  let run = 0;
  for (const d of days) {
    if (d.dy) {
      a.dy++;
      if (d.dyScore >= 200) a.dyS200++;
      const n = d.solved.filter(Boolean).length;
      a.pz += n;
      if (n === d.solved.length) a.pzClear++;
      if (n >= 3) a.pzDay3++;
    }
    if (!d.matches.some(countable)) continue;
    a.days++;
    for (const m of d.matches) {
      if (!countable(m)) continue;
      a.play++;
      a.modeCnt[m.mode] = (a.modeCnt[m.mode] ?? 0) + 1;
      if (m.mode === "offAi") a.aiPlay++;
      if (m.mode === "friend") a.friend++;
      if (m.mode === "random") a.random++;
      if (m.mode === "solo") a.solo++;
      if (!online(m)) continue;
      if (m.win) a.win++;
      const c = m.input?.card;
      if (c) {
        if ((c.full ?? 0) > 0) { a.full++; a.spMask |= 1; }
        if ((c.small ?? 0) > 0) { a.small++; a.spMask |= 2; }
        if ((c.large ?? 0) > 0) { a.large++; a.spMask |= 4; }
        if ((c.four ?? 0) > 0) { a.four++; a.spMask |= 8; }
        if ((c.yacht ?? 0) > 0) { a.yacht++; a.spMask |= 16; }
      }
      const s = m.input?.score ?? 0;
      if (m.completed) {
        if (s >= 180) a.s180++;
        if (s >= 200) a.s200++;
        if (s >= 220) a.s220++;
        if (s >= 250) a.s250++;
      }
      if (m.mode === "random" && m.completed) { run = m.win ? run + 1 : 0; if (run >= 3) a.streak3 = true; }
    }
    a.upper += d.ups;
  }
  return a;
}

/* ------------------------------------------------------------------ quest definitions ------------------------------------------------------------------ */
type QDef = { id: string; d: 0 | 1 | 2; family: string; label: string; val: (a: Agg) => number; target: number; cur?: boolean };
const Q = (id: string, d: 0 | 1 | 2, family: string, label: string, val: (a: Agg) => number, target: number, cur = false): QDef => ({ id, d, family, label, val, target, cur });
const WEEKLY: QDef[] = [
  // current 10 (ids, counts and rewards unchanged)
  Q("w.play15", 0, "play", "경기 15회 완료", (a) => a.play, 15, true),
  Q("w.days5", 0, "days", "5일 플레이", (a) => a.days, 5, true),
  Q("w.days4", 0, "days", "4일 플레이", (a) => a.days, 4, true),
  Q("w.full8", 0, "full", "풀 하우스 8회", (a) => a.full, 8, true),
  Q("w.any25", 1, "play", "아무 모드 경기 25회", (a) => a.play, 25, true),
  Q("w.win7", 1, "win", "7승", (a) => a.win, 7, true),
  Q("w.yacht2", 1, "yacht", "요트 2회", (a) => a.yacht, 2, true),
  Q("w.large8", 1, "large", "라지 스트레이트 8회", (a) => a.large, 8, true),
  Q("w.win12", 2, "win", "12승", (a) => a.win, 12, true),
  Q("w.yacht4", 2, "yacht", "요트 4회", (a) => a.yacht, 4, true),
  // new easy
  Q("w.mode3", 0, "modes", "서로 다른 모드 3종 경기", (a) => modeKinds(a), 3),
  Q("w.ai3", 0, "ai", "오프라인 AI 대전 3회 완료", (a) => a.aiPlay, 3),
  Q("w.solo5", 0, "solo", "1인 플레이 5회", (a) => a.solo, 5),
  Q("w.friend2", 0, "friend", "친구 대전 2회 완료", (a) => a.friend, 2),
  Q("w.dy3", 0, "daily", "오늘의 요트 3일 도전", (a) => a.dy, 3),
  Q("w.pz5", 0, "daily", "오늘의 퍼즐 5문제 정답", (a) => a.pz, 5),
  Q("w.small6", 0, "small", "스몰 스트레이트 6회", (a) => a.small, 6),
  // new normal
  Q("w.upper2", 1, "upper", "상단 보너스 2회", (a) => a.upper, 2),
  Q("w.s180x2", 1, "score", "180점 이상 2회", (a) => a.s180, 2),
  Q("w.sp4", 1, "special", "서로 다른 족보 4종 달성", (a) => bits(a.spMask), 4),
  Q("w.win3", 1, "win", "3승", (a) => a.win, 3),
  Q("w.rand8", 1, "random", "빠른 대전 8회 완료", (a) => a.random, 8),
  Q("w.pzday2", 1, "daily", "오늘의 퍼즐 3문제 이상 정답한 날 2일", (a) => a.pzDay3, 2),
  // new hard
  Q("w.s220", 2, "score", "220점 이상 1회", (a) => a.s220, 1),
  Q("w.s200x3", 2, "score", "200점 이상 3회", (a) => a.s200, 3),
  Q("w.upper4", 2, "upper", "상단 보너스 4회", (a) => a.upper, 4),
  Q("w.sp5", 2, "special", "한 주에 5가지 족보를 모두 달성", (a) => bits(a.spMask), 5),
  Q("w.streak3", 2, "win", "빠른 대전 3연승", (a) => (a.streak3 ? 1 : 0), 1),
];
const MONTHLY: QDef[] = [
  Q("m.days12", 0, "days", "12일 플레이", (a) => a.days, 12),
  Q("m.play40", 0, "play", "경기 40회 완료", (a) => a.play, 40),
  Q("m.dy10", 0, "daily", "오늘의 요트 10일 도전", (a) => a.dy, 10),
  Q("m.mode4", 1, "modes", "서로 다른 모드 4종 경기", (a) => modeKinds(a), 4),
  Q("m.win15", 1, "win", "15승", (a) => a.win, 15),
  Q("m.pzday6", 1, "daily", "오늘의 퍼즐 3문제 이상 정답한 날 6일", (a) => a.pzDay3, 6),
  Q("m.s180x8", 1, "score", "180점 이상 8회", (a) => a.s180, 8),
  Q("m.upper10", 2, "upper", "상단 보너스 10회", (a) => a.upper, 10),
  Q("m.s220x3", 2, "score", "220점 이상 3회", (a) => a.s220, 3),
  Q("m.yacht6", 2, "yacht", "요트 6회", (a) => a.yacht, 6),
  Q("m.s250", 2, "score", "250점 이상 1회", (a) => a.s250, 1),
];
const WEEKLY_PAY = ECONOMY.quests.weeklyCoins.map((c, i) => ({ c, g: ECONOMY.quests.weeklyGems[i] }));
const WEEKLY_ALL = ECONOMY.quests.weeklyAllBonus;
/** Monthly: ×0.5 of the research base (100/160/260 + 120), coins only (OWNER 12-16). */
const MONTHLY_PAY = [50, 80, 130];
const MONTHLY_ALL = 60;
const HIST_WEEKS = 4;

/** History-based assignment (OWNER 12-16): a candidate is offered only when the trailing weeks show the player reaches its target. */
function pickWeekly(r: () => number, history: Agg[], newPool: boolean): QDef[] {
  const cur = WEEKLY.filter((q) => q.cur);
  const chosen: QDef[] = [];
  for (const d of [0, 1, 2] as const) {
    let opts: QDef[] = [];
    if (newPool && history.length >= 2) {
      const h = history.slice(-HIST_WEEKS);
      opts = WEEKLY.filter((q) => q.d === d && !chosen.some((c) => c.family === q.family) && h.reduce((s, a) => s + q.val(a), 0) / h.length >= q.target);
    }
    if (!opts.length) opts = cur.filter((q) => q.d === d); // no history or nothing feasible: today's pool (unchanged behaviour)
    chosen.push(opts[Math.floor(r() * opts.length)]);
  }
  return chosen;
}
function pickMonthly(r: () => number, weeks: Agg[]): QDef[] | null {
  if (weeks.length < 4) return null;
  const h = weeks.slice(-8);
  const per = (q: QDef) => (h.reduce((s, a) => s + q.val(a), 0) / h.length) * 4.35;
  const chosen: QDef[] = [];
  for (const d of [0, 1, 2] as const) {
    const opts = MONTHLY.filter((q) => q.d === d && !chosen.some((c) => c.family === q.family) && per(q) >= q.target);
    if (!opts.length) return null; // no feasible candidate: the slot is not offered (nothing is taken away, nothing dead)
    chosen.push(opts[Math.floor(r() * opts.length)]);
  }
  return chosen;
}

/* ------------------------------------------------------------------ new achievements ------------------------------------------------------------------ */
type Ach = { id: string; group: string; label: string; E: number; key: string; count: number };
const ACH: Ach[] = [];
const addA = (group: string, key: string, steps: [number, number, string][], label: (n: number) => string) => {
  for (const [count, E, id] of steps) ACH.push({ id, group, label: label(count), E, key, count });
};
addA("오늘의 요트", "dy", [[1, 2, "dy.1"], [7, 9, "dy.7"], [30, 35, "dy.30"], [100, 120, "dy.100"], [250, 350, "dy.250"]], (n) => `오늘의 요트 ${n}일 도전 완료`);
addA("오늘의 요트", "dyS200", [[1, 8, "dy.s200.1"], [20, 120, "dy.s200.20"]], (n) => `오늘의 요트 200점 이상 ${n}회`);
addA("오늘의 퍼즐", "pz", [[1, 2, "pz.1"], [10, 14, "pz.10"], [50, 60, "pz.50"], [200, 230, "pz.200"], [600, 700, "pz.600"]], (n) => `오늘의 퍼즐 ${n}문제 정답`);
addA("오늘의 퍼즐", "pzClear", [[1, 7, "pz.clr.1"], [5, 33, "pz.clr.5"], [15, 100, "pz.clr.15"], [40, 267, "pz.clr.40"]], (n) => `오늘의 퍼즐 전부 정답 ${n}일`);
addA("모드 체험", "modes5", [[1, 30, "mode.all"]], () => "모든 모드(빠른 대전·친구·오프라인 AI·1인·로컬) 한 번씩 완료");
addA("족보", "small", [[25, 30, "sp.small.25"], [250, 260, "sp.small.250"]], (n) => `스몰 스트레이트 ${n}회`);
addA("족보", "four", [[10, 25, "sp.four.10"], [100, 220, "sp.four.100"]], (n) => `포커 ${n}회`);
addA("족보", "large", [[250, 300, "sp.large.250"]], (n) => `라지 스트레이트 ${n}회`);
addA("족보", "full", [[250, 280, "sp.full.250"]], (n) => `풀 하우스 ${n}회`);
addA("점수", "s180", [[25, 60, "sc.180.25"], [100, 230, "sc.180.100"]], (n) => `180점 이상 ${n}회`);
addA("점수", "s220", [[5, 70, "sc.220.5"], [25, 330, "sc.220.25"]], (n) => `220점 이상 ${n}회`);
addA("점수", "upper", [[25, 60, "sc.upper.25"], [50, 130, "sc.upper.50"]], (n) => `상단 보너스 ${n}회`);
addA("꾸준한 도전", "moAll", [[1, 60, "mo.all.1"], [6, 360, "mo.all.6"], [12, 700, "mo.all.12"]], (n) => `월간 도전 3칸 모두 완료 ${n}개월`);
addA("꾸준한 도전", "moAny", [[3, 45, "mo.any.3"], [12, 200, "mo.any.12"]], (n) => `월간 도전 ${n}칸 완료`);
const achReward = (E: number) => { const g = Math.min(100, Math.round(1.5 * Math.sqrt(E))); return { coins: g * 7, gems: Math.round(g * 0.5) }; };

/* ------------------------------------------------------------------ run ------------------------------------------------------------------ */
const SCEN = ["S0", "S1", "S2", "S3"] as const;
const PRICES = (Object.entries(TIER_PRICES) as [string, { coins: number; gems: number }][]).filter(([t]) => t !== "basic");
const LADDER = PRICES.filter(([t]) => ["rare", "epic", "legendary"].includes(t));
const GOALS: [string, number, number][] = [
  ...PRICES.map(([t, p]) => [t, p.coins, p.gems] as [string, number, number]),
  ["ladder", LADDER.reduce((s, [, p]) => s + p.coins, 0), LADDER.reduce((s, [, p]) => s + p.gems, 0)],
];
const reachDay = (cum: Float64Array, price: number) => { for (let d = 0; d < cum.length; d++) if (cum[d] >= price) return d + 1; return NEVER; };
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

type Streams = Record<string, { c: Float64Array; g: Float64Array }>;
type PersonaOut = {
  users: number; stream: Record<string, { c: number; g: number }>; scen: Record<string, { c: number; g: number }>;
  reachCoins: Record<string, Record<string, number[]>>; reachGems: Record<string, Record<string, number[]>>;
  weekly: { q0c: number; q1c: number; q0g: number; q1g: number; declined: number; n: number; fallback: number; weeks: number };
  ach: Record<string, { reached: number; coins: number; gems: number }>; monthlyAll: number; monthlyAny: number; monthlyOffered: number;
  comp: Record<string, number>;
};
const out: Record<string, PersonaOut> = {};

for (const persona of PERSONAS) {
  const o: PersonaOut = {
    users: 0, stream: {}, scen: {}, reachCoins: {}, reachGems: {}, weekly: { q0c: 0, q1c: 0, q0g: 0, q1g: 0, declined: 0, n: 0, fallback: 0, weeks: 0 },
    ach: Object.fromEntries(ACH.map((x) => [x.id, { reached: 0, coins: 0, gems: 0 }])), monthlyAll: 0, monthlyAny: 0, monthlyOffered: 0, comp: {},
  };
  for (const s of SCEN) { o.scen[s] = { c: 0, g: 0 }; o.reachCoins[s] = {}; o.reachGems[s] = {}; for (const [g] of GOALS) { o.reachCoins[s][g] = []; o.reachGems[s][g] = []; } }
  for (const seed of SEEDS) {
    for (let u = 0; u < USERS; u++) {
      o.users++;
      const path = buildPath(persona, seed, u);
      const r = mulberry32(hashSeed(seed, persona.id, u, "qx"));
      const st: Streams = {};
      const S = (k: string) => (st[k] ??= { c: new Float64Array(PERIOD), g: new Float64Array(PERIOD) });
      const add = (k: string, d: number, c: number, g = 0) => { if (d < 0 || d >= PERIOD || (!c && !g)) return; S(k).c[d] += c; S(k).g[d] += g; };
      /* ---- live base (as econ3 liveBase: matches, existing quests/achievements, C5 retention, welcome) ---- */
      let rs = newRetentionState();
      for (let d = 0; d < PERIOD; d++) {
        const log = path.days[d];
        if (!log.active) continue;
        if (APPROVED_POLICY.attendance) {
          const s = claimAttendance(rs, APPROVED_POLICY.attendance, START + d * DAY + 10 * 3600_000 - 60_000);
          rs = s.state;
          for (const g of s.grants) add("base.retention", d, g.coins, g.gems);
        }
        for (const m of log.matches as M[]) {
          add(online(m) ? "base.online" : "base.offline", d, m.liveCoins, m.liveGems);
          add("base.quest", d, m.liveQuestCoins, m.liveQuestGems);
          add("base.achievement", d, m.liveAchCoins, m.liveAchGems);
          if (m.input && m.countable) {
            if (APPROVED_POLICY.activity && dailyPlayEligible(m.input, { countable: m.countable, reason: m.reason })) { const s = markActiveDay(rs, APPROVED_POLICY.activity, m.endedAt); rs = s.state; for (const g of s.grants) add("base.retention", d, g.coins, g.gems); }
            if (APPROVED_POLICY.weeklyStreak) { const s = applyWeeklyStreak(rs, APPROVED_POLICY.weeklyStreak, m.input); rs = s.state; for (const g of s.grants) add("base.retention", d, g.coins, g.gems); }
          }
        }
      }
      const first = path.days.findIndex((l) => l.active);
      if (first >= 0) add("base.welcome", first, ECONOMY.newUser.coins, ECONOMY.newUser.gems);
      /* ---- daily content facts ---- */
      const p3 = SOLVE[persona.tier];
      const pB = [p3[0], p3[1], p3[1], p3[2]]; // 쉬움·보통·보통·어려움
      const days: Day[] = path.days.slice(0, PERIOD).map((dl, rel) => {
        const day: Day = { rel, month: kstMonth(rel), matches: dl.matches, active: dl.active, practice: false, dy: false, dyScore: 0, solved: [false, false, false, false], retrySolved: [false, false, false, false], retries: 0, ups: 0 };
        if (!dl.active) return day;
        if (r() < DAILY_ENGAGE[persona.id]) {
          day.dy = true;
          const m = mirror[persona.tier];
          day.dyScore = Math.max(40, Math.min(323, Math.round(m.meanTotal + m.sdTotal * normal(r))));
          day.practice = r() < PRACTICE_USE;
          const us = [r(), r(), r(), r()];
          day.solved = us.map((x, i) => x < pB[i]);
          // ad retry (S2): the player may watch an ad to retry a wrong puzzle once, at most RETRY.perDay a day
          day.retrySolved = [...day.solved];
          for (let i = 0; i < 4 && day.retries < RETRY.perDay; i++) {
            if (day.solved[i] || r() >= RETRY.watch) continue;
            day.retries++;
            if (r() < Math.min(0.9, pB[i] + RETRY.gain)) day.retrySolved[i] = true;
          }
        }
        for (const m of dl.matches) if (countable(m) && online(m) && m.completed && r() < ev(persona.tier, "upperBonus")) day.ups++;
        return day;
      });
      const pay4 = (x: boolean[]) => (x[0] ? PUZZLE_PAY.easy : 0) + (x[1] ? PUZZLE_PAY.normal : 0) + (x[2] ? PUZZLE_PAY.normal : 0) + (x[3] ? PUZZLE_PAY.hard : 0) + (x.every(Boolean) ? PUZZLE_PAY.allClear : 0);
      for (const day of days) {
        if (!day.dy) continue;
        const d = day.rel;
        // S0: 3 puzzles (쉬움·보통·어려움) + 일일 도전(공식 + 연습 2회)
        const s3 = [day.solved[0], day.solved[1], day.solved[3]];
        add("puzzle3", d, (s3[0] ? PUZZLE_PAY.easy : 0) + (s3[1] ? PUZZLE_PAY.normal : 0) + (s3[2] ? PUZZLE_PAY.hard : 0) + (s3.every(Boolean) ? PUZZLE_PAY.allClear : 0));
        add("challenge.cur", d, CHALLENGE.official + (day.practice ? CHALLENGE.extra1 + CHALLENGE.extra2 : 0));
        // S1: PR #711 candidate B + PR #708 (official only)
        add("puzzle4", d, pay4(day.solved));
        add("challenge.708", d, CHALLENGE.official);
        // S2: ad retry (extra coins beyond puzzle4, incl. the all-clear the retry completes)
        add("retry", d, pay4(day.retrySolved) - pay4(day.solved));
      }
      /* ---- weekly (new pool + history assignment) vs current pool ---- */
      const weeks = Math.floor(PERIOD / 7);
      const weekAgg: Agg[] = [];
      for (let w = 0; w < weeks; w++) weekAgg.push(aggregate(days.slice(w * 7, w * 7 + 7)));
      for (const qd of WEEKLY) o.comp[qd.id] = (o.comp[qd.id] ?? 0) + weekAgg.filter((a) => qd.val(a) >= qd.target).length;
      let u0 = 0, u1 = 0, ug0 = 0, ug1 = 0;
      for (let w = 0; w < weeks; w++) {
        const a = weekAgg[w];
        const pay = (slots: QDef[]) => {
          let done = 0, c = 0, g = 0;
          slots.forEach((qd, i) => { if (qd.val(a) >= qd.target) { done++; c += WEEKLY_PAY[i].c; g += WEEKLY_PAY[i].g; } });
          if (done === 3) { c += WEEKLY_ALL.coins; g += WEEKLY_ALL.gems; }
          return { c, g };
        };
        const history = weekAgg.slice(0, w);
        const s0 = pickWeekly(r, history, false), s1 = pickWeekly(r, history, true);
        if (s1.every((x) => x.cur)) o.weekly.fallback++;
        const p0 = pay(s0), p1 = pay(s1);
        u0 += p0.c; u1 += p1.c; ug0 += p0.g; ug1 += p1.g;
        add("weekly.delta", w * 7 + 6, p1.c - p0.c, p1.g - p0.g);
      }
      o.weekly.q0c += u0; o.weekly.q1c += u1; o.weekly.q0g += ug0; o.weekly.q1g += ug1; o.weekly.n++; o.weekly.weeks += weeks;
      if (u1 < 0.95 * u0) o.weekly.declined++; // a user is "below" only beyond a 5% dip (a single slot swing is noise)
      /* ---- monthly (coins only) ---- */
      const months = [...new Set(days.map((d) => d.month))];
      const moDone: [number, number][] = []; // [day, slotsDone]
      for (const mo of months) {
        const md = days.filter((d) => d.month === mo);
        if (md.length < 25) continue;
        const startWeek = Math.floor(md[0].rel / 7);
        const slots = pickMonthly(r, weekAgg.slice(0, startWeek));
        if (!slots) continue;
        o.monthlyOffered++;
        const a = aggregate(md);
        let nDone = 0, c = 0;
        slots.forEach((qd, i) => { if (qd.val(a) >= qd.target) { nDone++; c += MONTHLY_PAY[i]; } });
        if (nDone === 3) { c += MONTHLY_ALL; o.monthlyAll++; }
        o.monthlyAny += nDone;
        const endDay = md[md.length - 1].rel;
        add("monthly", endDay, c, 0);
        moDone.push([endDay, nDone]);
      }
      /* ---- new achievements (daily counters, paid on the day the counter reaches the threshold) ---- */
      const run: Record<string, number> = { dy: 0, dyS200: 0, pz: 0, pzClear: 0, modes5: 0, small: 0, four: 0, large: 0, full: 0, s180: 0, s220: 0, upper: 0, moAll: 0, moAny: 0 };
      const modeSeen = new Set<string>();
      const got = new Set<string>();
      for (let d = 0; d < PERIOD; d++) {
        const a = aggregate([days[d]]);
        for (const k of ["dy", "dyS200", "pz", "pzClear", "small", "four", "large", "full", "s180", "s220", "upper"] as const) run[k] += (a as unknown as Record<string, number>)[k] ?? 0;
        for (const [m, n] of Object.entries(a.modeCnt)) if (n > 0) modeSeen.add(m);
        run.modes5 = modeSeen.size >= 5 ? 1 : 0;
        for (const [ed, nDone] of moDone) if (ed === d) { run.moAny += nDone; if (nDone === 3) run.moAll++; }
        for (const x of ACH) {
          if (got.has(x.id) || run[x.key] < x.count) continue;
          got.add(x.id);
          const rw = achReward(x.E);
          add("achievement.new", d, rw.coins, rw.gems);
          o.ach[x.id].reached++; o.ach[x.id].coins += rw.coins; o.ach[x.id].gems += rw.gems;
        }
      }
      /* ---- scenarios ---- */
      const baseKeys = Object.keys(st).filter((k) => k.startsWith("base."));
      const members: Record<(typeof SCEN)[number], string[]> = {
        S0: [...baseKeys, "puzzle3", "challenge.cur"],
        S1: [...baseKeys, "puzzle4", "challenge.708"],
        S2: [...baseKeys, "puzzle4", "challenge.708", "retry"],
        S3: [...baseKeys, "puzzle4", "challenge.708", "retry", "weekly.delta", "monthly", "achievement.new"],
      };
      for (const k of Object.keys(st)) { const e = (o.stream[k] ??= { c: 0, g: 0 }); e.c += st[k].c.reduce((s, x) => s + x, 0); e.g += st[k].g.reduce((s, x) => s + x, 0); }
      for (const sc of SCEN) {
        const cum = new Float64Array(PERIOD), gum = new Float64Array(PERIOD);
        let c = 0, g = 0;
        for (let d = 0; d < PERIOD; d++) {
          for (const k of members[sc]) { if (st[k]) { c += st[k].c[d]; g += st[k].g[d]; } }
          cum[d] = c; gum[d] = g;
        }
        o.scen[sc].c += c; o.scen[sc].g += g;
        for (const [gname, pc, pg] of GOALS) { o.reachCoins[sc][gname].push(reachDay(cum, pc)); o.reachGems[sc][gname].push(reachDay(gum, pg)); }
      }
    }
  }
  out[persona.id] = o;
}

/* ------------------------------------------------------------------ report ------------------------------------------------------------------ */
const avg = (x: number, n: number) => Math.round(x / n);
const rows = PERSONAS.map((p) => {
  const o = out[p.id];
  const n = o.users;
  const reach = (m: Record<string, Record<string, number[]>>) => Object.fromEntries(SCEN.map((s) => [s, Object.fromEntries(GOALS.map(([gname]) => { const xs = m[s][gname]; return [gname, { p50: q(xs, 0.5) >= NEVER ? null : q(xs, 0.5), p25: q(xs, 0.25) >= NEVER ? null : q(xs, 0.25), unreached: +(xs.filter((x) => x >= NEVER).length / xs.length).toFixed(2) }]; }))]));
  return {
    id: p.id, label: p.label, users: n,
    scenarios: Object.fromEntries(SCEN.map((s) => [s, { coins: avg(o.scen[s].c, n), gems: +(o.scen[s].g / n).toFixed(1) }])),
    streams: Object.fromEntries(Object.entries(o.stream).map(([k, v]) => [k, { coins: avg(v.c, n), gems: +(v.g / n).toFixed(1) }])),
    weekly: { current: { coins: avg(o.weekly.q0c, n), gems: +(o.weekly.q0g / n).toFixed(1) }, historyBased: { coins: avg(o.weekly.q1c, n), gems: +(o.weekly.q1g / n).toFixed(1) }, usersBelowCurrent: +(o.weekly.declined / n).toFixed(3), fallbackWeeks: +(o.weekly.fallback / o.weekly.weeks).toFixed(2) },
    monthly: { offeredPerYear: +(o.monthlyOffered / n).toFixed(1), allClearPerYear: +(o.monthlyAll / n).toFixed(2), slotsDonePerYear: +(o.monthlyAny / n).toFixed(1) },
    reachCoinDays: reach(o.reachCoins), reachGemDays: reach(o.reachGems),
    completion: Object.fromEntries(WEEKLY.map((x) => [x.id, +(o.comp[x.id] / o.weekly.weeks).toFixed(3)])),
  };
});
mkdirSync("docs/economy/results", { recursive: true });
const achCatalog = ACH.map((x) => ({ ...x, ...achReward(x.E), reachedShare: Object.fromEntries(PERSONAS.map((p) => [p.id, +(out[p.id].ach[x.id].reached / out[p.id].users).toFixed(2)])) }));
writeFileSync(OUT, JSON.stringify({
  seeds: SEEDS, usersPerSeed: USERS, goals: GOALS.map(([g, c, gm]) => ({ goal: g, coins: c, gems: gm })),
  assumptions: { dailyEngage: DAILY_ENGAGE, solve: SOLVE, practiceUse: PRACTICE_USE, retry: RETRY, historyWeeks: HIST_WEEKS },
  weekly: WEEKLY.map(({ val, ...x }) => x), monthly: MONTHLY.map(({ val, ...x }) => x), monthlyPay: MONTHLY_PAY, monthlyAll: MONTHLY_ALL, rows, achievements: achCatalog,
}, null, 1));
const f = (n: number) => String(n).padStart(7);
console.log("persona   S0 coins/gems      S1        S2        S3     | weekly cur→hist (coins), users below | reach 영웅 p50 days S0 S1 S2 S3");
for (const r of rows) console.log(r.id.padEnd(7), SCEN.map((s) => `${f(r.scenarios[s].coins)}/${String(Math.round(r.scenarios[s].gems)).padEnd(5)}`).join(" "), "|", f(r.weekly.current.coins), "→", f(r.weekly.historyBased.coins), (r.weekly.usersBelowCurrent * 100).toFixed(0) + "%", "|", SCEN.map((s) => String(r.reachCoinDays[s].epic.p50 ?? "-").padStart(4)).join(" "));
console.log("wrote", OUT, "achievements", ACH.length, "coins", ACH.reduce((s, x) => s + achReward(x.E).coins, 0), "gems", ACH.reduce((s, x) => s + achReward(x.E).gems, 0));
