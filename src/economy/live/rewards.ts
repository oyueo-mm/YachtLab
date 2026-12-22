/**
 * Live economy rules (pure): what a finished, server-verified match grants, quest assignment and
 * progress, achievement counters. No I/O — the per-account store (worker/src/economy.ts) persists the
 * state and the ledger in one transaction; tests call these functions directly.
 *
 * Order of calculation for one match of a signed-in player (docs/economy/LIVE-ECONOMY.md §계산 순서):
 *  1. Trust: only `server/server-verified` records with a known kind (random / friend / ai).
 *  2. Countable: completed (12 rounds), or the opponent forfeited after I filled ≥ 6 categories.
 *     My own resign/timeout: nothing (no coins, quests or achievements; a random win streak ends).
 *  3. Mode caps (before the shared order): friend ≤ 10 rewarded per day; random or friend vs the same opponent
 *     (member, or guest seat by its key tag) ≤ 3 rewarded per day; vs any guest seat ≤ 5 rewarded per day (EA-1).
 *     A capped match is not "rewarded", does not use a daily position and (EA-1) progresses nothing.
 *     Self-play against the account's own linked guest key: nothing (EA-1).
 *  4. Daily position k (shared by all modes, KST day): k ≤ 10 → mode reward (complete + win/draw bonus;
 *     completion only after an opponent forfeit) + new-user boost (+5, first 7 days) + active event
 *     per-match bonus; 11 ≤ k ≤ 30 → flat 3; k ≥ 31 → 0.
 *  5. Quests progress on every rewarded-or-daily-capped countable match (also beyond the coin cap; EA-1: not on a
 *     mode-capped one). An opponent forfeit is a played match but not a win (EA-1). Achievement counters take
 *     at most 40 countable matches per day. Records and statistics are never capped.
 */
import { questsKo } from "../../i18n/quests";
import { OFFLINE, type OfflineDifficulty, type OfflineMode } from "./offline";
import { categories, type Card, type Category } from "../../engine";
import { ACHIEVEMENTS, ECONOMY, QUESTS, economyDay, economyMonth, economyWeek, questById, questFamily, questStat, type MatchKind, type QuestDef, type QuestPeriod } from "./config";

export type MatchStats = {
  /** Turns whose first roll was a yacht / a large straight. */
  firstRollYachts: number;
  firstRollLarge: number;
  /** Yacht scored in round 12. */
  finalRoundYacht: boolean;
  /** Faces of the yachts scored (50 points) this match. */
  yachtFaces: number[];
  /** Behind by ≥ 30 after round 9 and won. */
  comeback30: boolean;
  /** ACHIEVE-2 (from activation on; older records lack them): first rolls that were a full house, yachts scored on the
   *  third roll, turns in which a yacht was rolled, and a win after being behind once both players filled 11 categories. */
  firstRollFull?: number;
  lastRollYacht?: number;
  yachtRolls?: number;
  lastRoundComeback?: boolean;
};
export type RewardInput = {
  matchId: string;
  kind: MatchKind;
  outcome: "win" | "loss" | "draw";
  endReason: "completed" | "resign" | "timeout" | "left";
  score: number;
  card: Card;
  opponentUserId?: string;
  /** EA-1: opaque tag (`guestTag`) of the opponent guest seat's proven guest key, for the same-opponent / guest caps. */
  opponentGuest?: string;
  /** EA-1: the (single) opponent is a guest seat, with or without a proven guest key (the guest-seat cap). */
  vsGuest?: boolean;
  /** EA-1: the opponent guest seat is a guest key linked to this account (self-play): nothing is granted or counted. */
  selfPlay?: boolean;
  stats?: MatchStats;
  /** ACHIEVE-2: the (single) opponent's final score; absent for matches with more than two players. */
  opponentScore?: number;
  /** ACHIEVE-2: matches with more than two players (from the server record). */
  field?: { players: number; rank: number; mode?: "turns" | "simultaneous" };
  /** EA-2: the other seats of a 3–20 player match (see MatchRecord.field.co); drives the same-opponent and guest caps. */
  co?: { users: string[]; guests: string[]; anon: number; completed?: { users: string[]; guests: string[]; anon: number } };
  endedAt: number;
  /** Rule set of the record (`MatchRecord.rules`). Only the 12-category rules ("yacht12@1", or absent) are rewarded; other rule sets (13-category) never pay or count. */
  rules?: string;
};
/** `aux`: state of set / run quests (mode or special-hand bitmask, current win run); absent for counting quests. */
export type QuestSlot = { id: string; progress: number; done: boolean; aux?: number };
/** Play facts of one ISO week, kept to judge the quest assignment (QUEST-ACHIEVE-EXPAND-1). */
export type WeekStats = { week: number; s: Record<string, number>; modes: number; sp: number; run: number; maxRun: number };
/** Weekly totals of finished weeks (`modes`, `special`, `streak` are the week's distinct count / longest run); the latest last. */
export type WeekHistory = Record<string, number>;
export type EconState = {
  v: 1;
  day: number;
  rewarded: number;
  friend: number;
  achMatches: number;
  opp: Record<string, number>;
  /** EA-1: rewarded matches against guest seats today. */
  guestOpp?: number;
  aiStarts: number;
  /** Daily quests of `day`. */
  daily: QuestSlot[];
  rerolls: number;
  dailyAll: boolean;
  week: number;
  weekly: QuestSlot[];
  weeklyAll: boolean;
  weeklyRerolls?: number;
  /** Economy days with a countable match this week. */
  weekDays: number[];
  lastPlayDay: number;
  streak: number;
  counters: Record<string, number>;
  yachtFaceMask: number;
  achievements: string[];
  events: Record<string, { matches: number; paid: boolean }>;
  /** OFFLINE-I: rewarded verified offline matches today (own cap; `day` is the economy day it counts for). */
  offline?: { day: number; count: number };
  /** OFF-O3: difficulties whose first offline AI win of `offline.day` was paid (bit per difficulty). */
  offlineDayWins?: number;
  /** OFF-O3: difficulties whose first offline AI win ever was paid (bit per difficulty). */
  offlineEverWins?: number;
  /** M3i-W30@3 daily match bonus of `day`: eligible matches so far and whether the completion was paid. */
  dmb?: { day: number; count: number; paid: boolean };
  /** M3i-W30@4 rest bonus: the KST day it was last paid (once a day at most). */
  restDay?: number;
  /** ECON-MULTI-1: coins of the multiplayer bonus paid on this economy day (`perDayMax`). */
  multiPaid?: { day: number; coins: number };
  /**
   * ACHIEVE-2 (D-420/D-421): set the first time the new counters are kept. `from`: matches that ended before it are
   * counted only by the one-time backfill of stored server records (worker/src/economy.ts), later ones only live.
   * `cursor`: the backfill position (ended_at, record id) and the per-day cap of the day it stopped in; `done` when finished.
   */
  a2?: { from: number; done: boolean; cursor?: { at: number; id: string; day: number; n: number } };
  /** ACHIEVE-2: hashed ids of distinct signed-in opponents (capped), for the "different opponents" achievements. */
  a2opp?: string[];
  /** QUEST-ACHIEVE-EXPAND-1 (all optional: states from before read as empty). Play facts of the current week and the last 8 finished ones. */
  wk?: WeekStats;
  hist?: WeekHistory[];
  /** Monthly challenge of `month` (`economyMonth`); empty when the play history did not yet allow three slots. */
  month?: number;
  monthly?: QuestSlot[];
  monthlyAll?: boolean;
  /** Today's Puzzle correct answers of `day`, and whether every question of that day was solved. */
  pzDay?: { day: number; n: number; clear: boolean };
};
export type Grant = { key: string; kind: "match" | "quest" | "quest-bonus" | "achievement" | "welcome" | "event" | "daily-bonus"; coins: number; gems: number; label: string; item?: string };

/* --------------------------------------------------------------- quests --------------------------------------------------------------- */

/** FNV-1a 32-bit: a stable, cheap hash for deterministic quest picks (not security relevant). */
/**
 * EA-1: an opaque, stable tag of a guest key for the reward caps (64 bits from two FNV-1a passes). Member records keep
 * the tag, never the guest id itself; equal tags mean the same guest key for the cap and self-play checks.
 */
export const guestTag = (guestId: string) => `gt_${fnv(guestId).toString(36)}${fnv(`ea1:${guestId}`).toString(36)}`;

function fnv(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
const pool = (period: QuestPeriod, difficulty: number) => QUESTS.filter((q) => q.period === period && q.difficulty === difficulty);
const popcount = (n: number) => {
  let c = 0;
  for (let x = n; x; x &= x - 1) c++;
  return c;
};
const MODE_BIT = { random: 1, friend: 2, ai: 4, solo: 8, local: 16 } as const;
export type QuestMode = keyof typeof MODE_BIT;
const SPECIALS = ["four", "full", "small", "large", "yacht"] as const;
const UPPER6 = ["aces", "deuces", "threes", "fours", "fives", "sixes"] as const;
const upperSum = (card: Card) => UPPER6.reduce((n, c) => n + (card[c] ?? 0), 0);
const SCORE_STATS = [180, 200, 220, 250] as const;

/** The finished-week record of a week: counters plus distinct modes, distinct special hands and the longest win run. */
const weekFinal = (w: WeekStats): WeekHistory => ({ ...w.s, modes: popcount(w.modes), special: popcount(w.sp), streak: w.maxRun });
/** Mean of a weekly statistic over the last `n` finished weeks. */
const histMean = (hist: readonly WeekHistory[], key: string, n: number) => {
  const h = hist.slice(-n);
  return h.length ? h.reduce((t, x) => t + (x[key] ?? 0), 0) / h.length : 0;
};
/**
 * Is a quest within what the player did lately? Weekly: the mean of the last 4 weeks reaches the target. Monthly: the mean
 * of the last 8 weeks × 4.35 reaches it (set quests: the weekly mean reaches `count − 1`). Fewer than `historyMin` weeks of
 * history: nothing qualifies (callers fall back to the legacy pool, or open no monthly challenge).
 */
function feasible(def: QuestDef, hist: readonly WeekHistory[] | undefined): boolean {
  const q = ECONOMY.quests;
  if (!hist || hist.length < q.historyMin) return false;
  const stat = def.metric === "modes" ? "modes" : def.metric === "special" ? "special" : def.metric === "streak" ? "streak" : questStat(def);
  if (def.period === "weekly") return histMean(hist, stat, q.historyWeeksWeekly) >= def.count;
  const m = histMean(hist, stat, q.historyWeeksMonthly);
  return def.metric === "modes" ? m >= def.count - 1 : m * 4.35 >= def.count;
}
/** Candidates of a weekly / monthly slot: history-feasible quests of other families; the legacy pool when none (weekly). */
function slotOptions(period: "weekly" | "monthly", difficulty: number, hist: readonly WeekHistory[] | undefined, families: ReadonlySet<string>, ids: ReadonlySet<string>): QuestDef[] {
  const fit = pool(period, difficulty).filter((q) => !ids.has(q.id) && !families.has(questFamily(q)) && feasible(q, hist));
  if (fit.length || period === "monthly") return fit;
  return pool(period, difficulty).filter((q) => q.legacy && !ids.has(q.id));
}
function pickQuests(userId: string, period: "daily" | "weekly", key: number, hist?: readonly WeekHistory[]): QuestSlot[] {
  const slots: QuestSlot[] = [];
  const families = new Set<string>();
  for (const d of [0, 1, 2]) {
    const options = period === "weekly" ? slotOptions("weekly", d, hist, families, new Set()) : pool(period, d);
    const chosen = options[fnv(`${userId}:${period}:${key}:${d}`) % options.length];
    families.add(questFamily(chosen));
    slots.push({ id: chosen.id, progress: 0, done: false });
  }
  if (period === "daily") {
    // @3: extra slots (a second normal quest), never the same quest twice
    for (let i = 3; i < ECONOMY.quests.dailySlots.length; i++) {
      const taken = new Set(slots.map((q) => q.id));
      const options = pool("daily", ECONOMY.quests.dailySlots[i]).filter((q) => !taken.has(q.id));
      if (options.length) slots.push({ id: options[fnv(`${userId}:daily:${key}:x${i}`) % options.length].id, progress: 0, done: false });
    }
  }
  return slots;
}
/** Three monthly slots (easy, normal, hard) from the play history; none when any slot has no feasible quest. */
function pickMonthly(userId: string, month: number, hist: readonly WeekHistory[] | undefined): QuestSlot[] {
  const slots: QuestSlot[] = [];
  const families = new Set<string>();
  for (const d of [0, 1, 2]) {
    const options = slotOptions("monthly", d, hist, families, new Set());
    if (!options.length) return [];
    const chosen = options[fnv(`${userId}:monthly:${month}:${d}`) % options.length];
    families.add(questFamily(chosen));
    slots.push({ id: chosen.id, progress: 0, done: false });
  }
  return slots;
}
/** Quest coins / gems of a slot position (the amount of the slot, not of the quest). */
export const questReward = (period: QuestPeriod, index: number) =>
  period === "daily"
    ? { coins: ECONOMY.quests.dailyCoins[index] ?? 0, gems: ECONOMY.quests.dailyGems[index] ?? 0 }
    : period === "monthly"
      ? { coins: ECONOMY.quests.monthlyCoins[index] ?? 0, gems: ECONOMY.quests.monthlyGems[index] ?? 0 }
      : { coins: ECONOMY.quests.weeklyCoins[index] ?? 0, gems: ECONOMY.quests.weeklyGems[index] ?? 0 };
/** Slots that must be done for the all-done bonus (@3 daily: 3 of 4; a 3-slot day from before @3: all three). */
export const questBonusAt = (period: QuestPeriod, slots: number) => (period === "daily" ? Math.min(ECONOMY.quests.dailyBonusAt, slots) : slots);
const bonusDue = (slots: QuestSlot[], period: QuestPeriod) => slots.filter((q) => q.done).length >= questBonusAt(period, slots.length);

export function newEconState(userId: string, now: number): EconState {
  const day = economyDay(now);
  const week = economyWeek(now);
  return {
    v: 1,
    day,
    rewarded: 0,
    friend: 0,
    achMatches: 0,
    opp: {},
    aiStarts: 0,
    daily: pickQuests(userId, "daily", day),
    rerolls: 0,
    dailyAll: false,
    week,
    weekly: pickQuests(userId, "weekly", week),
    weeklyAll: false,
    month: economyMonth(now),
    monthly: [],
    monthlyAll: false,
    weekDays: [],
    lastPlayDay: -1,
    streak: 0,
    counters: {},
    yachtFaceMask: 0,
    achievements: [],
    events: {},
  };
}

/** Start a new day / week when the server clock passed a reset (KST 00:00, weeks from Monday). */
export function rollover(state: EconState, userId: string, now: number): EconState {
  const day = economyDay(now);
  const week = economyWeek(now);
  const month = economyMonth(now);
  let s = state;
  if (s.day !== day) s = { ...s, day, rewarded: 0, friend: 0, achMatches: 0, opp: {}, guestOpp: 0, aiStarts: 0, daily: pickQuests(userId, "daily", day), rerolls: 0, dailyAll: false };
  if (s.week !== week) {
    // the finished week joins the history (weeks without play count as empty ones); the new weekly slots are drawn from it
    let hist = s.hist ?? [];
    if (s.wk && s.wk.week < week) hist = [...hist, weekFinal(s.wk), ...Array.from({ length: Math.min(8, week - s.wk.week - 1) }, () => ({}))].slice(-8);
    s = { ...s, week, hist, wk: undefined, weekly: pickQuests(userId, "weekly", week, hist), weeklyAll: false, weeklyRerolls: 0, weekDays: [] };
  }
  if (s.month !== month) s = { ...s, month, monthly: pickMonthly(userId, month, s.hist), monthlyAll: false };
  return s;
}

/** The daily budget covers one slot or all unfinished slots. Weekly has its own weekly budget. */
export function replaceQuests(state: EconState, userId: string, period: "daily" | "weekly", expected: number, selection: number | "all"): { ok: true; state: EconState } | { ok: false; message: string } {
  const daily = period === "daily";
  const key = daily ? state.day : state.week;
  const slots = state[period];
  const used = daily ? state.rerolls : state.weeklyRerolls ?? 0;
  if (key !== expected) return { ok: false, message: "퀘스트가 초기화됐어요. 새 퀘스트를 확인해 주세요." };
  if (used >= (daily ? ECONOMY.quests.dailyRerolls : 1)) return { ok: false, message: daily ? "오늘은 이미 퀘스트를 교체했어요." : "이번 주에는 이미 퀘스트를 교체했어요." };
  if (selection !== "all" && (!daily || !slots[selection])) return { ok: false, message: "퀘스트를 찾을 수 없어요." };
  if (selection !== "all" && slots[selection].done) return { ok: false, message: "완료한 퀘스트는 바꿀 수 없어요." };
  const currentIds = new Set(slots.map((quest) => quest.id));
  let changed = false;
  const next = slots.map((slot, index) => {
    if (slot.done || (selection !== "all" && selection !== index)) return slot;
    const definition = questById(slot.id);
    if (!definition) return slot;
    const others = new Set(slots.filter((_, k) => k !== index).map((q) => questFamily(questById(q.id) ?? definition)));
    const options = daily ? pool(period, definition.difficulty).filter((quest) => !currentIds.has(quest.id)) : slotOptions("weekly", definition.difficulty, state.hist, others, currentIds);
    if (!options.length) return slot;
    const suffix = daily ? "" : "weekly:";
    const selected = options[fnv(`${userId}:reroll:${suffix}${key}:${index}`) % options.length];
    changed = true;
    return { id: selected.id, progress: 0, done: false };
  });
  if (!changed) return { ok: false, message: "바꿀 수 있는 퀘스트가 없어요." };
  return { ok: true, state: { ...state, [period]: next, [daily ? "rerolls" : "weeklyRerolls"]: used + 1 } };
}

export function rerollDaily(state: EconState, userId: string, index: number) {
  return replaceQuests(state, userId, "daily", state.day, index);
}

/** What a finished match did, for quest progress (offline matches carry no card, score or win). */
type QFacts = { mode: QuestMode; online: boolean; win: boolean; completed: boolean; score: number; card: Card | null; newDay: boolean };

/** Progress of one slot after one match. Counting quests add; set quests (modes, special hands) and the win streak use `aux`. */
function advance(def: QuestDef, slot: QuestSlot, f: QFacts): QuestSlot {
  let progress = slot.progress;
  let aux = slot.aux;
  const card = f.online ? f.card : null;
  switch (def.metric) {
    case "play": progress += 1; break;
    case "days": if (f.newDay) progress += 1; break;
    case "win": if (f.online && f.win) progress += 1; break;
    case "modes": aux = (aux ?? 0) | MODE_BIT[f.mode]; progress = popcount(aux); break;
    case "offai": if (!f.online && f.mode === "ai") progress += 1; break;
    case "solo": if (!f.online && f.mode === "solo") progress += 1; break;
    case "friend": if (f.online && f.mode === "friend") progress += 1; break;
    case "random": if (f.online && f.mode === "random") progress += 1; break;
    case "upper": if (card && upperSum(card) >= 63) progress += 1; break;
    case "score": if (card && f.score >= (def.min ?? 0)) progress += 1; break;
    case "special":
      if (card) {
        for (const c of SPECIALS) if ((card[c] ?? 0) > 0) aux = (aux ?? 0) | (1 << SPECIALS.indexOf(c));
        progress = popcount(aux ?? 0);
      }
      break;
    case "streak":
      if (f.online && f.mode === "random") {
        const run = f.win ? (aux ?? 0) + 1 : f.completed ? 0 : aux ?? 0;
        aux = run;
        progress = Math.max(progress, run);
      }
      break;
    case "dy": case "pz": case "pzday": break; // Today's Yacht / Puzzle events only (applyDailyEvent)
    default: if (card && (card[def.metric as Category] ?? 0) > 0) progress += 1;
  }
  progress = Math.min(def.count, progress);
  return { ...slot, progress, done: progress >= def.count, ...(aux !== undefined ? { aux } : {}) };
}
const PERIOD_LABEL: Record<QuestPeriod, string> = { daily: questsKo["quest.period.daily"], weekly: questsKo["quest.period.weekly"], monthly: questsKo["quest.period.monthly"] };
/**
 * Run `step` over the daily, weekly and monthly slots; every slot finished by it pays its slot reward once (ledger key
 * `q:<period>:<key>:<id>`), and the monthly bonus is paid once when all three monthly slots are done.
 */
function progressAll(state: EconState, grants: Grant[], step: (def: QuestDef, slot: QuestSlot) => QuestSlot): EconState {
  let doneMonthly = 0;
  const run = (slots: QuestSlot[], period: QuestPeriod, key: number) =>
    slots.map((slot, i) => {
      if (slot.done) return slot;
      const def = questById(slot.id);
      if (!def) return slot;
      const next = step(def, slot);
      if (next.done) {
        if (period === "monthly") doneMonthly++;
        grants.push({ key: `q:${period}:${key}:${slot.id}`, kind: "quest", ...questReward(period, i), label: `${PERIOD_LABEL[period]} 퀘스트 · ${def.label}` });
      }
      return next;
    });
  let next: EconState = { ...state, daily: run(state.daily, "daily", state.day), weekly: run(state.weekly, "weekly", state.week) };
  if (state.monthly?.length) next = { ...next, monthly: run(state.monthly, "monthly", state.month ?? 0) };
  const c = { ...next.counters };
  if (doneMonthly) c.monthlySlots = (c.monthlySlots ?? 0) + doneMonthly;
  if (!next.monthlyAll && next.monthly?.length === 3 && next.monthly.every((q) => q.done)) {
    next = { ...next, monthlyAll: true };
    c.monthlyAll = (c.monthlyAll ?? 0) + 1;
    grants.push({ key: `qb:monthly:${next.month}`, kind: "quest-bonus", ...ECONOMY.quests.monthlyAllBonus, label: questsKo["quest.monthly.allDone"] });
  }
  return { ...next, counters: c };
}
/** Keep the facts of the week (statistics of the play history that the next assignments are drawn from). */
function trackWeek(state: EconState, f: QFacts): EconState {
  const w = state.wk && state.wk.week === state.week ? state.wk : { week: state.week, s: {}, modes: 0, sp: 0, run: 0, maxRun: 0 };
  const s = { ...w.s };
  const inc = (k: string) => (s[k] = (s[k] ?? 0) + 1);
  let { modes, sp, run, maxRun } = w;
  inc("play");
  if (f.newDay) inc("days");
  modes |= MODE_BIT[f.mode];
  if (!f.online) {
    if (f.mode === "ai") inc("offai");
    if (f.mode === "solo") inc("solo");
  } else {
    if (f.win) inc("win");
    if (f.mode === "friend") inc("friend");
    if (f.mode === "random") {
      inc("random");
      run = f.win ? run + 1 : f.completed ? 0 : run;
      maxRun = Math.max(maxRun, run);
    }
    const card = f.card;
    if (card) {
      for (const c of categories) if ((card[c] ?? 0) > 0) inc(c);
      if (upperSum(card) >= 63) inc("upper");
      for (const c of SPECIALS) if ((card[c] ?? 0) > 0) sp |= 1 << SPECIALS.indexOf(c);
    }
    for (const t of SCORE_STATS) if (f.score >= t) inc(`s${t}`);
  }
  return { ...state, wk: { week: state.week, s, modes, sp, run, maxRun } };
}
/** An own forfeit of a quick match ends the win-streak quests (the opponent's forfeit does not). */
const endRuns = (slots: QuestSlot[]) => slots.map((q) => (questById(q.id)?.metric === "streak" && !q.done && q.aux ? { ...q, aux: 0 } : q));

/* --------------------------------------------------------------- matches --------------------------------------------------------------- */

const filled = (card: Card) => categories.filter((c) => card[c] !== undefined).length;

/**
 * M3i-W30@3 daily match bonus (D-333) for one eligible match: the per-match amount (the caller adds it to that
 * match's own ledger row) and, on the `matches`-th eligible match, the one-time completion grant.
 */
function dailyBonus(state: EconState, offline: boolean): { state: EconState; extra: number; grant: Grant | null } {
  const b = ECONOMY.dailyMatchBonus;
  const cur = state.dmb?.day === state.day ? state.dmb : { day: state.day, count: 0, paid: false };
  if (cur.count >= b.matches) return { state, extra: 0, grant: null };
  const next = { day: state.day, count: cur.count + 1, paid: cur.paid };
  let grant: Grant | null = null;
  const completion = offline ? b.completion.offline : b.completion.online;
  if (next.count >= b.matches && !next.paid && completion > 0) {
    next.paid = true;
    grant = { key: `dmb:${state.day}`, kind: "daily-bonus", coins: completion, gems: 0, label: `오늘의 경기 ${b.matches}판 완료 보너스` };
  }
  // @4 (L-FRONT): the amount depends on the match's position in the day
  return { state: { ...state, dmb: next }, extra: (offline ? b.offline : b.online)[cur.count] ?? 0, grant };
}
/** Online coins of the score part (@4, D-563): own server-computed score; an opponent's forfeit pays the flat amount. */
export function scoreCoins(completed: boolean, score: number): number {
  const sc = ECONOMY.scoreCoins;
  if (!completed) return sc.forfeit;
  return Math.min(sc.max, Math.floor(Math.max(0, score) / sc.per));
}
/**
 * @4 (D-564) member extras of a rewarded match, folded into that match's ledger row: the rest bonus on the first
 * rewarded match of a day after days without play, and the first-matches bonus. Must run BEFORE `lastPlayDay` and the
 * achievement counters are updated for this match.
 */
function memberExtras(state: EconState, member: boolean, allowFirst = true): { state: EconState; rest: number; first: number } {
  if (!member) return { state, rest: 0, first: 0 };
  let rest = 0;
  const r = ECONOMY.restBonus;
  if (state.restDay !== state.day && state.lastPlayDay >= 0 && state.lastPlayDay < state.day) {
    rest = Math.min(r.maxDays, state.day - state.lastPlayDay - 1) * r.perDay;
    if (rest > 0) state = { ...state, restDay: state.day };
  }
  const first = allowFirst ? ECONOMY.firstMatches[state.counters.match ?? 0] ?? 0 : 0;
  return { state, rest, first };
}
/**
 * ECON-MULTI-1 (+ EA-2): eligible players of a 3+ player match, or null when the record cannot prove it. Me included;
 * the other seats must have FINISHED (`co.completed`) and be fresh (fewer than `multi.freshBelow` rewarded
 * matches with me today, judged on `opp` BEFORE this match is counted; no such limit while `freshBelow` is null); guests count `guestWeight` each, at most
 * `guestMax` of them (anonymous guest seats are always fresh, a free key proves nothing).
 */
export function multiEligible(field: RewardInput["field"], co: RewardInput["co"], opp: Readonly<Record<string, number>>): number | null {
  const m = ECONOMY.multi;
  const done = co?.completed;
  if (!m.on || !field || field.players < 3 || !done) return null;
  const cap = m.freshBelow;
  const fresh = (key: string) => cap === null || (opp[key] ?? 0) < cap;
  const members = done.users.filter((u) => fresh(u)).length;
  const guests = done.guests.filter((g) => fresh(`guest:${g}`)).length + done.anon;
  // a room of only guest seats (one member + free keys) proves nothing: at least one other registered player must have finished
  if (members < 1) return null;
  const n = 1 + members + Math.floor(Math.min(m.guestMax, guests) * m.guestWeight);
  return n >= 3 ? n : null;
}
/** ECON-MULTI-1 coins before the daily cap: the player-count table plus the rank pool, at most `perMatchMax`. */
export function multiBonus(field: NonNullable<RewardInput["field"]>, co: RewardInput["co"], opp: Readonly<Record<string, number>>): number {
  const m = ECONOMY.multi;
  const n = multiEligible(field, co, opp);
  if (n === null) return 0;
  const mode = field.mode === "simultaneous" ? "simultaneous" : "turns";
  const table = m.table[mode].reduce((b, [from, v]) => (n >= from ? v : b), 0);
  const rank = Math.max(1, Math.min(n, Math.floor(field.rank)));
  const rp = m.rankPool;
  const pool = Math.round(rp[mode] * Math.min(1, (n - rp.rampFrom) / (rp.rampTo - rp.rampFrom)) * (rp.floor + ((1 - rp.floor) * (n - rank)) / (n - 1)));
  return Math.min(m.perMatchMax, table + pool);
}
function withExtras(grants: Grant[], key: string, rest: number, first: number, fallbackLabel: string) {
  if (rest > 0) withBonus(grants, key, rest, fallbackLabel, "휴식 보너스");
  if (first > 0) withBonus(grants, key, first, fallbackLabel, "첫 경기 보너스");
}
/** Add the daily match bonus to the match's own row (D-333: no extra ledger row per match). */
function withBonus(grants: Grant[], key: string, extra: number, fallbackLabel: string, name = "오늘의 경기") {
  if (extra <= 0) return;
  const g = grants.find((x) => x.key === key);
  if (g) {
    g.coins += extra;
    g.label += ` · ${name} +${extra}`;
  } else grants.push({ key, kind: "match", coins: extra, gems: 0, label: `${fallbackLabel} · ${name} +${extra}` });
}

export type MatchOutcome = { state: EconState; grants: Grant[]; countable: boolean; rewarded: boolean; position: number | null; reason: string };

/**
 * Apply one finished match to a player's economy state. Pure and deterministic; the caller makes the
 * whole result durable in one transaction keyed by the match id (a second call is never made for the
 * same match id — the store checks first).
 */
export function applyMatch(prev: EconState, input: RewardInput, account: { userId: string; createdAt: number; member?: boolean }): MatchOutcome {
  let state = startA2(rollover(prev, account.userId, input.endedAt), input.endedAt);
  const grants: Grant[] = [];
  const completed = input.endReason === "completed";
  const ownForfeit = !completed && input.outcome === "loss";
  const oppForfeit = !completed && input.outcome === "win";
  const countable = completed || (oppForfeit && filled(input.card) >= ECONOMY.forfeitCompletionMinCategories);
  if (input.kind === "random" && (ownForfeit || !countable)) state = { ...state, streak: 0, weekly: endRuns(state.weekly), monthly: state.monthly && endRuns(state.monthly), wk: state.wk && { ...state.wk, run: 0 } };
  if (!countable) return { state, grants, countable: false, rewarded: false, position: null, reason: ownForfeit ? "own-forfeit" : "too-short" };

  // EA-1: self-play against this account's own linked guest key grants and counts nothing (the record is kept)
  if (input.rules !== undefined && input.rules !== "yacht12@1") return { state, grants, countable: false, rewarded: false, position: null, reason: "other-rules" };
  if (ECONOMY.abuse.selfPlay && input.selfPlay && input.kind !== "ai") return { state, grants, countable: true, rewarded: false, position: null, reason: "self-play" };
  // EA-1: an opponent forfeit is a played match, not a win, for quests / achievements / the streak
  const win = input.outcome === "win" && (completed || !ECONOMY.abuse.forfeitNoWin);
  /* coins */
  let rewarded = true;
  let reason = "ok";
  // ECON-PAIR-3b (OWNER 2026-12-03): friend matches after the `friendRewarded`-th of the day are not refused any more:
  // they pay the reduced amount (and count for quests / achievements) like any match beyond the full-reward positions.
  const friendOver = input.kind === "friend" && state.friend >= ECONOMY.daily.friendRewarded;
  // beyond the cap only a normally completed match pays; an opponent's forfeit (no completion) still pays nothing there
  if (friendOver && !completed) [rewarded, reason] = [false, "friend-cap"];
  // EA-2: in a 3–20 player match every other seat is a co-player; the match is capped only when ALL named co-players
  // are already "stale" (3 rewarded matches today), so a room with one fresh player still pays
  const co = input.kind !== "ai" ? input.co : undefined;
  const coKeys = co ? [...co.users, ...co.guests.map((g) => `guest:${g}`)] : [];
  const guestOpp = ECONOMY.abuse.guestSeatCap && input.kind !== "ai" && (co ? co.users.length === 0 && co.guests.length + co.anon > 0 : !!input.vsGuest || !!input.opponentGuest || !!input.opponentUserId?.startsWith("guest:"));
  const opp = ECONOMY.abuse.friendSameOpponent
    ? input.kind === "ai" ? undefined : input.opponentUserId ?? (input.opponentGuest ? `guest:${input.opponentGuest}` : undefined)
    : input.kind === "random" ? input.opponentUserId : undefined;
  const oppKeys = co ? (ECONOMY.abuse.friendSameOpponent ? coKeys : []) : opp ? [opp] : [];
  // freshness is judged on signed-in co-players when there are any: a guest key costs nothing, so a fresh guest seat
  // must not make a room of stale members pay again (verification M-2); guest-only rooms judge the guest tags
  const freshnessKeys = co && co.users.length ? co.users : oppKeys;
  // ECON-PAIR-3: the same-opponent limit now applies to quick (random) matches only
  const sameCap = input.kind === "random" ? ECONOMY.daily.sameOpponentRewarded : null;
  if (rewarded && sameCap !== null && oppKeys.length && freshnessKeys.every((k) => (state.opp[k] ?? 0) >= sameCap)) [rewarded, reason] = [false, "same-opponent-cap"];
  if (rewarded && guestOpp && (state.guestOpp ?? 0) >= ECONOMY.daily.guestOpponentRewarded) [rewarded, reason] = [false, "guest-opponent-cap"];
  // EA-1: a capped match (friend / same opponent / guest seats) progresses nothing either — quests and achievements
  // would otherwise turn unlimited repeat matches against one's own second seat into rewards
  if (!rewarded && ECONOMY.abuse.cappedProgress) return { state, grants, countable: true, rewarded: false, position: null, reason };
  let position: number | null = null;
  if (rewarded) {
    position = state.rewarded + 1;
    // ECON-MULTI-1: judged on the opponent counters as they were BEFORE this match is counted
    const multiWant = completed && input.kind === "friend" && input.field ? multiBonus(input.field, input.co, state.opp) : 0;
    state = { ...state, rewarded: position, friend: state.friend + (input.kind === "friend" ? 1 : 0), opp: oppKeys.length ? { ...state.opp, ...Object.fromEntries(oppKeys.map((k) => [k, (state.opp[k] ?? 0) + 1])) } : state.opp, guestOpp: (state.guestOpp ?? 0) + (guestOpp ? 1 : 0) };
    const mode = ECONOMY.match[input.kind];
    let coins = 0;
    if (position <= ECONOMY.daily.fullMatches && !friendOver) {
      coins = mode.complete + scoreCoins(completed, input.score) + (completed ? (win ? mode.win : input.outcome === "draw" ? mode.draw : 0) : 0);
      if (input.endedAt < account.createdAt + ECONOMY.newUser.boostDays * 86_400_000) coins += ECONOMY.newUser.boostPerMatch;
      for (const ev of ECONOMY.events) if (input.endedAt >= ev.start && input.endedAt < ev.end) coins += ev.perMatch;
    } else if (position <= ECONOMY.daily.reducedUntil) {
      if (completed && input.score < ECONOMY.daily.reducedMinScore) reason = "low-score";
      else coins = ECONOMY.daily.reducedCoins;
    } else reason = "daily-cap";
    if (coins > 0) grants.push({ key: `m:${input.matchId}`, kind: "match", coins, gems: 0, label: input.kind === "ai" ? "AI 대전 완료" : input.kind === "friend" ? "친구 대전 완료" : "무작위 대전 완료" });
    // events: completion reward after N rewarded matches inside the window
    for (const ev of ECONOMY.events) {
      if (input.endedAt < ev.start || input.endedAt >= ev.end) continue;
      const cur = state.events[ev.id] ?? { matches: 0, paid: false };
      const next = { matches: cur.matches + 1, paid: cur.paid };
      if (!cur.paid && next.matches >= ev.minMatches) {
        next.paid = true;
        grants.push({ key: `e:${ev.id}`, kind: "event", coins: ev.reward.coins, gems: ev.reward.gems, label: ev.label });
      }
      state = { ...state, events: { ...state.events, [ev.id]: next } };
    }
    // daily match bonus: a completed match that used a daily position (an opponent forfeit counts too)
    const label = input.kind === "ai" ? "AI 대전 완료" : input.kind === "friend" ? "친구 대전 완료" : "무작위 대전 완료";
    const dmb = dailyBonus(state, false);
    state = dmb.state;
    withBonus(grants, `m:${input.matchId}`, dmb.extra, label);
    if (dmb.grant) grants.push(dmb.grant);
    // @4 member extras (only on a match inside the paid tiers)
    if (position <= ECONOMY.daily.reducedUntil && reason === "ok") {
      // a match against a guest seat never pays the first-match bonus (a free guest key must not farm it, EA-1 §3)
      const ex = memberExtras(state, account.member === true, !guestOpp);
      state = ex.state;
      withExtras(grants, `m:${input.matchId}`, ex.rest, ex.first, label);
    }
    // ECON-MULTI-1: multiplayer bonus, only for a completed friend match in the full-reward tier of a rewarded match
    if (multiWant > 0 && position <= ECONOMY.daily.fullMatches && !friendOver && reason === "ok") {
      const used = state.multiPaid?.day === state.day ? state.multiPaid.coins : 0;
      const pay = Math.max(0, Math.min(multiWant, ECONOMY.multi.perDayMax - used));
      if (pay > 0) {
        state = { ...state, multiPaid: { day: state.day, coins: used + pay } };
        withBonus(grants, `m:${input.matchId}`, pay, label, "다인전 보너스");
      }
    }
  }

  /* quests (also beyond the coin cap) */
  const newDay = state.lastPlayDay !== state.day;
  const weekDays = newDay && !state.weekDays.includes(state.day) ? [...state.weekDays, state.day] : state.weekDays;
  state = { ...state, lastPlayDay: state.day, weekDays };
  const mode: QuestMode = input.kind === "ai" ? "ai" : input.kind;
  const facts: QFacts = { mode, online: true, win, completed, score: input.score, card: input.card, newDay };
  state = trackWeek(progressAll(state, grants, (def, slot) => advance(def, slot, facts)), facts);
  let dailyQuestCompleted = false;
  if (!state.dailyAll && bonusDue(state.daily, "daily")) {
    state = { ...state, dailyAll: true };
    dailyQuestCompleted = true;
    grants.push({ key: `qb:daily:${state.day}`, kind: "quest-bonus", ...ECONOMY.quests.dailyAllBonus, label: "일일 퀘스트 모두 완료" });
  }
  if (!state.weeklyAll && bonusDue(state.weekly, "weekly")) {
    state = { ...state, weeklyAll: true, counters: { ...state.counters, weeklyAll: (state.counters.weeklyAll ?? 0) + 1 } };
    grants.push({ key: `qb:weekly:${state.week}`, kind: "quest-bonus", ...ECONOMY.quests.weeklyAllBonus, label: "주간 퀘스트 모두 완료" });
  }

  /* achievement counters (≤ 40 matches a day; play days and daily quests are always counted) */
  const c = { ...state.counters };
  let mask = state.yachtFaceMask;
  if (newDay) c.days = (c.days ?? 0) + 1;
  if (dailyQuestCompleted) c.dailyQuests = (c.dailyQuests ?? 0) + 1;
  let streak = state.streak;
  if (input.kind === "random") streak = win ? streak + 1 : completed || !ECONOMY.abuse.forfeitNoWin ? 0 : streak;
  c.streak = Math.max(c.streak ?? 0, streak);
  if (state.achMatches < ECONOMY.daily.achievementMatches) {
    const add = (k: string, n = 1) => (c[k] = (c[k] ?? 0) + n);
    add("match");
    if (win) add("win");
    for (const cat of ["yacht", "large", "full"] as const) if ((input.card[cat] ?? 0) > 0) add(cat);
    c.best = Math.max(c.best ?? 0, input.score);
    if (input.score >= 200) add("t200");
    if (completed && categories.every((cat) => (input.card[cat] ?? 0) > 0)) add("noZero");
    if (input.card.sixes === 30) add("sixes30");
    const st = input.stats;
    if (st) {
      if (st.comeback30 && win) add("comeback30");
      if (st.firstRollYachts > 0) add("firstRollYacht", st.firstRollYachts);
      if (st.firstRollYachts >= 2) add("firstRollYacht2");
      if (st.firstRollLarge > 0) add("firstRollLarge", st.firstRollLarge);
      if (st.finalRoundYacht) add("finalRoundYacht");
      for (const f of st.yachtFaces) if (f >= 1 && f <= 6) mask |= 1 << (f - 1);
    }
    c.yachtFaces = popcount(mask);
    state = { ...state, achMatches: state.achMatches + 1 };
    // ACHIEVE-2: only matches that ended after the counters started (older ones belong to the backfill)
    if (state.a2 && input.endedAt >= state.a2.from) {
      const folded = foldA2(c, state.a2opp, a2MatchFacts(input));
      Object.assign(c, folded.counters);
      if (folded.seen) state = { ...state, a2opp: folded.seen };
    }
  }
  state = { ...state, counters: c, yachtFaceMask: mask, streak };
  const unlocked = unlockAchievements(state);
  return { state: unlocked.state, grants: [...grants, ...unlocked.grants], countable: true, rewarded: rewarded && position !== null && position <= ECONOMY.daily.reducedUntil && reason !== "low-score", position, reason };
}

/* ------------------------------------------------------------ OFFLINE-I ------------------------------------------------------------ */

export type OfflineInput = { matchId: string; mode: OfflineMode; won: boolean; endedAt: number; difficulty?: OfflineDifficulty };
/**
 * A verified offline match (server ticket + replayed transcript). Coins: `OFFLINE.match[mode]` up to
 * `OFFLINE.dailyCap` a day (online counters untouched). Progress: play-count quests, play days and the
 * "matches played" counter only (ledger key `o:<ticketId>`).
 */
export function applyOffline(prev: EconState, input: OfflineInput, account: { userId: string; member?: boolean }): MatchOutcome {
  let state = startA2(rollover(prev, account.userId, input.endedAt), input.endedAt);
  const grants: Grant[] = [];
  const today = state.offline?.day === state.day ? state.offline.count : 0;
  let reason = "ok";
  let rewarded = false;
  if (today >= OFFLINE.dailyCap) reason = "offline-cap";
  else {
    rewarded = true;
    const m = OFFLINE.match[input.mode];
    const d: OfflineDifficulty = input.mode === "ai" && input.difficulty !== undefined ? input.difficulty : 0;
    const won = input.mode === "ai" && input.won;
    const coins = m.complete + (won ? OFFLINE.aiWin[d] : 0);
    const sameDay = state.offline?.day === state.day;
    state = { ...state, offline: { day: state.day, count: today + 1 }, offlineDayWins: sameDay ? state.offlineDayWins ?? 0 : 0 };
    const key = `o:${input.matchId}`;
    grants.push({ key, kind: "match", coins, gems: 0, label: input.mode === "ai" ? "오프라인 AI 대전 완료" : input.mode === "solo" ? "1인 플레이 완료" : "로컬 대전 완료" });
    const dmb = dailyBonus(state, true);
    state = dmb.state;
    withBonus(grants, key, dmb.extra, "오프라인 경기 완료");
    if (dmb.grant) grants.push(dmb.grant);
    const ex = memberExtras(state, account.member === true);
    state = ex.state;
    withExtras(grants, key, ex.rest, ex.first, "오프라인 경기 완료");
    if (won) {
      const bit = 1 << d;
      if (OFFLINE.firstWinDaily[d] > 0 && !((state.offlineDayWins ?? 0) & bit)) {
        state = { ...state, offlineDayWins: (state.offlineDayWins ?? 0) | bit };
        grants.push({ key: `ofd:${state.day}:${d}`, kind: "event", coins: OFFLINE.firstWinDaily[d], gems: 0, label: `오늘 첫 승리 · ${DIFFICULTY_LABEL[d]}` });
      }
      if (OFFLINE.firstWinEver[d] > 0 && !((state.offlineEverWins ?? 0) & bit)) {
        state = { ...state, offlineEverWins: (state.offlineEverWins ?? 0) | bit };
        grants.push({ key: `ofe:${d}`, kind: "event", coins: OFFLINE.firstWinEver[d], gems: 0, label: `첫 승리 · ${DIFFICULTY_LABEL[d]}` });
      }
    }
  }
  const newDay = state.lastPlayDay !== state.day;
  const weekDays = newDay && !state.weekDays.includes(state.day) ? [...state.weekDays, state.day] : state.weekDays;
  state = { ...state, lastPlayDay: state.day, weekDays };
  // offline matches progress play-count, play-day, mode-variety and offline-mode quests only (no score, dice or win facts offline)
  const facts: QFacts = { mode: input.mode, online: false, win: false, completed: true, score: 0, card: null, newDay };
  state = trackWeek(progressAll(state, grants, (def, slot) => advance(def, slot, facts)), facts);
  let dailyQuestCompleted = false;
  if (!state.dailyAll && bonusDue(state.daily, "daily")) {
    state = { ...state, dailyAll: true };
    dailyQuestCompleted = true;
    grants.push({ key: `qb:daily:${state.day}`, kind: "quest-bonus", ...ECONOMY.quests.dailyAllBonus, label: "일일 퀘스트 모두 완료" });
  }
  if (!state.weeklyAll && bonusDue(state.weekly, "weekly")) {
    state = { ...state, weeklyAll: true, counters: { ...state.counters, weeklyAll: (state.counters.weeklyAll ?? 0) + 1 } };
    grants.push({ key: `qb:weekly:${state.week}`, kind: "quest-bonus", ...ECONOMY.quests.weeklyAllBonus, label: "주간 퀘스트 모두 완료" });
  }
  const c = { ...state.counters };
  if (newDay) c.days = (c.days ?? 0) + 1;
  if (dailyQuestCompleted) c.dailyQuests = (c.dailyQuests ?? 0) + 1;
  if (state.achMatches < ECONOMY.daily.achievementMatches) {
    c.match = (c.match ?? 0) + 1;
    // ACHIEVE-2 (D-417): verified offline completions per mode (no score, dice, win or difficulty facts offline)
    const key = input.mode === "solo" ? "offSolo" : input.mode === "local" ? "offLocal" : "offAi";
    c[key] = (c[key] ?? 0) + 1;
    state = { ...state, achMatches: state.achMatches + 1 };
  }
  state = { ...state, counters: c };
  const unlocked = unlockAchievements(state);
  return { state: unlocked.state, grants: [...grants, ...unlocked.grants], countable: true, rewarded, position: null, reason };
}

const DIFFICULTY_LABEL = ["매우 쉬움", "쉬움", "보통", "어려움", "매우 어려움"] as const;

/* ------------------------------------------------------------ ACHIEVE-2 ------------------------------------------------------------ */

const UPPER = ["aces", "deuces", "threes", "fours", "fives", "sixes"] as const;
/** Distinct opponents kept (enough for the largest threshold, 30). */
export const A2_OPPONENTS_KEPT = 40;
/** Start the ACHIEVE-2 counters (idempotent). Matches that ended before `from` are left to the backfill. */
export function startA2(state: EconState, now: number): EconState {
  return state.a2 ? state : { ...state, a2: { from: now, done: false } };
}

/**
 * ACHIEVE-2 counters of one countable server-verified match (pure; shared by live settlement and the backfill so both
 * count the same thing). `add`: increments; `max`: running maxima; `opponent`: a signed-in opponent to remember.
 */
export function a2MatchFacts(input: Pick<RewardInput, "kind" | "outcome" | "score" | "card" | "stats" | "opponentScore" | "field" | "co" | "opponentUserId" | "endReason">): { add: Record<string, number>; max: Record<string, number>; opponent: string | null } {
  const add: Record<string, number> = {};
  const max: Record<string, number> = {};
  const inc = (k: string, n = 1) => n > 0 && (add[k] = (add[k] ?? 0) + n);
  const completed = input.endReason === "completed";
  // EA-1 (switch `forfeitNoWin`): an opponent forfeit is not a win for the counters
  const win = input.outcome === "win" && (completed || !ECONOMY.abuse.forfeitNoWin);
  const card = input.card;
  const upper = UPPER.reduce((s, c) => s + (card[c] ?? 0), 0);
  if (upper >= 63) inc("upperBonus");
  max.upperBest = upper;
  if (UPPER.every((c, i) => (card[c] ?? 0) >= 3 * (i + 1))) inc("upperPar");
  if (input.score >= 250) inc("t250");
  if (input.score >= 220) inc("t220");
  if (input.score >= 180) inc("t180");
  if ((card.small ?? 0) > 0) inc("small");
  if ((card.four ?? 0) > 0) inc("four");
  if ((["four", "full", "small", "large", "yacht"] as const).every((c) => (card[c] ?? 0) > 0)) inc("allSpecial");
  if ((card.choice ?? 0) >= 28) inc("choice28");
  if ((card.four ?? 0) >= 28) inc("four28");
  if (completed && input.score >= 250 && categories.every((c) => (card[c] ?? 0) > 0)) inc("noZero250");
  if (win && input.score <= 120) inc("lowWin120");
  const twoPlayer = !input.field && typeof input.opponentScore === "number";
  const margin = twoPlayer ? input.score - (input.opponentScore as number) : null;
  if (win && margin !== null && completed) {
    if (margin <= 5) inc("tightWin");
    if (margin >= 100) inc("winBy100");
  }
  const st = input.stats;
  if (st) {
    if (st.yachtFaces.includes(6)) inc("yacht6");
    if (st.firstRollLarge >= 3) inc("firstRollLarge3");
    inc("firstRollFull", st.firstRollFull ?? 0);
    inc("lastRollYacht", st.lastRollYacht ?? 0);
    if ((st.yachtRolls ?? 0) >= 2) inc("yachtRolls2");
    if ((st.yachtRolls ?? 0) >= 3) inc("yachtRolls3");
    if (st.lastRoundComeback && win) inc("lastRoundComeback");
  }
  if (input.kind === "random") {
    inc("random");
    if (win) inc("randomWin");
  } else if (input.kind === "friend") inc("friend");
  else if (input.kind === "ai") {
    inc("aiPlay");
    if (win) inc("aiWin");
    max.aiBest = input.score;
    if (win && margin !== null && margin >= 100) inc("aiWinBy100");
  }
  // only a finished match whose other seats provably finished too counts (seat count alone is not proof)
  const eligible = completed && input.field ? multiEligible(input.field, input.co, {}) : null;
  if (input.field && eligible !== null) {
    inc("multi");
    if (eligible >= 5) inc("multi5");
    if (eligible >= 10) inc("multi10");
    if (input.field.rank === 1) inc("multiWin");
  }
  const opponent = input.kind !== "ai" && input.opponentUserId && !input.opponentUserId.startsWith("guest:") ? input.opponentUserId : null;
  return { add, max, opponent };
}

/** Fold `a2MatchFacts` into counters (and the distinct-opponent list). */
export function foldA2(counters: Record<string, number>, seen: readonly string[] | undefined, facts: ReturnType<typeof a2MatchFacts>): { counters: Record<string, number>; seen: string[] | undefined } {
  const c = { ...counters };
  for (const [k, v] of Object.entries(facts.add)) c[k] = (c[k] ?? 0) + v;
  for (const [k, v] of Object.entries(facts.max)) c[k] = Math.max(c[k] ?? 0, v);
  let list = seen ? [...seen] : undefined;
  if (facts.opponent) {
    const h = fnv(facts.opponent).toString(36);
    list = list ?? [];
    if (!list.includes(h) && list.length < A2_OPPONENTS_KEPT) list.push(h);
    c.opponents = list.length;
  }
  return { counters: c, seen: list };
}

/** Unlock every achievement whose counter reached its threshold (each once, by id). */
export function unlockAchievements(state: EconState): { state: EconState; grants: Grant[] } {
  const grants: Grant[] = [];
  const have = new Set(state.achievements);
  // derived counter: every mode finished at least once (quick, friend, offline AI, solo, local)
  const k = state.counters;
  const modesAll = (k.random ?? 0) > 0 && (k.friend ?? 0) > 0 && (k.offAi ?? 0) > 0 && (k.offSolo ?? 0) > 0 && (k.offLocal ?? 0) > 0 ? 1 : 0;
  if ((k.modesAll ?? 0) !== modesAll) state = { ...state, counters: { ...k, modesAll } };
  for (const a of ACHIEVEMENTS) {
    // retired achievements (server AI) are never unlocked again; the ones already earned stay
    if (a.retired || have.has(a.id) || (state.counters[a.key] ?? 0) < a.count) continue;
    have.add(a.id);
    grants.push({ key: `a:${a.id}`, kind: "achievement", coins: a.coins, gems: a.gems, label: `업적 · ${a.label}`, ...(a.item ? { item: a.item } : {}) });
  }
  return grants.length ? { state: { ...state, achievements: [...have] }, grants } : { state, grants };
}

/* ------------------------------------------------- Today's Yacht / Puzzle (QUEST-ACHIEVE-EXPAND-1) ------------------------------------------------- */

/**
 * A finished Today's Yacht official challenge (`dy`, once a day) or a correct Today's Puzzle answer (`pz`; `clear`: every
 * question of that day is now solved). The caller (worker daily API) delivers each event once, keyed by `dq:<date>` /
 * `pz:<date>:<id>`; the quest rewards themselves are idempotent through their own ledger keys.
 */
export type DailyEvent = { type: "dy"; endedAt: number; score: number } | { type: "pz"; endedAt: number; clear: boolean };
export function applyDailyEvent(prev: EconState, ev: DailyEvent, account: { userId: string }): { state: EconState; grants: Grant[] } {
  let state = rollover(prev, account.userId, ev.endedAt);
  const grants: Grant[] = [];
  const c = { ...state.counters };
  const w = state.wk && state.wk.week === state.week ? state.wk : { week: state.week, s: {}, modes: 0, sp: 0, run: 0, maxRun: 0 };
  const s = { ...w.s };
  const gain: Record<string, number> = {};
  const inc = (k: string) => {
    gain[k] = (gain[k] ?? 0) + 1;
    s[k] = (s[k] ?? 0) + 1;
  };
  if (ev.type === "dy") {
    inc("dy");
    c.dyDays = (c.dyDays ?? 0) + 1;
    if (ev.score >= 200) c.dyS200 = (c.dyS200 ?? 0) + 1;
  } else {
    inc("pz");
    c.pzSolved = (c.pzSolved ?? 0) + 1;
    const cur = state.pzDay?.day === state.day ? state.pzDay : { day: state.day, n: 0, clear: false };
    const n = cur.n + 1;
    if (n === 3) inc("pzday");
    let clear = cur.clear;
    if (ev.clear && !clear) {
      clear = true;
      c.pzClear = (c.pzClear ?? 0) + 1;
    }
    state = { ...state, pzDay: { day: state.day, n, clear } };
  }
  state = { ...state, counters: c, wk: { ...w, s } };
  state = progressAll(state, grants, (def, slot) => {
    const n = gain[def.metric] ?? 0;
    if (!n) return slot;
    const progress = Math.min(def.count, slot.progress + n);
    return { ...slot, progress, done: progress >= def.count };
  });
  const unlocked = unlockAchievements(state);
  return { state: unlocked.state, grants: [...grants, ...unlocked.grants] };
}

/** Sanity check of a stored state (corrupt JSON must never crash the account): fall back to a fresh one. */
export function loadEconState(raw: string | null | undefined, userId: string, now: number): EconState {
  if (!raw) return newEconState(userId, now);
  try {
    const s = JSON.parse(raw) as EconState;
    if (s?.v !== 1 || !Array.isArray(s.daily) || !Array.isArray(s.weekly) || typeof s.counters !== "object") return newEconState(userId, now);
    return rollover(s, userId, now);
  } catch {
    return newEconState(userId, now);
  }
}

/* ----------------------------------------------------------- match statistics ----------------------------------------------------------- */

type LogEvent =
  | { type: "turnStarted"; playerId: string; round: number }
  | { type: "diceRolled"; playerId: string; dice: number[]; roll: number }
  | { type: "categoryScored"; playerId: string; category: Category; points: number; dice: number[] }
  | { type: string; [k: string]: unknown };

const isYacht = (d: number[]) => d.length === 5 && d.every((v) => v === d[0]);
const isFull = (d: number[]) => {
  const n = Array(7).fill(0);
  for (const v of d) n[v]++;
  return d.length === 5 && n.includes(3) && n.includes(2);
};
const isLarge = (d: number[]) => {
  const s = [...d].sort().join("");
  return s === "12345" || s === "23456";
};

/**
 * Roll-level facts of a finished match for one player, computed by the room from its own authoritative
 * event log at the end of the match (no per-roll storage, nothing taken from the client).
 */
export function matchStats(log: readonly LogEvent[], playerId: string, opponentId: string | null, winners: readonly string[]): MatchStats {
  const out: MatchStats = { firstRollYachts: 0, firstRollLarge: 0, finalRoundYacht: false, yachtFaces: [], comeback30: false, firstRollFull: 0, lastRollYacht: 0, yachtRolls: 0, lastRoundComeback: false };
  let round = 0;
  let lastRoll = 0;
  let yachtThisTurn = false;
  const totals: Record<string, number> = {};
  const counts: Record<string, number> = {};
  const uppers: Record<string, number> = {};
  let checked = false;
  let checked11 = false;
  const won = winners.length === 1 && winners[0] === playerId;
  for (const e of log) {
    if (e.type === "turnStarted" && (e as { playerId: string }).playerId === playerId) {
      round = (e as { round: number }).round;
      yachtThisTurn = false;
    }
    if (e.type === "diceRolled" && (e as { playerId: string }).playerId === playerId) {
      const dice = (e as { dice: number[] }).dice;
      lastRoll = (e as { roll: number }).roll;
      if (isYacht(dice) && !yachtThisTurn) {
        yachtThisTurn = true;
        out.yachtRolls!++;
      }
      if (lastRoll === 1) {
        if (isYacht(dice)) out.firstRollYachts++;
        if (isLarge(dice)) out.firstRollLarge++;
        if (isFull(dice)) out.firstRollFull!++;
      }
    }
    if (e.type === "categoryScored") {
      const ev = e as { playerId: string; category: Category; points: number; dice: number[] };
      totals[ev.playerId] = (totals[ev.playerId] ?? 0) + ev.points;
      counts[ev.playerId] = (counts[ev.playerId] ?? 0) + 1;
      if ((UPPER as readonly string[]).includes(ev.category)) uppers[ev.playerId] = (uppers[ev.playerId] ?? 0) + ev.points;
      if (ev.playerId === playerId && ev.category === "yacht" && ev.points === 50) {
        out.yachtFaces.push(ev.dice[0]);
        if (round === 12) out.finalRoundYacht = true;
        if (lastRoll === 3) out.lastRollYacht!++;
      }
      // After round 9 of both players (upper bonus not included — same as the research definition).
      if (!checked && opponentId && counts[playerId] === 9 && counts[opponentId] === 9) {
        checked = true;
        if ((totals[opponentId] ?? 0) - (totals[playerId] ?? 0) >= 30) out.comeback30 = won;
      }
      // ACHIEVE-2: behind once both filled 11 categories (bonus included), then won in the last round.
      if (!checked11 && opponentId && counts[playerId] === 11 && counts[opponentId] === 11) {
        checked11 = true;
        const withBonus = (id: string) => (totals[id] ?? 0) + ((uppers[id] ?? 0) >= 63 ? 35 : 0);
        out.lastRoundComeback = won && withBonus(opponentId) > withBonus(playerId);
      }
    }
  }
  return out;
}
