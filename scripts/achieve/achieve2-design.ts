/**
 * ACHIEVE-2 design generator (NEXT-2 §6). Builds the proposed achievement list from one spec table below:
 * expected matches (intermediate player) from measured event rates, reward by the live formula
 * (gems = 1.5·√E rounded, cap 100; coins = gems × 7 — src/economy/live/config.ts) adjusted by the
 * verification tier, and writes
 *   - src/economy/live/achievements-v2.ts   (design list at scale 1·1; config.ts applies the adopted scale)
 *   - docs/economy/results/achieve2-design.json
 * Usage: npx tsx scripts/achieve/achieve2-design.ts
 *
 * Inputs: src/economy/data/match-events.json (existing study, intermediate mirror games),
 * docs/economy/results/achieve2-events.json (scripts/achieve/achieve2-events.ts, new conditions),
 * AI ladder win rates from docs/economy/ECONOMY-2-RESEARCH.md §4 (ECON-R thread), catalog prices.
 */
import { readFileSync, writeFileSync } from "node:fs";
import matchEvents from "../../src/economy/data/match-events.json";
import { ACHIEVEMENTS_V1 as ACHIEVEMENTS } from "../../src/economy/live/config";
import { ITEMS, priceOf, upgradeCost } from "../../src/economy/live/catalog";
import { DRAW_COST } from "../../src/economy/live/draw";

const ev2 = JSON.parse(readFileSync("docs/economy/results/achieve2-events.json", "utf8")).tiers as Record<string, Record<string, { p: number }>>;
const mid = matchEvents.mirror.intermediate;
const P = (k: string): number => {
  const a = ev2.intermediate[k]?.p;
  if (a !== undefined) return a;
  const e = (mid.events as Record<string, { p: number }>)[k]?.p;
  if (e !== undefined) return e;
  const c = (mid.counts as Record<string, { mean: number }>)[k]?.mean;
  if (c !== undefined) return c;
  throw Error("no rate " + k);
};
/** ECONOMY-2 §4 AI ladder, 중급 human (τ 1.0) win rate by displayed difficulty. Server AI = 보통 (Greedy). */
const LADDER = { veryEasy: 0.999, easy: 0.951, normal: 0.587, hard: 0.485, veryHard: 0.332 };
const MATCHES_PER_DAY = 6; // same assumption as the live c.days.* entries (7 days → 42 matches)

/* ------------------------------------------------------------------ cost helpers (economy tier) ------------------------------------------------------------------ */
const buyable = ITEMS.filter((i) => !i.retired && i.tier !== "basic" && i.tier !== "special").map((i) => ({ i, c: priceOf(i, "coins") ?? (priceOf(i, "gems") ?? 0) * 25 })).sort((a, b) => a.c - b.c);
const cheapest = (n: number, f: (i: (typeof ITEMS)[number]) => boolean = () => true) => buyable.filter((x) => f(x.i)).slice(0, n).reduce((s, x) => s + x.c, 0);
const lv2 = (n: number) => buyable.filter((x) => x.i.maxLevel > 1).map((x) => x.c + (upgradeCost(x.i, 1) ?? 0)).sort((a, b) => a - b).slice(0, n).reduce((s, x) => s + x, 0);
const lv3 = (n: number) => buyable.filter((x) => x.i.maxLevel > 2).map((x) => x.c + (upgradeCost(x.i, 1) ?? 0) + (upgradeCost(x.i, 2) ?? 0)).sort((a, b) => a - b).slice(0, n).reduce((s, x) => s + x, 0);
/** Coins a player earns per match on average in the live model (KEEP 38,670 coins/yr over ~6 matches/day; ECONOMY-2 §3). */
const COINS_PER_MATCH = 38_670 / 365 / MATCHES_PER_DAY;

/* ------------------------------------------------------------------ spec ------------------------------------------------------------------ */
export type Verify = "server" | "economy" | "offline" | "device";
export type Retro = "counter" | "records" | "ledger" | "inventory" | "partial" | "forward" | "none";
type Spec = {
  id: string; group: string; label: string; key: string; count: number; verify: Verify; retro: Retro;
  /** Expected matches (intermediate) or null (not reachable in a normal year). */
  E: number | null;
  hidden?: boolean; item?: string; gems?: number; coins?: number; note?: string;
};
const per = (count: number, p: number) => +(count / p).toFixed(1);
const days = (d: number) => d * MATCHES_PER_DAY;
const coinsE = (coins: number) => Math.round(coins / COINS_PER_MATCH);
const streakE = (n: number, p: number) => +((1 - p ** n) / ((1 - p) * p ** n)).toFixed(1);

const S: Spec[] = [
  /* 누적 플레이 (live: a.match.10/100/500/1000, a.win.10/100/500) */
  { id: "a.match.25", group: "play", label: "경기 25회 완료", key: "match", count: 25, verify: "server", retro: "counter", E: 25 },
  { id: "a.match.50", group: "play", label: "경기 50회 완료", key: "match", count: 50, verify: "server", retro: "counter", E: 50 },
  { id: "a.match.250", group: "play", label: "경기 250회 완료", key: "match", count: 250, verify: "server", retro: "counter", E: 250 },
  { id: "a.match.2500", group: "play", label: "경기 2500회 완료", key: "match", count: 2500, verify: "server", retro: "counter", E: 2500, item: "title.ach.veteran" },
  { id: "a.win.25", group: "play", label: "25승", key: "win", count: 25, verify: "server", retro: "counter", E: per(25, 0.5) },
  { id: "a.win.50", group: "play", label: "50승", key: "win", count: 50, verify: "server", retro: "counter", E: per(50, 0.5) },
  { id: "a.win.250", group: "play", label: "250승", key: "win", count: 250, verify: "server", retro: "counter", E: per(250, 0.5) },
  { id: "a.win.1000", group: "play", label: "1000승", key: "win", count: 1000, verify: "server", retro: "counter", E: per(1000, 0.5), item: "dice.ach.gold" },
  { id: "p.solo.10", group: "play", label: "1인 플레이 10회 완료", key: "offSolo", count: 10, verify: "offline", retro: "partial", E: 10 },
  { id: "p.solo.50", group: "play", label: "1인 플레이 50회 완료", key: "offSolo", count: 50, verify: "offline", retro: "partial", E: 50 },
  { id: "p.solo.200", group: "play", label: "1인 플레이 200회 완료", key: "offSolo", count: 200, verify: "offline", retro: "partial", E: 200 },
  { id: "p.local.10", group: "play", label: "함께 플레이(로컬) 10회 완료", key: "offLocal", count: 10, verify: "offline", retro: "partial", E: 10 },
  { id: "p.local.50", group: "play", label: "함께 플레이(로컬) 50회 완료", key: "offLocal", count: 50, verify: "offline", retro: "partial", E: 50 },

  /* AI 도전 — server AI (보통) is fully server-run; offline AI counts only; difficulty wins are device records */
  { id: "ai.srv.play.10", group: "ai", label: "서버 AI 대전 10회 완료", key: "aiPlay", count: 10, verify: "server", retro: "records", E: 10 },
  { id: "ai.srv.play.100", group: "ai", label: "서버 AI 대전 100회 완료", key: "aiPlay", count: 100, verify: "server", retro: "records", E: 100 },
  { id: "ai.srv.win.1", group: "ai", label: "서버 AI 첫 승리", key: "aiWin", count: 1, verify: "server", retro: "records", E: per(1, LADDER.normal) },
  { id: "ai.srv.win.10", group: "ai", label: "서버 AI 10승", key: "aiWin", count: 10, verify: "server", retro: "records", E: per(10, LADDER.normal) },
  { id: "ai.srv.win.50", group: "ai", label: "서버 AI 50승", key: "aiWin", count: 50, verify: "server", retro: "records", E: per(50, LADDER.normal) },
  { id: "ai.srv.win.200", group: "ai", label: "서버 AI 200승", key: "aiWin", count: 200, verify: "server", retro: "records", E: per(200, LADDER.normal), item: "title.ach.ai_hunter" },
  { id: "ai.srv.big100", group: "ai", label: "서버 AI에게 100점 차 이상 승리", key: "aiWinBy100", count: 1, verify: "server", retro: "records", E: per(1, P("winBy100") * 1.6), note: "mirror rate ×1.6 for a 58.7% matchup (assumption)" },
  { id: "ai.srv.250", group: "ai", label: "서버 AI 대전에서 250점 이상", key: "aiBest", count: 250, verify: "server", retro: "records", E: per(1, P("t250")) },
  { id: "ai.off.play.10", group: "ai", label: "오프라인 AI 대전 10회 완료", key: "offAi", count: 10, verify: "offline", retro: "partial", E: 10 },
  { id: "ai.off.play.50", group: "ai", label: "오프라인 AI 대전 50회 완료", key: "offAi", count: 50, verify: "offline", retro: "partial", E: 50 },
  { id: "ai.off.play.200", group: "ai", label: "오프라인 AI 대전 200회 완료", key: "offAi", count: 200, verify: "offline", retro: "partial", E: 200 },
  { id: "ai.dev.win.1", group: "ai", label: "매우 쉬움 AI 승리", key: "devWin1", count: 1, verify: "device", retro: "none", E: per(1, LADDER.veryEasy) },
  { id: "ai.dev.win.2", group: "ai", label: "쉬움 AI 승리", key: "devWin2", count: 1, verify: "device", retro: "none", E: per(1, LADDER.easy) },
  { id: "ai.dev.win.3", group: "ai", label: "보통 AI 승리", key: "devWin3", count: 1, verify: "device", retro: "none", E: per(1, LADDER.normal) },
  { id: "ai.dev.win.4", group: "ai", label: "어려움 AI 승리", key: "devWin4", count: 1, verify: "device", retro: "none", E: per(1, LADDER.hard) },
  { id: "ai.dev.win.5", group: "ai", label: "매우 어려움 AI 승리", key: "devWin5", count: 1, verify: "device", retro: "none", E: per(1, LADDER.veryHard) },
  { id: "ai.dev.all", group: "ai", label: "모든 난이도 AI에게 승리", key: "devWinAll", count: 5, verify: "device", retro: "none", E: +Object.values(LADDER).reduce((s, p) => s + 1 / p, 0).toFixed(1) },
  { id: "ai.dev.hard.10", group: "ai", label: "어려움 AI 10승", key: "devWin4", count: 10, verify: "device", retro: "none", E: per(10, LADDER.hard) },
  { id: "ai.dev.vhard.10", group: "ai", label: "매우 어려움 AI 10승", key: "devWin5", count: 10, verify: "device", retro: "none", E: per(10, LADDER.veryHard) },
  { id: "ai.dev.vhard.50", group: "ai", label: "매우 어려움 AI 50승", key: "devWin5", count: 50, verify: "device", retro: "none", E: per(50, LADDER.veryHard) },

  /* 전략·실력 (live: s.200/250/270, s.200x25, s.nozero, s.comeback) — online card, server-verified */
  { id: "s.180", group: "skill", label: "180점 이상 달성", key: "best", count: 180, verify: "server", retro: "counter", E: per(1, P("t180")) },
  { id: "s.220", group: "skill", label: "220점 이상 달성", key: "best", count: 220, verify: "server", retro: "counter", E: per(1, P("t220")) },
  { id: "s.upper.1", group: "skill", label: "상단 보너스 달성", key: "upperBonus", count: 1, verify: "server", retro: "records", E: per(1, P("upperBonus")) },
  { id: "s.upper.10", group: "skill", label: "상단 보너스 10회", key: "upperBonus", count: 10, verify: "server", retro: "records", E: per(10, P("upperBonus")) },
  { id: "s.upper.100", group: "skill", label: "상단 보너스 100회", key: "upperBonus", count: 100, verify: "server", retro: "records", E: per(100, P("upperBonus")), item: "title.ach.upper" },
  { id: "s.lastcomeback", group: "skill", label: "마지막 라운드에서 뒤집은 승리", key: "lastRoundComeback", count: 1, verify: "server", retro: "forward", E: per(1, P("lastRoundComeback")), note: "new room stat (scores after both players' round 11)" },
  { id: "s.upperpar", group: "skill", label: "상단 6칸 모두 3개 이상으로 채우기", key: "upperPar", count: 1, verify: "server", retro: "records", E: per(1, P("upperPar")) },
  { id: "s.200x100", group: "skill", label: "200점 이상 100회", key: "t200", count: 100, verify: "server", retro: "counter", E: per(100, P("t200")) },
  { id: "s.250x10", group: "skill", label: "250점 이상 10회", key: "t250", count: 10, verify: "server", retro: "records", E: per(10, P("t250")) },
  { id: "s.nozero.10", group: "skill", label: "0점 칸 없이 경기 완료 10회", key: "noZero", count: 10, verify: "server", retro: "counter", E: per(10, P("noZero")) },
  { id: "s.comeback.5", group: "skill", label: "9라운드 후 30점 이상 뒤지다 역전승 5회", key: "comeback30", count: 5, verify: "server", retro: "counter", E: per(5, P("comeback30")) },
  { id: "s.tight", group: "skill", label: "5점 차 이내 승리 10회", key: "tightWin", count: 10, verify: "server", retro: "records", E: per(10, P("tightWin")) },
  { id: "s.winby100", group: "skill", label: "100점 차 이상 승리", key: "winBy100", count: 1, verify: "server", retro: "records", E: per(1, P("winBy100")) },
  { id: "s.allspecial", group: "skill", label: "한 경기에서 포커·풀 하우스·스트레이트 둘·요트 모두 득점", key: "allSpecial", count: 1, verify: "server", retro: "records", E: per(1, P("allSpecial")) },

  /* 주사위·행운 (live: yacht/large/full series, l.*, c.yachtfaces) */
  { id: "l.firstlarge.50", group: "luck", label: "첫 굴림 라지 스트레이트 50회", key: "firstRollLarge", count: 50, verify: "server", retro: "counter", E: per(50, P("largeFirstRoll")) },
  { id: "l.firstfull.10", group: "luck", label: "첫 굴림 풀 하우스 10회", key: "firstRollFull", count: 10, verify: "server", retro: "forward", E: per(10, P("firstRollFull")), note: "new room stat" },
  { id: "l.lastyacht.5", group: "luck", label: "세 번째 굴림에서 요트 5회", key: "lastRollYacht", count: 5, verify: "server", retro: "forward", E: per(5, P("lastRollYacht")), note: "new room stat" },
  { id: "l.yacht2", group: "luck", label: "한 경기에서 요트 두 번 굴리기", key: "yachtRolls2", count: 1, verify: "server", retro: "forward", E: per(1, P("yachtRolls2")), note: "new room stat" },
  { id: "l.yacht6.5", group: "luck", label: "6 다섯 개 요트 5회", key: "yacht6", count: 5, verify: "server", retro: "records", E: per(5, P("yacht6")) },
  { id: "l.choice28", group: "luck", label: "초이스 28점 이상", key: "choice28", count: 1, verify: "server", retro: "records", E: per(1, P("choice28")) },
  { id: "l.four28", group: "luck", label: "포커 28점 이상", key: "four28", count: 1, verify: "server", retro: "records", E: per(1, P("four28")) },

  /* 온라인·친선 (live: s.streak5/10) */
  { id: "o.random.10", group: "online", label: "빠른 대전 10회 완료", key: "random", count: 10, verify: "server", retro: "records", E: 10 },
  { id: "o.random.100", group: "online", label: "빠른 대전 100회 완료", key: "random", count: 100, verify: "server", retro: "records", E: 100 },
  { id: "o.random.500", group: "online", label: "빠른 대전 500회 완료", key: "random", count: 500, verify: "server", retro: "records", E: 500, item: "profile.ach.trophy" },
  { id: "o.randwin.1", group: "online", label: "빠른 대전 첫 승리", key: "randomWin", count: 1, verify: "server", retro: "records", E: per(1, 0.5) },
  { id: "o.randwin.50", group: "online", label: "빠른 대전 50승", key: "randomWin", count: 50, verify: "server", retro: "records", E: per(50, 0.5) },
  { id: "o.randwin.200", group: "online", label: "빠른 대전 200승", key: "randomWin", count: 200, verify: "server", retro: "records", E: per(200, 0.5), item: "title.ach.quick" },
  { id: "s.streak3", group: "online", label: "빠른 대전 3연승", key: "streak", count: 3, verify: "server", retro: "counter", E: streakE(3, 0.5) },
  { id: "o.friend.10", group: "online", label: "친구 대전 10회 완료", key: "friend", count: 10, verify: "server", retro: "records", E: 10 },
  { id: "o.friend.100", group: "online", label: "친구 대전 100회 완료", key: "friend", count: 100, verify: "server", retro: "records", E: 100 },
  { id: "o.opp.10", group: "online", label: "서로 다른 회원 10명과 경기", key: "opponents", count: 10, verify: "server", retro: "records", E: 15, note: "assumes 1.5 matches per new opponent" },
  { id: "o.opp.30", group: "online", label: "서로 다른 회원 30명과 경기", key: "opponents", count: 30, verify: "server", retro: "records", E: 45 },
  { id: "o.multi.10", group: "online", label: "3인 이상 온라인 대전 10회 완료", key: "multi", count: 10, verify: "server", retro: "records", E: 10 },
  { id: "o.multiwin.10", group: "online", label: "3인 이상 온라인 대전 1위 10회", key: "multiWin", count: 10, verify: "server", retro: "records", E: 35, note: "assumes 3.5 players on average" },
  // ECON-MULTI-1 (OWNER approved 2026-11-30): rank-independent completion goals (a "finish in the lower half" goal would invite throwing a match)
  { id: "o.multi.50", group: "online", label: "3인 이상 온라인 대전 50회 완료", key: "multi", count: 50, verify: "server", retro: "records", E: 50 },
  { id: "o.multi5.25", group: "online", label: "5인 이상 온라인 대전 25회 완료", key: "multi5", count: 25, verify: "server", retro: "records", E: 25 },
  { id: "o.multi10.5", group: "online", label: "10인 이상 온라인 대전 5회 완료", key: "multi10", count: 5, verify: "server", retro: "records", E: 40, note: "big rooms are rare: weighted like 40 ordinary matches" },

  /* 수집·강화 (live: c.items.3/10) — economy state (inventory, ledger, draws): exact */
  { id: "c.items.25", group: "collection", label: "아이템 25개 보유", key: "items", count: 25, verify: "economy", retro: "counter", E: coinsE(cheapest(25)), gems: 20 },
  { id: "c.items.50", group: "collection", label: "아이템 50개 보유", key: "items", count: 50, verify: "economy", retro: "counter", E: coinsE(cheapest(50)), gems: 40 },
  { id: "c.items.100", group: "collection", label: "아이템 100개 보유", key: "items", count: 100, verify: "economy", retro: "counter", E: coinsE(cheapest(100)), gems: 60, item: "title.ach.collector" },
  { id: "c.epic.1", group: "collection", label: "영웅 아이템 보유", key: "tierEpic", count: 1, verify: "economy", retro: "inventory", E: coinsE(3000), gems: 10 },
  { id: "c.legend.1", group: "collection", label: "전설 아이템 보유", key: "tierLegendary", count: 1, verify: "economy", retro: "inventory", E: coinsE(10000), gems: 20 },
  { id: "c.legend.5", group: "collection", label: "전설 아이템 5개 보유", key: "tierLegendary", count: 5, verify: "economy", retro: "inventory", E: coinsE(50000), gems: 40 },
  { id: "c.mythic.1", group: "collection", label: "신화 아이템 보유", key: "tierMythic", count: 1, verify: "economy", retro: "inventory", E: coinsE(25000), gems: 30 },
  { id: "c.mythic.3", group: "collection", label: "신화 아이템 3개 보유", key: "tierMythic", count: 3, verify: "economy", retro: "inventory", E: coinsE(75000), gems: 50, item: "board.ach.tide" },
  { id: "c.dice.10", group: "collection", label: "주사위 10종 보유", key: "catDice", count: 10, verify: "economy", retro: "inventory", E: coinsE(cheapest(10, (i) => i.category === "dice")), gems: 15 },
  { id: "c.board.5", group: "collection", label: "보드판 5종 보유", key: "catBoard", count: 5, verify: "economy", retro: "inventory", E: coinsE(cheapest(5, (i) => i.category === "board")), gems: 10 },
  { id: "c.emote.20", group: "collection", label: "이모티콘 20종 보유", key: "catEmote", count: 20, verify: "economy", retro: "inventory", E: coinsE(cheapest(20, (i) => i.category === "emote")), gems: 25 },
  { id: "c.allcat", group: "collection", label: "모든 종류의 꾸미기 아이템 1개 이상 보유", key: "catAll", count: 9, verify: "economy", retro: "inventory", E: coinsE(9 * 300), gems: 10 },
  { id: "u.lv2.1", group: "collection", label: "첫 Lv.2 강화", key: "lv2", count: 1, verify: "economy", retro: "inventory", E: coinsE(lv2(1)), gems: 5 },
  { id: "u.lv2.10", group: "collection", label: "Lv.2 이상 아이템 10개", key: "lv2", count: 10, verify: "economy", retro: "inventory", E: coinsE(lv2(10)), gems: 15 },
  { id: "u.lv3.1", group: "collection", label: "첫 Lv.3 강화", key: "lv3", count: 1, verify: "economy", retro: "inventory", E: coinsE(lv3(1)), gems: 10 },
  { id: "u.lv3.10", group: "collection", label: "Lv.3 아이템 10개", key: "lv3", count: 10, verify: "economy", retro: "inventory", E: coinsE(lv3(10)), gems: 25, item: "title.ach.upgrader" },
  { id: "d.draw.10", group: "collection", label: "주사위 뽑기 10회", key: "draws", count: 10, verify: "economy", retro: "inventory", E: coinsE(10 * DRAW_COST), gems: 10 },
  { id: "d.draw.100", group: "collection", label: "주사위 뽑기 100회", key: "draws", count: 100, verify: "economy", retro: "inventory", E: coinsE(100 * DRAW_COST), gems: 30, item: "profile.ach.dice" },

  /* 꾸준한 활동 (live: c.days.7/30/100, c.dq.30) — streak titles already exist in C5 (30/100/365 days) */
  { id: "c.days.3", group: "activity", label: "3일 플레이", key: "days", count: 3, verify: "server", retro: "counter", E: days(3) },
  { id: "c.days.14", group: "activity", label: "14일 플레이", key: "days", count: 14, verify: "server", retro: "counter", E: days(14) },
  { id: "c.days.60", group: "activity", label: "60일 플레이", key: "days", count: 60, verify: "server", retro: "counter", E: days(60) },
  { id: "c.days.200", group: "activity", label: "200일 플레이", key: "days", count: 200, verify: "server", retro: "counter", E: days(200) },
  { id: "c.days.365", group: "activity", label: "365일 플레이", key: "days", count: 365, verify: "server", retro: "counter", E: days(365), item: "profile.ach.anchor" },
  { id: "c.dq.10", group: "activity", label: "일일 퀘스트 모두 완료 10일", key: "dailyQuests", count: 10, verify: "server", retro: "counter", E: 125 },
  { id: "c.dq.100", group: "activity", label: "일일 퀘스트 모두 완료 100일", key: "dailyQuests", count: 100, verify: "server", retro: "counter", E: 1250 },
  { id: "c.dq.300", group: "activity", label: "일일 퀘스트 모두 완료 300일", key: "dailyQuests", count: 300, verify: "server", retro: "counter", E: 3750, item: "title.ach.diligent" },
  { id: "c.wq.4", group: "activity", label: "주간 퀘스트 모두 완료 4주", key: "weeklyAll", count: 4, verify: "server", retro: "ledger", E: Math.round((4 / 0.6) * 42) },
  { id: "c.wq.12", group: "activity", label: "주간 퀘스트 모두 완료 12주", key: "weeklyAll", count: 12, verify: "server", retro: "ledger", E: Math.round((12 / 0.6) * 42) },
  { id: "c.wq.52", group: "activity", label: "주간 퀘스트 모두 완료 52주", key: "weeklyAll", count: 52, verify: "server", retro: "ledger", E: Math.round((52 / 0.6) * 42) },

  /* 숨김 (live: x.firstyacht2, x.300, x.310, x.perfect) — gems only + title, hidden until earned */
  { id: "x.yacht3", group: "hidden", label: "한 경기에서 요트 세 번 굴리기", key: "yachtRolls3", count: 1, verify: "server", retro: "forward", E: per(1, P("yachtRolls3")), hidden: true, item: "title.ach.storm" },
  { id: "x.upper80", group: "hidden", label: "상단 합계 80점 이상", key: "upperBest", count: 80, verify: "server", retro: "records", E: per(1, P("upper80")), hidden: true, item: "title.ach.upper80" },
  { id: "x.firstlarge3", group: "hidden", label: "한 경기 첫 굴림 라지 스트레이트 3회", key: "firstRollLarge3", count: 1, verify: "server", retro: "records", E: per(1, P("firstRollLarge3")), hidden: true, item: "title.ach.straight" },
  { id: "x.nozero250", group: "hidden", label: "0점 칸 없이 250점 이상", key: "noZero250", count: 1, verify: "server", retro: "records", E: per(1, P("noZero250")), hidden: true, item: "title.ach.flawless" },
  { id: "x.lowwin", group: "hidden", label: "120점 이하로 승리", key: "lowWin120", count: 1, verify: "server", retro: "records", E: per(1, P("lowWin120")), hidden: true, item: "title.ach.underdog" },
  { id: "x.mythic10", group: "hidden", label: "신화 아이템 10개 보유", key: "tierMythic", count: 10, verify: "economy", retro: "inventory", E: coinsE(250000), hidden: true, gems: 50, item: "title.ach.mythic" },
];

/* ------------------------------------------------------------------ rewards ------------------------------------------------------------------ */
/** Live formula (config.ts): gems = round(1.5·√E), cap 100; coins = gems × 7; hidden → gems only. */
const live = (E: number) => Math.min(100, Math.round(1.5 * Math.sqrt(E)));
function reward(s: Spec): { gems: number; coins: number } {
  if (s.verify === "device") return { gems: 0, coins: 0 }; // device records: never currency or items (D-416)
  if (s.verify === "offline") return { gems: 0, coins: Math.round(live(s.E ?? 0) * 7 * 0.5) }; // ticket count only: coins ×0.5, no gems (D-417)
  if (s.verify === "economy") return s.hidden ? { gems: s.gems ?? 0, coins: 0 } : { gems: s.gems ?? 0, coins: (s.gems ?? 0) * 7 };
  const g = s.gems ?? live(s.E ?? 0);
  return s.hidden ? { gems: Math.max(g, 30), coins: 0 } : { gems: g, coins: g * 7 };
}

const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
for (const s of S) {
  if (ids.has(s.id)) throw Error("duplicate id " + s.id);
  ids.add(s.id);
  if (s.verify === "device" && s.item) throw Error("device record with an item " + s.id);
}
const rows = S.map((s) => ({ ...s, ...reward(s), E: s.E === null ? null : Math.round(s.E * 10) / 10 }));

/** Proposed achievement-only items (tier special, acquisition achievement, drawExcluded, never sold). */
export const ITEMS_V2 = [
  { id: "title.ach.veteran", category: "title", name: "백전노장", by: "a.match.2500" },
  { id: "title.ach.ai_hunter", category: "title", name: "AI 사냥꾼", by: "ai.srv.win.200" },
  { id: "title.ach.upper", category: "title", name: "상단의 달인", by: "s.upper.100" },
  { id: "title.ach.quick", category: "title", name: "빠른 손", by: "o.randwin.200" },
  { id: "title.ach.collector", category: "title", name: "수집가", by: "c.items.100" },
  { id: "title.ach.upgrader", category: "title", name: "강화 장인", by: "u.lv3.10" },
  { id: "title.ach.diligent", category: "title", name: "성실한 항해사", by: "c.dq.300" },
  { id: "title.ach.storm", category: "title", name: "요트 폭풍", by: "x.yacht3" },
  { id: "title.ach.upper80", category: "title", name: "상단 지배자", by: "x.upper80" },
  { id: "title.ach.straight", category: "title", name: "직선 항로", by: "x.firstlarge3" },
  { id: "title.ach.flawless", category: "title", name: "흠 없는 항해", by: "x.nozero250" },
  { id: "title.ach.underdog", category: "title", name: "작은 거인", by: "x.lowwin" },
  { id: "title.ach.mythic", category: "title", name: "신화 수집가", by: "x.mythic10" },
  { id: "dice.ach.gold", category: "dice", name: "천승 황금", by: "a.win.1000", look: { dice: { face: "#f3d27a", pip: "#3a2a05", edge: "#c9a13e" } } },
  { id: "board.ach.tide", category: "board", name: "신화의 물결", by: "c.mythic.3", look: { board: "#123a4a" } },
  { id: "profile.ach.trophy", category: "profile", name: "트로피", by: "o.random.500", look: { text: "🏆" } },
  { id: "profile.ach.dice", category: "profile", name: "행운의 주사위", by: "d.draw.100", look: { text: "🎲" } },
  { id: "profile.ach.anchor", category: "profile", name: "닻", by: "c.days.365", look: { text: "⚓" } },
];
for (const it of ITEMS_V2) if (!rows.some((r) => r.item === it.id && r.id === it.by)) throw Error("item without its achievement " + it.id);

/* ------------------------------------------------------------------ output ------------------------------------------------------------------ */
const sum = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).reduce((a, r) => ({ coins: a.coins + r.coins, gems: a.gems + r.gems }), { coins: 0, gems: 0 });
const byGroup = Object.fromEntries([...new Set(rows.map((r) => r.group))].map((g) => [g, rows.filter((r) => r.group === g).length]));
const reachIn = (n: number) => sum((r) => r.E !== null && r.E <= n && r.verify !== "economy");
const summary = {
  liveCount: ACHIEVEMENTS.length, newCount: rows.length, total: ACHIEVEMENTS.length + rows.length, byGroup,
  byVerify: Object.fromEntries(["server", "economy", "offline", "device"].map((v) => [v, rows.filter((r) => r.verify === v).length])),
  allNew: sum(() => true),
  /** Match-driven achievements an intermediate player reaches within N matches (economy ones excluded: depend on spending). */
  reachWithin: { "100": reachIn(100), "500": reachIn(500), "2190 (1 yr × 6/day)": reachIn(2190) },
};
writeFileSync("docs/economy/results/achieve2-design.json", JSON.stringify({ generatedBy: "scripts/achieve/achieve2-design.ts", assumptions: { matchesPerDay: MATCHES_PER_DAY, coinsPerMatch: +COINS_PER_MATCH.toFixed(2), ladder: LADDER, winRate: 0.5 }, summary, achievements: rows, items: ITEMS_V2 }, null, 1) + "\n");

const ts = `/**
 * ACHIEVE-2 proposed achievements (NEXT-2 §6) — GENERATED by scripts/achieve/achieve2-design.ts, do not edit by hand.
 *
 * Activated with ECONOMY-2 package BAL (owner, 2026-11-29): src/economy/live/config.ts turns the non-device entries into
 * server achievements with ECONOMY.achievementsV2Scale, and the catalog adds the items. Because config.ts exports the
 * result, the \`rewards\` policy fingerprint covers every amount here: a change to this file is a policy change.
 *
 * verify: server = server-verified online match / server state · economy = server economy state (inventory, ledger,
 * draws) · offline = verified offline ticket, completion count only · device = this device's own record (never pays).
 * retro: counter = an existing counter already holds it · records = backfill from stored server-verified records ·
 * ledger / inventory = backfill from the economy store · partial = lower bound from ledger rows · forward = new room
 * stat, from activation on · none = device record.
 */
export type A2Verify = "server" | "economy" | "offline" | "device";
export type A2Retro = "counter" | "records" | "ledger" | "inventory" | "partial" | "forward" | "none";
export type A2Group = "play" | "ai" | "skill" | "luck" | "online" | "collection" | "activity" | "hidden";
export type A2Def = { id: string; group: A2Group; label: string; key: string; count: number; verify: A2Verify; retro: A2Retro; expectedMatches: number | null; gems: number; coins: number; hidden?: boolean; item?: string };
export const ACHIEVEMENTS_V2: readonly A2Def[] = [
${rows.map((r) => `  ${JSON.stringify({ id: r.id, group: r.group, label: r.label, key: r.key, count: r.count, verify: r.verify, retro: r.retro, expectedMatches: r.E, gems: r.gems, coins: r.coins, ...(r.hidden ? { hidden: true } : {}), ...(r.item ? { item: r.item } : {}) })},`).join("\n")}
];
/** Proposed achievement-only items (tier special, acquisition achievement, drawExcluded): added to the catalog at activation. */
export const ACHIEVEMENT_ITEMS_V2: readonly { id: string; category: string; name: string; by: string; look?: Record<string, unknown> }[] = ${JSON.stringify(ITEMS_V2, null, 2)};
`;
writeFileSync("src/economy/live/achievements-v2.ts", ts);

const GL: Record<string, string> = { play: "누적 플레이", ai: "AI 도전", skill: "전략·실력", luck: "주사위·행운", online: "온라인·친선", collection: "수집·강화", activity: "꾸준한 활동", hidden: "숨김" };
const VL: Record<string, string> = { server: "S 서버", economy: "E 경제 상태", offline: "O 오프라인 티켓(횟수만)", device: "D 기기 기록" };
const RL: Record<string, string> = { counter: "즉시(기존 카운터)", records: "서버 기록 백필", ledger: "원장 백필", inventory: "인벤토리·뽑기 백필", partial: "원장 하한값", forward: "활성화 이후만", none: "없음(기기)" };
const rarity = (E: number | null) => (E === null ? "—" : E <= 30 ? "흔함" : E <= 150 ? "보통" : E <= 600 ? "드묾" : E <= 2500 ? "희귀" : "매우 희귀");
const itemName = (id?: string) => (id ? ITEMS_V2.find((i) => i.id === id)!.name : "");
const md = [
  "# ACHIEVE-2 신규 업적 목록 (생성 문서)",
  "",
  "`npx tsx scripts/achieve/achieve2-design.ts`가 만든다. 직접 고치지 않는다. 설명과 결정은 [ACHIEVE-2-DESIGN.md](ACHIEVE-2-DESIGN.md).",
  "",
  `기존 ${summary.liveCount}개 + 신규 ${summary.newCount}개 = ${summary.total}개. E = 중급(τ 1.0) 플레이어의 기대 경기 수(경제 업적은 현행 평균 코인 수입으로 환산한 경기 수). 보상은 공식안(A2 배율 1, 1)이며 실제 배율은 ECONOMY-2 패키지가 정한다.`,
  "",
  ...Object.keys(GL).flatMap((g) => [
    `## ${GL[g]} (${rows.filter((r) => r.group === g).length})`,
    "",
    "| ID | 조건 | 검증 | 소급 | E | 희소성 | 코인 | 보석 | 전용 보상 |",
    "|---|---|---|---|---:|---|---:|---:|---|",
    ...rows.filter((r) => r.group === g).map((r) => `| \`${r.id}\` | ${r.label}${r.hidden ? " (숨김)" : ""} | ${VL[r.verify]} | ${RL[r.retro]} | ${r.E ?? "—"} | ${rarity(r.E)} | ${r.coins} | ${r.gems} | ${itemName(r.item)} |`),
    "",
  ]),
  "## 합계",
  "",
  `- 검증 등급별: ${Object.entries(summary.byVerify).map(([k, v]) => `${VL[k]} ${v}`).join(", ")}`,
  `- 신규 업적 전부 달성 시 공식안 합계: 코인 ${summary.allNew.coins.toLocaleString()} · 보석 ${summary.allNew.gems.toLocaleString()}`,
  ...Object.entries(summary.reachWithin).map(([n, v]) => `- 중급 플레이어가 경기 ${n}회 안에 기대상 도달하는 경기 기반 업적 보상: 코인 ${v.coins.toLocaleString()} · 보석 ${v.gems.toLocaleString()}`),
  "",
];
writeFileSync("docs/economy/ACHIEVE-2-LIST.md", md.join("\n"));
console.log(JSON.stringify(summary, null, 1));
