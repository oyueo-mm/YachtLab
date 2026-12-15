/**
 * QUEST-EXPAND-1 — weekly / monthly quest pool expansion and new achievements: issuance simulation (research only).
 * Nothing here grants, charges or changes a live value. Reuses the ECON-2/3 behaviour logs (`buildPath`, live
 * `applyMatch` / `applyOffline` per match) and evaluates candidate quests and achievements on the SAME logs.
 *
 *   npx tsx scripts/economy/quest-expand-1-sim.ts [--users 40] [--out docs/economy/results/quest-expand-1.json]
 *
 * Assumptions that are NOT live data (reported as such in docs/economy/QUEST-ACHIEVE-EXPAND-1.md):
 *  - persona activity / mode mix (econ3 style, new accounts), skill tiers and the event rates of `match-events.json`;
 *  - 오늘의 요트 / 오늘의 퍼즐 participation per active day (`DAILY_ENGAGE`), puzzle solve rates, the 4-puzzle day;
 *  - upper-bonus and score thresholds are sampled from the measured tier rates (the behaviour log's card has no upper cells);
 *  - nobody re-rolls quests (lower bound for completion), nobody buys with the coins here (issuance only).
 * Seeds: evaluation 6401..6403 (never used to shape the candidates; the pools were fixed before the first run).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { categories } from "../../src/engine";
import matchEvents from "../../src/economy/data/match-events.json";
import { hashSeed, mulberry32, normal } from "../../src/economy/rng";
import { ECONOMY, QUESTS } from "../../src/economy/live/config";
import { PERIOD, P, buildPath, type M, type Persona, type Tier } from "./econ2-sim";

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : d;
};
const USERS = Number(arg("users", "40"));
const OUT = arg("out", "docs/economy/results/quest-expand-1.json");
const SEEDS = [6401, 6402, 6403];
const mirror = (matchEvents as unknown as { mirror: Record<string, { meanTotal: number; sdTotal: number; events: Record<string, { p: number }> }> }).mirror;
const ev = (tier: Tier, k: string) => mirror[tier].events[k]?.p ?? 0;

/* ------------------------------------------------------------------ personas ------------------------------------------------------------------ */
const NEW_MIX = { random: 0.4, offAi: 0.4, solo: 0.1, ai: 0.1 } as const;
const dow = (d: number) => ((d % 7) + 7) % 7;
const N = (id: string, label: string, pActive: (d: number) => number, meanMatches: number, tier: Tier, mix: Persona["mix"] = NEW_MIX) =>
  P({ id, label, member: true, existing: false, warmup: 0, tier, pActive, meanMatches, mix });
const PERSONAS: Persona[] = [
  N("m5", "하루 5분(주 4일)", () => 0.6, 1, "beginner"),
  N("m10", "하루 10분", () => 0.7, 1.3, "beginner"),
  N("m20", "하루 20분", () => 0.75, 2.5, "casual"),
  N("m30", "하루 30분", () => 0.75, 3.5, "casual"),
  N("m60", "하루 1시간", () => 0.85, 7, "intermediate", { random: 0.5, offAi: 0.3, solo: 0.1, ai: 0.1 }),
  N("m120", "하루 2시간", () => 0.9, 14, "intermediate", { random: 0.55, offAi: 0.25, friend: 0.1, ai: 0.1 }),
  N("m240", "하루 4시간 이상", () => 0.95, 28, "strong", { random: 0.6, offAi: 0.2, friend: 0.1, ai: 0.1 }),
  N("off", "오프라인만(AI·1인·로컬)", () => 0.75, 5, "casual", { offAi: 0.6, solo: 0.3, local: 0.1 }),
  N("quick", "빠른 대전만", () => 0.8, 8, "intermediate", { random: 1 }),
  N("w1", "주 1회(토요일)", (d) => (dow(d) === 5 ? 0.9 : 0), 5, "casual"),
];
/** ASSUMPTION: share of active days on which the player also does the day's official 오늘의 요트 / 퍼즐. */
const DAILY_ENGAGE: Record<string, number> = { m5: 0.3, m10: 0.45, m20: 0.6, m30: 0.7, m60: 0.8, m120: 0.85, m240: 0.9, off: 0.5, quick: 0.5, w1: 0.8 };
const PUZZLE_SOLVE: Record<Tier, number> = { beginner: 0.75, casual: 0.85, intermediate: 0.92, strong: 0.96 };
const PUZZLES = 4;

/* ------------------------------------------------------------------ per-day facts ------------------------------------------------------------------ */
type Day = {
  rel: number; month: string; matches: M[]; active: boolean;
  dy: boolean; dyScore: number; pzSolved: number; pzClear: boolean;
  ups: number; ups_n: number; // upper bonus count
};
const kstMonth = (rel: number, start: number) => new Date(start + rel * 86_400_000 + 9 * 3600_000).toISOString().slice(0, 7);
const countable = (m: M) => m.countable && !m.capped;
const online = (m: M) => m.mode === "random" || m.mode === "friend" || m.mode === "ai";

/* ------------------------------------------------------------------ quest definitions ------------------------------------------------------------------ */
type Agg = {
  play: number; days: number; win: number; wins: number; full: number; large: number; small: number; four: number; yacht: number; spMask: number;
  modes: number; aiPlay: number; aiWinSrv: number; friend: number; random: number; solo: number;
  upper: number; offHard: number; s180: number; s200: number; s220: number; s250: number; streak3: boolean;
  dy: number; dyS200: number; pz: number; pzClear: number; modeCnt: Record<string, number>;
};
type QDef = { id: string; period: "weekly" | "monthly"; d: 0 | 1 | 2; family: string; label: string; cur?: boolean; needs?: string[]; opt?: boolean; done: (a: Agg) => boolean };
const bits = (n: number) => { let c = 0; for (let x = n; x; x &= x - 1) c++; return c; };
const W = (id: string, d: 0 | 1 | 2, family: string, label: string, done: (a: Agg) => boolean, cur = false, extra: { needs?: string[]; opt?: boolean } = {}): QDef => ({ id, period: "weekly", d, family, label, done, cur, ...extra });
const MQ = (id: string, d: 0 | 1 | 2, family: string, label: string, done: (a: Agg) => boolean): QDef => ({ id, period: "monthly", d, family, label, done });
const modeKinds = (a: Agg) => Object.values(a.modeCnt).filter((n) => n > 0).length;
const ONLINE_ONLY = new Set(["w.full8", "w.win7", "w.yacht2", "w.large8", "w.win12", "w.yacht4", "w.small6", "w.upper2", "w.s180x2", "w.sp4", "w.win3", "w.s220", "w.s200x3", "w.upper4", "w.sp5", "w.streak3"]);
const WEEKLY_RAW: QDef[] = [
  // existing 10 (ids and counts unchanged)
  W("w.play15", 0, "play", "경기 15회 완료", (a) => a.play >= 15, true),
  W("w.days5", 0, "days", "5일 플레이", (a) => a.days >= 5, true),
  W("w.days4", 0, "days", "4일 플레이", (a) => a.days >= 4, true),
  W("w.full8", 0, "full", "풀 하우스 8회", (a) => a.full >= 8, true),
  W("w.any25", 1, "play", "아무 모드 경기 25회", (a) => a.play >= 25, true),
  W("w.win7", 1, "win", "7승", (a) => a.win >= 7, true),
  W("w.yacht2", 1, "yacht", "요트 2회", (a) => a.yacht >= 2, true),
  W("w.large8", 1, "large", "라지 스트레이트 8회", (a) => a.large >= 8, true),
  W("w.win12", 2, "win", "12승", (a) => a.win >= 12, true),
  W("w.yacht4", 2, "yacht", "요트 4회", (a) => a.yacht >= 4, true),
  // new easy
  W("w.mode3", 0, "modes", "서로 다른 모드 3종 경기", (a) => modeKinds(a) >= 3),
  W("w.ai3", 0, "ai", "AI 대전 3회 완료", (a) => a.aiPlay >= 3, false, { needs: ["ai", "offAi"] }),
  W("w.solo5", 0, "solo", "1인 플레이 5회", (a) => a.solo >= 5, false, { needs: ["solo"] }),
  W("w.friend2", 0, "friend", "친구 대전 2회 완료", (a) => a.friend >= 2, false, { needs: ["friend"] }),
  W("w.dy3", 0, "daily", "오늘의 요트 3일 도전", (a) => a.dy >= 3),
  W("w.pz5", 0, "daily", "오늘의 퍼즐 5문제 정답", (a) => a.pz >= 5),
  W("w.small6", 0, "small", "스몰 스트레이트 6회", (a) => a.small >= 6),
  // new normal
  W("w.upper2", 1, "upper", "상단 보너스 2회", (a) => a.upper >= 2),
  W("w.s180x2", 1, "score", "180점 이상 2회", (a) => a.s180 >= 2),
  W("w.sp4", 1, "special", "서로 다른 족보 4종 달성", (a) => bits(a.spMask) >= 4),
  W("w.win3", 1, "win", "3승", (a) => a.win >= 3),
  W("w.rand8", 1, "random", "빠른 대전 8회 완료", (a) => a.random >= 8, false, { needs: ["random"] }),
  // optional (needs an OWNER policy decision: verified offline-AI wins feed quests)
  W("w.off1", 1, "offwin", "오프라인 어려움 이상 AI에게 1승", (a) => a.offHard >= 1, false, { needs: ["offAi"], opt: true }),
  W("w.off3", 2, "offwin", "오프라인 어려움 이상 AI에게 3승", (a) => a.offHard >= 3, false, { needs: ["offAi"], opt: true }),
  W("w.pzclr2", 1, "daily", "오늘의 퍼즐 전부 정답 2일", (a) => a.pzClear >= 2),
  // new hard
  W("w.s220", 2, "score", "220점 이상 1회", (a) => a.s220 >= 1),
  W("w.s200x3", 2, "score", "200점 이상 3회", (a) => a.s200 >= 3),
  W("w.upper4", 2, "upper", "상단 보너스 4회", (a) => a.upper >= 4),
  W("w.sp5", 2, "special", "한 주에 5가지 족보를 모두 달성", (a) => bits(a.spMask) >= 5),
  W("w.streak3", 2, "win", "빠른 대전 3연승", (a) => a.streak3),
];
const WEEKLY: QDef[] = WEEKLY_RAW.map((q) => (ONLINE_ONLY.has(q.id) ? { ...q, needs: ["random", "friend", "ai"] } : q));
const MONTHLY: QDef[] = [
  MQ("m.days12", 0, "days", "12일 플레이", (a) => a.days >= 12),
  MQ("m.play40", 0, "play", "경기 40회 완료", (a) => a.play >= 40),
  MQ("m.dy10", 0, "daily", "오늘의 요트 10일 도전", (a) => a.dy >= 10),
  MQ("m.mode4", 1, "modes", "서로 다른 모드 4종 경기", (a) => modeKinds(a) >= 4),
  MQ("m.win15", 1, "win", "15승", (a) => a.win >= 15),
  MQ("m.pzclr8", 1, "daily", "오늘의 퍼즐 전부 정답 8일", (a) => a.pzClear >= 8),
  MQ("m.s180x8", 1, "score", "180점 이상 8회", (a) => a.s180 >= 8),
  MQ("m.upper10", 2, "upper", "상단 보너스 10회", (a) => a.upper >= 10),
  MQ("m.s220x3", 2, "score", "220점 이상 3회", (a) => a.s220 >= 3),
  MQ("m.yacht6", 2, "yacht", "요트 6회", (a) => a.yacht >= 6),
  MQ("m.s250", 2, "score", "250점 이상 1회", (a) => a.s250 >= 1),
];
/** Current rewards by slot position (weekly: live config; monthly: candidate base, scaled by `MONTHLY_SCALE`). */
const WEEKLY_PAY = ECONOMY.quests.weeklyCoins.map((c, i) => ({ c, g: ECONOMY.quests.weeklyGems[i] }));
const WEEKLY_ALL = ECONOMY.quests.weeklyAllBonus;
const MONTHLY_BASE = [{ c: 100, g: 2 }, { c: 160, g: 4 }, { c: 260, g: 6 }];
const MONTHLY_ALL = { c: 120, g: 6 };
const MONTHLY_SCALES = [0.5, 1, 1.5];

/* ------------------------------------------------------------------ aggregation ------------------------------------------------------------------ */
function aggregate(days: Day[], tier: Tier): Agg {
  const a: Agg = { play: 0, days: 0, win: 0, wins: 0, full: 0, large: 0, small: 0, four: 0, yacht: 0, spMask: 0, modes: 0, aiPlay: 0, aiWinSrv: 0, friend: 0, random: 0, solo: 0, upper: 0, offHard: 0, s180: 0, s200: 0, s220: 0, s250: 0, streak3: false, dy: 0, dyS200: 0, pz: 0, pzClear: 0, modeCnt: {} };
  let run = 0;
  for (const d of days) {
    if (d.dy) { a.dy++; if (d.dyScore >= 200) a.dyS200++; }
    a.pz += d.pzSolved;
    if (d.pzClear) a.pzClear++;
    if (!d.matches.some(countable)) continue;
    a.days++;
    for (const m of d.matches) {
      if (!countable(m)) continue;
      a.play++;
      a.modeCnt[m.mode] = (a.modeCnt[m.mode] ?? 0) + 1;
      if (m.mode === "ai" || m.mode === "offAi") a.aiPlay++;
      if (m.mode === "friend") a.friend++;
      if (m.mode === "random") a.random++;
      if (m.mode === "solo") a.solo++;
      if (m.mode === "offAi" && m.win && m.diff >= 3) a.offHard++;
      if (online(m)) {
        if (m.win) { a.win++; if (m.mode === "ai") a.aiWinSrv++; }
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
    }
    a.upper += d.ups;
  }
  void tier;
  return a;
}

/* ------------------------------------------------------------------ run ------------------------------------------------------------------ */
type Acc = { weeks: number; q0c: number; q0g: number; q1c: number; q1g: number; qoc: number; qog: number; mo: Record<string, { c: number; g: number; all: number }>; comp: Record<string, number>; live: { match: number; quest: number; ach: number; gemsAch: number } };
const out: Record<string, Acc & { users: number; ach: Record<string, { reached: number; coins: number; gems: number }> }> = {};

/* new achievements (key counters evaluated on the 365-day log; reward by the live formula gems = round(1.5√E), coins = 7·gems, A2 scale coins×1 gems×0.5) */
type Ach = { id: string; group: string; label: string; E: number; key: string; count: number };
const ACH: Ach[] = [];
const addA = (group: string, key: string, steps: [number, number, string][], label: (n: number) => string) => {
  for (const [count, E, id] of steps) ACH.push({ id, group, label: label(count), E, key, count });
};
addA("오늘의 요트", "dy", [[1, 2, "dy.1"], [7, 9, "dy.7"], [30, 35, "dy.30"], [100, 120, "dy.100"], [250, 350, "dy.250"]], (n) => `오늘의 요트 ${n}일 도전 완료`);
addA("오늘의 요트", "dyS200", [[1, 8, "dy.s200.1"], [20, 120, "dy.s200.20"]], (n) => `오늘의 요트 200점 이상 ${n}회`);
addA("오늘의 퍼즐", "pz", [[1, 2, "pz.1"], [10, 14, "pz.10"], [50, 60, "pz.50"], [200, 230, "pz.200"], [600, 700, "pz.600"]], (n) => `오늘의 퍼즐 ${n}문제 정답`);
addA("오늘의 퍼즐", "pzClear", [[1, 4, "pz.clr.1"], [10, 40, "pz.clr.10"], [50, 170, "pz.clr.50"], [150, 520, "pz.clr.150"]], (n) => `오늘의 퍼즐 전부 정답 ${n}일`);
addA("모드 체험", "modes6", [[1, 30, "mode.all"]], () => "모든 모드(빠른 대전·친구·서버 AI·오프라인 AI·1인·로컬) 한 번씩 완료");
addA("족보", "small", [[25, 30, "sp.small.25"], [250, 260, "sp.small.250"]], (n) => `스몰 스트레이트 ${n}회`);
addA("족보", "four", [[10, 25, "sp.four.10"], [100, 220, "sp.four.100"]], (n) => `포커 ${n}회`);
addA("족보", "large", [[250, 300, "sp.large.250"]], (n) => `라지 스트레이트 ${n}회`);
addA("족보", "full", [[250, 280, "sp.full.250"]], (n) => `풀 하우스 ${n}회`);
addA("점수", "s180", [[25, 60, "sc.180.25"], [100, 230, "sc.180.100"]], (n) => `180점 이상 ${n}회`);
addA("점수", "s220", [[5, 70, "sc.220.5"], [25, 330, "sc.220.25"]], (n) => `220점 이상 ${n}회`);
addA("점수", "upper", [[25, 60, "sc.upper.25"], [50, 130, "sc.upper.50"]], (n) => `상단 보너스 ${n}회`);
addA("꾸준한 도전", "moAll", [[1, 60, "mo.all.1"], [6, 360, "mo.all.6"], [12, 700, "mo.all.12"]], (n) => `월간 퀘스트 모두 완료 ${n}개월`);
addA("꾸준한 도전", "moAny", [[3, 45, "mo.any.3"], [12, 200, "mo.any.12"]], (n) => `월간 퀘스트 ${n}개 완료`);
const achReward = (E: number) => { const g = Math.min(100, Math.round(1.5 * Math.sqrt(E))); return { coins: g * 7, gems: Math.round(g * 0.5) }; };

for (const persona of PERSONAS) {
  const acc: Acc = { weeks: 0, q0c: 0, q0g: 0, q1c: 0, q1g: 0, qoc: 0, qog: 0, mo: {}, comp: {}, live: { match: 0, quest: 0, ach: 0, gemsAch: 0 } };
  const achTot: Record<string, { reached: number; coins: number; gems: number }> = Object.fromEntries(ACH.map((x) => [x.id, { reached: 0, coins: 0, gems: 0 }]));
  for (const sc of MONTHLY_SCALES) acc.mo[String(sc)] = { c: 0, g: 0, all: 0 };
  let users = 0;
  for (const seed of SEEDS) {
    for (let u = 0; u < USERS; u++) {
      users++;
      const path = buildPath(persona, seed, u);
      const r = mulberry32(hashSeed(seed, persona.id, u, "qx"));
      const start = Date.parse("2027-01-04T00:00:00+09:00");
      const days: Day[] = path.days.slice(persona.warmup).map((dl, rel) => {
        const day: Day = { rel, month: kstMonth(rel, start), matches: dl.matches, active: dl.active, dy: false, dyScore: 0, pzSolved: 0, pzClear: false, ups: 0, ups_n: 0 };
        if (dl.active) {
          if (r() < DAILY_ENGAGE[persona.id]) {
            day.dy = true;
            const m = mirror[persona.tier];
            day.dyScore = Math.max(40, Math.min(323, Math.round(m.meanTotal + m.sdTotal * normal(r))));
            let solved = 0;
            for (let k = 0; k < PUZZLES; k++) if (r() < PUZZLE_SOLVE[persona.tier]) solved++;
            day.pzSolved = solved;
            day.pzClear = solved === PUZZLES;
          }
          for (const m of dl.matches) if (countable(m) && online(m) && m.completed && r() < ev(persona.tier, "upperBonus")) day.ups++;
        }
        return day;
      });
      for (const dl of path.days.slice(persona.warmup)) for (const m of dl.matches) { acc.live.quest += m.liveQuestCoins; acc.live.match += m.liveCoins; acc.live.ach += m.liveAchCoins; acc.live.gemsAch += m.liveAchGems; }
      /* ---- weekly ---- */
      const weeks = Math.floor(PERIOD / 7);
      const weekAgg: Agg[] = [];
      for (let w = 0; w < weeks; w++) weekAgg.push(aggregate(days.slice(w * 7, w * 7 + 7), persona.tier));
      for (const q of WEEKLY) acc.comp[q.id] = (acc.comp[q.id] ?? 0) + weekAgg.filter((a) => q.done(a)).length;
      const curPool = WEEKLY.filter((q) => q.cur);
      const eligible = (q: QDef) => !q.needs || q.needs.some((k) => (persona.mix as Record<string, number>)[k] > 0);
      const pick = (pool: QDef[], family: boolean, rr: () => number) => {
        const chosen: QDef[] = [];
        for (const d of [0, 1, 2] as const) {
          let opts = pool.filter((q) => q.d === d && (!family || eligible(q)) && !(family && chosen.some((c) => c.family === q.family)));
          if (!opts.length) opts = pool.filter((q) => q.d === d); // nothing eligible: keep today's behaviour (a dead slot the weekly re-roll can swap)
          chosen.push(opts[Math.floor(rr() * opts.length)]);
        }
        return chosen;
      };
      for (let w = 0; w < weeks; w++) {
        const a = weekAgg[w];
        acc.weeks++;
        for (const [pool, fam, key] of [[curPool, false, "q0"], [WEEKLY.filter((q) => !q.opt), true, "q1"], [WEEKLY, true, "q1o"]] as const) {
          const slots = pick([...pool], fam, r);
          let done = 0, c = 0, g = 0;
          slots.forEach((q, i) => { if (q.done(a)) { done++; c += WEEKLY_PAY[i].c; g += WEEKLY_PAY[i].g; } });
          if (done === 3) { c += WEEKLY_ALL.coins; g += WEEKLY_ALL.gems; }
          if (key === "q0") { acc.q0c += c; acc.q0g += g; } else if (key === "q1") { acc.q1c += c; acc.q1g += g; } else { acc.qoc += c; acc.qog += g; }
        }
      }
      /* ---- monthly ---- */
      const months = [...new Set(days.map((d) => d.month))];
      let moAll = 0, moAny = 0;
      for (const mo of months) {
        const md = days.filter((d) => d.month === mo);
        if (md.length < 25) continue; // partial first/last month is not counted
        const a = aggregate(md, persona.tier);
        const slots = pick(MONTHLY, true, r);
        const doneIdx = slots.map((q) => q.done(a));
        const nDone = doneIdx.filter(Boolean).length;
        moAny += nDone;
        if (nDone === 3) moAll++;
        for (const sc of MONTHLY_SCALES) {
          const t = acc.mo[String(sc)];
          doneIdx.forEach((ok, i) => { if (ok) { t.c += MONTHLY_BASE[i].c * sc; t.g += MONTHLY_BASE[i].g * sc; } });
          if (nDone === 3) { t.c += MONTHLY_ALL.c * sc; t.g += MONTHLY_ALL.g * sc; t.all++; }
        }
      }
      /* ---- achievements (new, one-time) ---- */
      const total = aggregate(days, persona.tier);
      const modeSeen = new Set(Object.entries(total.modeCnt).filter(([, n]) => n > 0).map(([k]) => k));
      const counters: Record<string, number> = { dy: total.dy, dyS200: total.dyS200, pz: total.pz, pzClear: total.pzClear, modes6: modeSeen.size >= 6 ? 1 : 0, small: total.small, four: total.four, large: total.large, full: total.full, s180: total.s180, s220: total.s220, upper: total.upper, moAll, moAny };
      for (const x of ACH) if ((counters[x.key] ?? 0) >= x.count) { const rw = achReward(x.E); const t = achTot[x.id]; t.reached++; t.coins += rw.coins; t.gems += rw.gems; }
    }
  }
  out[persona.id] = { ...acc, users, ach: achTot };
}

/* ------------------------------------------------------------------ report ------------------------------------------------------------------ */
const yr = (x: number, users: number) => Math.round(x / users);
const rows = PERSONAS.map((p) => {
  const o = out[p.id];
  const u = o.users;
  const newAch = Object.values(o.ach);
  const achC = yr(newAch.reduce((s, x) => s + x.coins, 0), u);
  const achG = yr(newAch.reduce((s, x) => s + x.gems, 0), u);
  const base = yr(o.live.match + o.live.quest + o.live.ach, u);
  return {
    id: p.id, label: p.label, users: u,
    liveYear: { match: yr(o.live.match, u), questAll: yr(o.live.quest, u), ach: yr(o.live.ach, u), total: base },
    weekly: { q0: { coins: yr(o.q0c, u), gems: +(o.q0g / u).toFixed(1) }, q1: { coins: yr(o.q1c, u), gems: +(o.q1g / u).toFixed(1) }, q1o: { coins: yr(o.qoc, u), gems: +(o.qog / u).toFixed(1) } },
    monthly: Object.fromEntries(MONTHLY_SCALES.map((s) => [s, { coins: yr(o.mo[String(s)].c, u), gems: +(o.mo[String(s)].g / u).toFixed(1), allClearMonths: +(o.mo[String(s)].all / u).toFixed(2) }])),
    newAchievementsYear1: { coins: achC, gems: achG },
    completion: Object.fromEntries(WEEKLY.map((q) => [q.id, +(o.comp[q.id] / o.weeks).toFixed(3)])),
  };
});
mkdirSync("docs/economy/results", { recursive: true });
const achCatalog = ACH.map((x) => ({ ...x, ...achReward(x.E), reachedShare: Object.fromEntries(PERSONAS.map((p) => [p.id, +(out[p.id].ach[x.id].reached / out[p.id].users).toFixed(2)])) }));
writeFileSync(OUT, JSON.stringify({ seeds: SEEDS, usersPerSeed: USERS, weekly: WEEKLY.map(({ done, ...q }) => q), monthly: MONTHLY.map(({ done, ...q }) => q), weeklyPay: WEEKLY_PAY, weeklyAll: WEEKLY_ALL, monthlyBase: MONTHLY_BASE, monthlyAll: MONTHLY_ALL, rows, achievements: achCatalog, liveQuestIds: QUESTS.filter((q) => q.period === "weekly").map((q) => q.id) }, null, 1));
const f = (n: number) => String(n).padStart(6);
console.log("persona   liveYr(c)  | weekly Q0 c/g  | Q1 c/g | Q1+off | monthly x0.5 / x1 / x1.5 coins | newAch c/g (yr1)");
for (const r of rows) console.log(r.id.padEnd(8), f(r.liveYear.total), "|", f(r.weekly.q0.coins), r.weekly.q0.gems, "|", f(r.weekly.q1.coins), r.weekly.q1.gems, "|", f(r.weekly.q1o.coins), "|", [0.5, 1, 1.5].map((s) => f((r.monthly as any)[s].coins)).join(" "), "|", f(r.newAchievementsYear1.coins), r.newAchievementsYear1.gems);
console.log("\ncompletion rate per active-persona week (rows=quest)");
console.log("quest".padEnd(10), PERSONAS.map((p) => p.id.padStart(6)).join(""));
for (const q of WEEKLY) console.log((q.cur ? "*" : " ") + q.id.padEnd(9), rows.map((r) => String(Math.round((r.completion as any)[q.id] * 100)).padStart(6)).join(""));
console.log("wrote", OUT, "achievements", ACH.length, "coins", ACH.reduce((s, x) => s + achReward(x.E).coins, 0), "gems", ACH.reduce((s, x) => s + achReward(x.E).gems, 0));
void categories;
