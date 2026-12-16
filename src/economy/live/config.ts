/**
 * Live economy configuration — the operating model `M3i-W30` (docs/economy/ECONOMY-RESEARCH.md §16,
 * DECISIONS D-034/D-035, docs/economy/LIVE-ECONOMY.md). Every amount the server grants or charges is
 * read from this one versioned object; nothing else in the code base hard-codes a reward or a price.
 *
 * Change rules:
 *  - Bump `version` whenever a number changes. Ledger rows store the version they were granted under,
 *    so a later re-calibration can be audited (never rewrite history; grant/deduct with new rows).
 *  - Lowering a reward after launch hurts trust (D-031): prefer adding events/bonuses over cutting.
 *  - Ids of quests, achievements and items are permanent: never reuse an id with another meaning.
 *
 * Shared by the Worker (authoritative) and the web client (display only).
 */
import type { Category } from "../../engine";
import { ACHIEVEMENTS_V2, type A2Group } from "./achievements-v2";
import { ACHIEVEMENTS_V3_ROWS } from "./achievements-v3";
import { questsKo } from "../../i18n/quests";

export type MatchKind = "random" | "friend" | "ai";
/** The server's day/week boundary: 00:00 KST (UTC+9) for every player, weeks start on Monday. */
export const RESET_OFFSET_MS = 9 * 3600_000;

/**
 * QUEST-ACHIEVE-EXPAND-1 (D-1500) metrics beyond the original play / win / days / category ones:
 * `modes` distinct modes played (set), `offai` / `solo` offline AI / one-player games, `friend` / `random` online friend /
 * quick matches, `upper` upper-section bonus (63+), `score` matches of at least `min` points, `special` distinct special
 * categories scored (set of four, full, small, large, yacht), `streak` quick-match win streak, `dy` Today's Yacht days,
 * `pz` Today's Puzzle correct answers, `pzday` days with at least 3 correct puzzle answers.
 */
export type QuestMetric = "play" | "win" | "days" | Category | "modes" | "offai" | "solo" | "friend" | "random" | "upper" | "score" | "special" | "streak" | "dy" | "pz" | "pzday";
export type QuestPeriod = "daily" | "weekly" | "monthly";
export type QuestDef = {
  id: string;
  period: QuestPeriod;
  difficulty: 0 | 1 | 2;
  label: string;
  metric: QuestMetric;
  count: number;
  /** `score` quests: the score a match must reach. */
  min?: number;
  /** One of the ten weekly quests that existed before QUEST-ACHIEVE-EXPAND-1: the fallback pool of players without history. */
  legacy?: true;
  /** i18n key of the label for the new quests (src/i18n/quests.ts); `label` stays the Korean text of ledger rows. */
  labelKey?: string;
};
/** Quests of one family never share a week / month (a play-count quest must not fill two slots). */
export const questFamily = (q: QuestDef): string =>
  q.metric === "offai" ? "ai" : q.metric === "streak" ? "win" : q.metric === "dy" || q.metric === "pz" || q.metric === "pzday" ? "daily" : q.metric;
/** The weekly statistic a quest is judged by in the play history (`s<min>` for score quests). */
export const questStat = (q: QuestDef): string => (q.metric === "score" ? `s${q.min}` : q.metric);
export type AchievementDef = {
  id: string;
  group: "cumulative" | "skill" | "luck" | "special" | "collection" | A2Group;
  label: string;
  /** Counter key in the player's achievement counters (see src/economy/live/rewards.ts `bumpCounters`). */
  key: string;
  count: number;
  gems: number;
  coins: number;
  /** Shown as "???" until unlocked (symbolic, extremely rare). */
  hidden?: boolean;
  /** Achievement-only item granted on unlock (never purchasable). */
  item?: string;
  /** Can no longer be reached (the server AI was retired, D-1291): never unlocked again, hidden while locked, shown once earned. */
  retired?: true;
  /** i18n key of the label (src/i18n/quests.ts); `label` stays the Korean text used in ledger rows. */
  labelKey?: string;
  /** Expected matches for an intermediate player (research), null = not reachable in simulation. */
  expectedMatches: number | null;
};

const ach = (id: string, group: AchievementDef["group"], label: string, key: string, count: number, gems: number, expectedMatches: number | null, extra: Partial<AchievementDef> = {}): AchievementDef => ({
  id,
  group,
  label,
  key,
  count,
  gems,
  // M3i: achievement coins = gems × 7 (`achievementCoinPerGem`), symbolic ones grant no coins.
  coins: extra.hidden ? 0 : gems * 7,
  expectedMatches,
  ...extra,
});

export const ECONOMY = {
  /**
   * @3 (ECONOMY-2 BAL, OWNER adopted 2026-11-29, decision cmsg_012b5mPN1bhJJ1JNbsYDmRxe6vzmsZ7r1ZJBLGdaoW5vNw,
   * docs/economy/ECONOMY-2-RESEARCH.md D-330~D-335): quests ×1.1 (rounded to 5), a 4th daily slot,
   * the daily bonus after 3 slots, mode-agnostic quests in the easy/normal pools, the daily match bonus.
   */
  /**
   * @4 (ECONOMY-3 BAL-HYBRID, OWNER adopted 2026-11-30, project message cmsg_012b5mPN1bhJJ1JNbsYDmRxeUrE5Xqg6ztpgEPBFFCJ3DZ,
   * docs/economy/ECONOMY-3-RESEARCH.md D-560~D-569): tier prices R and GEM-15 gem prices (TIER_PRICES), tiered upgrade
   * ratios (UPGRADE_COINS), score-linked online match coins (`scoreCoins`), the reduced tier only from 60 points, the
   * front-loaded daily match bonus, the members' rest bonus, a 500-coin welcome, +50 on each of a member's first 3
   * rewarded matches, a one-time starter pick (`starterPick`) and tiered duplicate refunds (draw.ts).
   */
  version: "M3i-W30@4",
  model: "M3i-W30",
  /**
   * Per-match coins by mode (completed matches of signed-in players only). @4: `complete` is the fixed part; a
   * completed match adds `scoreCoins` for the player's own server-computed score (D-563, SC-MIX12).
   */
  match: {
    random: { complete: 4, win: 3, draw: 2 },
    friend: { complete: 4, win: 0, draw: 0 },
    ai: { complete: 1, win: 2, draw: 0 },
  } satisfies Record<MatchKind, { complete: number; win: number; draw: number }>,
  /**
   * @4 score-linked part of a full-reward online match: 1 coin per `per` points of the player's own score, at most
   * `max`. An opponent's forfeit (no final score) pays `forfeit` instead, so it pays what it paid before @4. Offline
   * scores are client claims and never pay (D-331).
   */
  scoreCoins: { per: 20, max: 12, forfeit: 6 },
  daily: {
    /** 1st..10th rewarded match of the day: full reward (+ boosts). */
    fullMatches: 10,
    /** 11th..30th: a flat amount per match (win/draw bonuses and boosts do not apply). */
    reducedUntil: 30,
    reducedCoins: 3,
    /** @4 (D-563): a completed match pays the reduced tier only with at least this score (score dumping). */
    reducedMinScore: 60,
    /**
     * Friend matches: at most this many pay the FULL reward per day. ECON-PAIR-3b (OWNER 2026-12-03, D-1132): a normally
     * completed friend match beyond it pays `reducedCoins` (within the daily positions) and progresses quests and
     * achievements like any other match; an opponent's forfeit beyond it pays nothing.
     */
    friendRewarded: 10,
    /**
     * Quick (random) matches against the same opponent: at most this many rewarded per day; `null` = no such limit.
     * EA-1 (BUG-ECON-ABUSE) set it to 3 for random AND friend matches, ECON-PAIR-2 raised it to 10. ECON-PAIR-3
     * (OWNER direction 2026-12-03, D-1130) abolished it for FRIEND matches and guest-seat tags: playing the same friend
     * again and again is normal use. It stays at 10 for random matches only: the matchmaker's repeat-pair avoidance is
     * soft (the same two players are paired again after 20 s of waiting), so it does not stop two accounts that queue
     * together from farming the quick-match bonuses. Friends are bounded by `friendRewarded`, guest seats by
     * `guestOpponentRewarded`, everyone by the daily positions, self-play (`abuse.selfPlay`) and the forfeit rules.
     */
    sameOpponentRewarded: 10 as number | null,
    /**
     * EA-1: matches against ANY guest seat (random + friend): at most this many rewarded per day. A guest key costs
     * nothing to make, so a per-guest cap alone is bypassed by opening a new private window.
     */
    guestOpponentRewarded: 5,
    /** Achievement counters take at most this many matches per day (quests and stats are not capped). */
    achievementMatches: 40,
    /** Server AI matches a player may START per day (abort-to-reroll fishing is bounded by starts). */
    aiStarts: 30,
  },
  /**
   * EA-1 anti-abuse eligibility (docs/economy/ECON-ABUSE-1.md). A match that is not rewarded because of the friend,
   * same-opponent or guest-opponent cap, or that is self-play against the account's own linked guest key, also does
   * not progress quests, achievements, the win streak or play days. An opponent forfeit counts as a played match but
   * not as a win for quests, achievements and the streak (the coin rule already pays no win bonus for it).
   */
  antiAbuse: "EA-1" as const,
  /**
   * EA-1 switches, ON since the OWNER adopted them (2026-11-30T08:07Z, BUG-ECON-ABUSE);
   * with every switch off the rules are exactly the pre-EA-1 ones. `selfPlay` and the `friendSameOpponent` /
   * `guestSeatCap` extensions limit coins; `cappedProgress` and `forfeitNoWin` limit quests / achievements / streaks.
   */
  abuse: {
    /** A match against a guest key linked to the same account grants and counts nothing. */
    selfPlay: true as boolean,
    /** The same-opponent daily cap also covers friend matches and guest seats (by key tag). */
    friendSameOpponent: true as boolean,
    /** All guest seats together: at most `guestOpponentRewarded` rewarded matches a day. */
    guestSeatCap: true as boolean,
    /** A match not rewarded because of a friend (forfeit beyond the cap) / same-opponent / guest cap progresses no quest, achievement or streak. */
    cappedProgress: true as boolean,
    /** An opponent's forfeit is not a win for win quests, win achievements and the win streak. */
    forfeitNoWin: true as boolean,
  },
  /** An opponent's forfeit still pays completion (no win bonus) once I have filled this many categories. */
  forfeitCompletionMinCategories: 6,
  newUser: { coins: 500, gems: 20, boostDays: 7, boostPerMatch: 5 },
  /** @4 (D-564): a member's first rewarded matches ever (achievement counter `match` below this length) pay these extra coins. */
  firstMatches: [50, 50, 50] as readonly number[],
  /**
   * @4 (D-564) rest bonus for members: `perDay` coins for each day without play since the last play day (at most
   * `maxDays`), added to the first rewarded match of the day. Never more than a player who played every day got.
   */
  restBonus: { perDay: 15, maxDays: 2 },
  /**
   * @4 ECON-MULTI-1 (OWNER approved 2026-11-30T11:13Z, D-660~669, docs/economy/ECON-MULTI-RESEARCH.md): extra coins of a
   * completed friend match with 3+ players, on top of completion + score coins. Counted by ELIGIBLE players, never by
   * seats: the server record carries `field.co.completed` (EA-2: the other seats that finished all 12 rounds); an eligible
   * seat is fresh (under the same-opponent cap with me today). Without `co.completed` nothing is paid (the room cannot
   * prove who is eligible). Guests count
   * `guestWeight` each, at most `guestMax` of them. Paid only in the full-reward tier of a rewarded match (EA-1 gate),
   * at most `perMatchMax` a match and `perDayMax` a day. `table` = [from this many eligible players, coins]; the rank
   * pool grows from `rampFrom` to `rampTo` players and the last place keeps `floor` of it.
   */
  multi: {
    on: true as boolean,
    guestWeight: 0.5,
    guestMax: 4,
    table: { turns: [[3, 3], [5, 7], [9, 12], [15, 18]], simultaneous: [[3, 3], [5, 5], [9, 7], [15, 9]] } as Record<"turns" | "simultaneous", [number, number][]>,
    rankPool: { turns: 6, simultaneous: 3, floor: 0.5, rampFrom: 2, rampTo: 10 },
    perMatchMax: 24,
    perDayMax: 40,
    /**
     * A co-player is "fresh" for the multiplayer bonus only with fewer than this many rewarded matches with me today;
     * `null` = every finished co-player counts (ECON-PAIR-3, D-1130). The bonus stays bounded without it: at most
     * `perMatchMax` a match, `perDayMax` a day and the friend cap; guest seats still count `guestWeight`, at most `guestMax`.
     */
    freshBelow: null as number | null,
  },
  /**
   * @4 (D-564) starter pick: once per member account (new and existing; never a guest wallet) one free item of these
   * tiers and categories, chosen by the player (ledger `starter`).
   */
  starterPick: { tiers: ["common", "rare"] as readonly TierId[], categories: ["dice", "board"] as readonly string[] },
  quests: {
    /** Daily slots by position: easy, normal, hard, and (@3) a second normal slot. */
    dailySlots: [0, 1, 2, 1] as const,
    dailyCoins: [15, 20, 35, 20] as const,
    dailyGems: [0, 0, 0, 0] as const,
    /** Paid once when this many daily slots are done (@3: 3 of 4, so the 4th slot is optional). */
    dailyBonusAt: 3,
    dailyAllBonus: { coins: 15, gems: 1 },
    weeklyCoins: [75, 110, 145] as const,
    weeklyGems: [2, 3, 5] as const,
    weeklyAllBonus: { coins: 75, gems: 5 },
    dailyRerolls: 1,
    /** QUEST-ACHIEVE-EXPAND-1 monthly challenge: three slots (easy, normal, hard), coins only, ×0.5 of the weekly pace. */
    monthlyCoins: [50, 80, 130] as const,
    monthlyGems: [0, 0, 0] as const,
    monthlyAllBonus: { coins: 60, gems: 0 },
    /** Trailing weeks of play history judged for the weekly (4) and the monthly (8) assignment; at least `historyMin` weeks are needed. */
    historyWeeksWeekly: 4,
    historyWeeksMonthly: 8,
    historyMin: 2,
  },
  /**
   * @3 daily match bonus (D-333): the first `matches` eligible matches of the KST day (all modes, members and
   * guest wallets) pay `online` / `offline` coins on top of their own reward — folded into that match's ledger
   * row — and the `matches`-th pays `completion` once (ledger `dmb:<day>`). Eligible: an online match that used
   * a daily position (not over a friend / same-opponent cap), or an offline match inside the offline daily cap.
   */
  dailyMatchBonus: {
    matches: 5,
    /** @4 (D-564, L-FRONT): by position 1..5 of the day, front-loaded for players with 1–2 matches a day. */
    online: [12, 8, 6, 4, 2] as readonly number[],
    offline: [6, 4, 3, 2, 1] as readonly number[],
    /** Paid with the 5th eligible match, by that match's kind. */
    completion: { online: 5, offline: 10 },
  },
  /**
   * ACHIEVE-2 (OWNER adopted BAL): the new achievements' list amounts (live formula, scale 1·1) are multiplied by
   * this when granted. The 38 live achievements keep their amounts.
   */
  achievementsV2Scale: { coins: 1, gems: 0.5 },
  /**
   * Special events: none at launch. Each entry adds `perMatch` coins to full-reward matches inside
   * [start, end) and pays `reward` once after `minMatches` rewarded matches in the window.
   */
  events: [] as { id: string; label: string; start: number; end: number; perMatch: number; minMatches: number; reward: { coins: number; gems: number } }[],
  /** Account deletion: a re-created account gets no new-user grant for this long (no identity is kept). */
  rejoinWelcomeCooldownMs: 30 * 86_400_000,
} as const;

/* ------------------------------------------------------------------ quests ------------------------------------------------------------------ */
// Final pools (docs/economy/LIVE-ECONOMY.md §퀘스트): beginner expected matches ≤ ~12 per daily quest,
// one quest per difficulty, one free re-roll per day. Score thresholds are achievements, not quests.
const LEGACY_AND_DAILY_ROWS: readonly QuestDef[] = [
  { id: "d.play1", period: "daily", difficulty: 0, label: "경기 1회 완료", metric: "play", count: 1 },
  // @3 (D-332): mode-agnostic quests (offline games count) only in the easy / normal pools.
  { id: "d.any2", period: "daily", difficulty: 0, label: "아무 모드 경기 2회", metric: "play", count: 2 },
  { id: "d.any4", period: "daily", difficulty: 1, label: "아무 모드 경기 4회", metric: "play", count: 4 },
  { id: "d.play3", period: "daily", difficulty: 0, label: "경기 3회 완료", metric: "play", count: 3 },
  { id: "d.full1", period: "daily", difficulty: 0, label: "풀 하우스 기록", metric: "full", count: 1 },
  { id: "d.small1", period: "daily", difficulty: 0, label: "스몰 스트레이트 기록", metric: "small", count: 1 },
  { id: "d.win1", period: "daily", difficulty: 1, label: "1승", metric: "win", count: 1 },
  { id: "d.play5", period: "daily", difficulty: 1, label: "경기 5회 완료", metric: "play", count: 5 },
  { id: "d.large1", period: "daily", difficulty: 1, label: "라지 스트레이트 기록", metric: "large", count: 1 },
  { id: "d.win2", period: "daily", difficulty: 2, label: "2승", metric: "win", count: 2 },
  { id: "d.yacht1", period: "daily", difficulty: 2, label: "요트 기록", metric: "yacht", count: 1 },
  { id: "w.play15", period: "weekly", difficulty: 0, label: "경기 15회 완료", metric: "play", count: 15, legacy: true },
  { id: "w.days5", period: "weekly", difficulty: 0, label: "5일 플레이", metric: "days", count: 5, legacy: true },
  { id: "w.any25", period: "weekly", difficulty: 1, label: "아무 모드 경기 25회", metric: "play", count: 25, legacy: true },
  { id: "w.days4", period: "weekly", difficulty: 0, label: "4일 플레이", metric: "days", count: 4, legacy: true },
  { id: "w.full8", period: "weekly", difficulty: 0, label: "풀 하우스 8회", metric: "full", count: 8, legacy: true },
  { id: "w.win7", period: "weekly", difficulty: 1, label: "7승", metric: "win", count: 7, legacy: true },
  { id: "w.yacht2", period: "weekly", difficulty: 1, label: "요트 2회", metric: "yacht", count: 2, legacy: true },
  { id: "w.large8", period: "weekly", difficulty: 1, label: "라지 스트레이트 8회", metric: "large", count: 8, legacy: true },
  { id: "w.win12", period: "weekly", difficulty: 2, label: "12승", metric: "win", count: 12, legacy: true },
  { id: "w.yacht4", period: "weekly", difficulty: 2, label: "요트 4회", metric: "yacht", count: 4, legacy: true },
];
/** QUEST-ACHIEVE-EXPAND-1 (D-1500): 18 more weekly candidates (the slot rewards are unchanged) and the 11 monthly challenges; their labels are dictionary texts (`quest.<id>`). */
const NEW_QUEST_ROWS: readonly Omit<QuestDef, "label">[] = [
  { id: "w.mode3", period: "weekly", difficulty: 0, metric: "modes", count: 3 },
  { id: "w.ai3", period: "weekly", difficulty: 0, metric: "offai", count: 3 },
  { id: "w.solo5", period: "weekly", difficulty: 0, metric: "solo", count: 5 },
  { id: "w.friend2", period: "weekly", difficulty: 0, metric: "friend", count: 2 },
  { id: "w.dy3", period: "weekly", difficulty: 0, metric: "dy", count: 3 },
  { id: "w.pz5", period: "weekly", difficulty: 0, metric: "pz", count: 5 },
  { id: "w.small6", period: "weekly", difficulty: 0, metric: "small", count: 6 },
  { id: "w.upper2", period: "weekly", difficulty: 1, metric: "upper", count: 2 },
  { id: "w.s180x2", period: "weekly", difficulty: 1, metric: "score", min: 180, count: 2 },
  { id: "w.sp4", period: "weekly", difficulty: 1, metric: "special", count: 4 },
  { id: "w.win3", period: "weekly", difficulty: 1, metric: "win", count: 3 },
  { id: "w.rand8", period: "weekly", difficulty: 1, metric: "random", count: 8 },
  { id: "w.pzday2", period: "weekly", difficulty: 1, metric: "pzday", count: 2 },
  { id: "w.s220", period: "weekly", difficulty: 2, metric: "score", min: 220, count: 1 },
  { id: "w.s200x3", period: "weekly", difficulty: 2, metric: "score", min: 200, count: 3 },
  { id: "w.upper4", period: "weekly", difficulty: 2, metric: "upper", count: 4 },
  { id: "w.sp5", period: "weekly", difficulty: 2, metric: "special", count: 5 },
  { id: "w.streak3", period: "weekly", difficulty: 2, metric: "streak", count: 3 },
  // monthly challenge (11): three slots a month, drawn from players' own play history (coins only)
  { id: "m.days12", period: "monthly", difficulty: 0, metric: "days", count: 12 },
  { id: "m.play40", period: "monthly", difficulty: 0, metric: "play", count: 40 },
  { id: "m.dy10", period: "monthly", difficulty: 0, metric: "dy", count: 10 },
  { id: "m.mode4", period: "monthly", difficulty: 1, metric: "modes", count: 4 },
  { id: "m.win15", period: "monthly", difficulty: 1, metric: "win", count: 15 },
  { id: "m.pzday6", period: "monthly", difficulty: 1, metric: "pzday", count: 6 },
  { id: "m.s180x8", period: "monthly", difficulty: 1, metric: "score", min: 180, count: 8 },
  { id: "m.upper10", period: "monthly", difficulty: 2, metric: "upper", count: 10 },
  { id: "m.s220x3", period: "monthly", difficulty: 2, metric: "score", min: 220, count: 3 },
  { id: "m.yacht6", period: "monthly", difficulty: 2, metric: "yacht", count: 6 },
  { id: "m.s250", period: "monthly", difficulty: 2, metric: "score", min: 250, count: 1 },
];
export const QUESTS: readonly QuestDef[] = [
  ...LEGACY_AND_DAILY_ROWS,
  ...NEW_QUEST_ROWS.map((q) => ({ ...q, label: questsKo[`quest.${q.id}` as keyof typeof questsKo], labelKey: `quest.${q.id}` })),
];
export const questById = (id: string) => QUESTS.find((q) => q.id === id) ?? null;

/* --------------------------------------------------------------- achievements --------------------------------------------------------------- */
// Gems: 1.5·√(expected matches of an intermediate player), rounded, cap 100 (docs/economy/results/achievements.json).
/** The 38 achievements live before ACHIEVE-2 (ids, conditions and rewards unchanged). */
export const ACHIEVEMENTS_V1: readonly AchievementDef[] = [
  ach("a.match.10", "cumulative", "경기 10회 완료", "match", 10, 5, 10),
  ach("a.match.100", "cumulative", "경기 100회 완료", "match", 100, 15, 100),
  ach("a.match.500", "cumulative", "경기 500회 완료", "match", 500, 30, 500),
  ach("a.match.1000", "cumulative", "경기 1000회 완료", "match", 1000, 50, 1000),
  ach("a.win.10", "cumulative", "10승", "win", 10, 5, 20),
  ach("a.win.100", "cumulative", "100승", "win", 100, 20, 200),
  ach("a.win.500", "cumulative", "500승", "win", 500, 50, 1000),
  ach("a.yacht.1", "cumulative", "요트 1회", "yacht", 1, 5, 5.2),
  ach("a.yacht.10", "cumulative", "요트 10회", "yacht", 10, 10, 52),
  ach("a.yacht.50", "cumulative", "요트 50회", "yacht", 50, 20, 260),
  ach("a.yacht.200", "cumulative", "요트 200회", "yacht", 200, 50, 1039),
  ach("a.large.10", "cumulative", "라지 스트레이트 10회", "large", 10, 5, 13),
  ach("a.large.100", "cumulative", "라지 스트레이트 100회", "large", 100, 15, 130),
  ach("a.full.10", "cumulative", "풀 하우스 10회", "full", 10, 5, 13),
  ach("a.full.100", "cumulative", "풀 하우스 100회", "full", 100, 15, 130),
  ach("s.200", "skill", "200점 이상 달성", "best", 200, 5, 5.3),
  ach("s.250", "skill", "250점 이상 달성", "best", 250, 10, 62),
  ach("s.270", "skill", "270점 이상 달성", "best", 270, 30, 370),
  ach("s.200x25", "skill", "200점 이상 25회", "t200", 25, 15, 133),
  ach("s.nozero", "skill", "0점 칸 없이 경기 완료", "noZero", 1, 10, 39),
  ach("s.comeback", "skill", "9라운드 후 30점 이상 뒤지다 역전승", "comeback30", 1, 10, 46),
  ach("s.streak5", "skill", "무작위 대전 5연승", "streak", 5, 10, 62),
  ach("s.streak10", "skill", "무작위 대전 10연승", "streak", 10, 70, 2046),
  ach("l.firstyacht", "luck", "첫 굴림 요트", "firstRollYacht", 1, 15, 116),
  ach("l.sixes30", "luck", "헥사 30점(6 다섯 개)", "sixes30", 1, 15, 84),
  ach("l.finalyacht", "luck", "마지막 라운드 요트", "finalRoundYacht", 1, 50, 1212),
  ach("l.firstlarge10", "luck", "첫 굴림 라지 스트레이트 10회", "firstRollLarge", 10, 10, 27),
  ach("c.yachtfaces", "collection", "1~6 모든 눈으로 요트", "yachtFaces", 6, 15, 90),
  ach("c.days.7", "collection", "7일 플레이", "days", 7, 10, 42),
  ach("c.days.30", "collection", "30일 플레이", "days", 30, 20, 180),
  ach("c.days.100", "collection", "100일 플레이", "days", 100, 40, 600),
  ach("c.dq.30", "collection", "일일 퀘스트 30회 완료", "dailyQuests", 30, 30, 375),
  ach("c.items.3", "collection", "아이템 3개 보유", "items", 3, 10, null),
  ach("c.items.10", "collection", "아이템 10개 보유", "items", 10, 20, null),
  // Symbolic (special tier): achievement-only titles, hidden until unlocked, gems only.
  ach("x.firstyacht2", "special", "한 경기 첫 굴림 요트 2회", "firstRollYacht2", 1, 100, 25580, { hidden: true, item: "title.lucky_star" }),
  ach("x.300", "special", "300점 이상", "best", 300, 100, null, { hidden: true, item: "title.300" }),
  ach("x.310", "special", "310점 이상", "best", 310, 100, null, { hidden: true, item: "title.310" }),
  ach("x.perfect", "special", "323점 완벽한 경기", "best", 323, 100, null, { hidden: true, item: "title.perfect" }),
];
/**
 * ACHIEVE-2 (D-415~D-423): the owner adopted ECONOMY-2 package BAL on 2026-11-29 (achievements: coins ×1, gems ×0.5 of the
 * design list in achievements-v2.ts, which is generated by scripts/achieve/achieve2-design.ts). Device records ("device")
 * are never server achievements: the client shows them from this device's own records and they pay nothing.
 * The list is part of this module's exported data, so the `rewards` policy fingerprint covers every amount.
 */
/** The eight server-AI achievements: the server AI was retired (D-1291/D-1292), so none can be reached any more. */
const RETIRED_SERVER_AI: ReadonlySet<string> = new Set(["ai.srv.play.10", "ai.srv.play.100", "ai.srv.win.1", "ai.srv.win.10", "ai.srv.win.50", "ai.srv.win.200", "ai.srv.big100", "ai.srv.250"]);
const AI_HUNTER_ITEM = "title.ach.ai_hunter";
export const ACHIEVEMENTS_SERVER_V2: readonly AchievementDef[] = ACHIEVEMENTS_V2.filter((a) => a.verify !== "device").map((a) => ({
  id: a.id,
  group: a.group,
  label: a.label,
  key: a.key,
  count: a.count,
  gems: Math.round(a.gems * ECONOMY.achievementsV2Scale.gems),
  coins: Math.round(a.coins * ECONOMY.achievementsV2Scale.coins),
  expectedMatches: a.expectedMatches,
  ...(a.hidden ? { hidden: true } : {}),
  ...(a.item ? { item: a.item } : {}),
  ...(RETIRED_SERVER_AI.has(a.id) ? { retired: true as const } : {}),
  // the achievement-only item "AI 사냥꾼" moved to the offline AI achievement (its recipients keep it)
  ...(a.id === "ai.off.play.200" ? { item: AI_HUNTER_ITEM } : {}),
}));
/**
 * QUEST-ACHIEVE-EXPAND-1 (D-1500): the 34 new achievements. Amounts follow the live formula with the ACHIEVE-2 scale:
 * base gems = round(1.5·√E) (cap 100), coins = 7·base gems × coins scale, gems = base gems × gems scale.
 */
export const ACHIEVEMENTS_V3: readonly AchievementDef[] = ACHIEVEMENTS_V3_ROWS.map((a) => {
  const base = Math.min(100, Math.round(1.5 * Math.sqrt(a.expected)));
  return {
    id: a.id,
    group: a.group,
    label: questsKo[`ach.${a.id}` as keyof typeof questsKo],
    labelKey: `ach.${a.id}`,
    key: a.key,
    count: a.count,
    gems: Math.round(base * ECONOMY.achievementsV2Scale.gems),
    coins: Math.round(base * 7 * ECONOMY.achievementsV2Scale.coins),
    expectedMatches: a.expected,
  };
});
export const ACHIEVEMENTS: readonly AchievementDef[] = [...ACHIEVEMENTS_V1, ...ACHIEVEMENTS_SERVER_V2, ...ACHIEVEMENTS_V3];
export const achievementById = (id: string) => ACHIEVEMENTS.find((a) => a.id === id) ?? null;

/* ------------------------------------------------------------- prices / upgrades ------------------------------------------------------------- */
export type TierId = "basic" | "common" | "rare" | "epic" | "legendary" | "mythic" | "special";
export const TIERS: readonly { id: TierId; label: string }[] = [
  { id: "basic", label: "기본" },
  { id: "common", label: "일반" },
  { id: "rare", label: "고급" },
  { id: "epic", label: "영웅" },
  { id: "legendary", label: "전설" },
  { id: "mythic", label: "신화" },
  { id: "special", label: "특수" },
];
/** Default list prices per tier (an item may override). Special-tier prices are decided per item. */
export const TIER_PRICES: Record<Exclude<TierId, "special">, { coins: number; gems: number }> = {
  basic: { coins: 0, gems: 0 },
  // @4 (D-562 price R, D-565 GEM-15: gems = coins / 15, rounded to a clean number)
  common: { coins: 250, gems: 15 },
  rare: { coins: 700, gems: 45 },
  epic: { coins: 1800, gems: 120 },
  legendary: { coins: 4500, gems: 300 },
  mythic: { coins: 11000, gems: 730 },
};
/**
 * Upgrade cost in coins (always coins, also for items bought with gems): Lv1→2, Lv2→3. @4 (D-562, U-TIER): common and
 * rare 30% / 60% of the tier price, epic 40% / 80%, legendary and mythic 50% / 100%.
 */
export const UPGRADE_COINS: Record<Exclude<TierId, "special" | "basic">, [number, number]> = {
  common: [75, 150],
  rare: [210, 420],
  epic: [720, 1440],
  legendary: [2250, 4500],
  mythic: [5500, 11000],
};
export const MAX_LEVEL = 3;
/** Equip slots: base and max per kind; the price of the n-th extra slot (coins or gems, buyer's choice). */
export const SLOTS = {
  emote: { base: 4, max: 8 },
  chat: { base: 6, max: 10 },
  prices: [
    { coins: 500, gems: 25 },
    { coins: 1000, gems: 50 },
    { coins: 1500, gems: 80 },
    { coins: 2500, gems: 120 },
  ],
} as const;

/** The economy day (KST) of a time: an integer, also the key of daily quests. */
export const economyDay = (t: number) => Math.floor((t + RESET_OFFSET_MS) / 86_400_000);
/** Monday-based economy week. Day 0 (1970-01-01) was a Thursday, so +3 aligns weeks to Monday. */
export const economyWeek = (t: number) => Math.floor((economyDay(t) + 3) / 7);
/** Calendar month of the economy day (KST), as year × 12 + month index. */
export const economyMonth = (t: number) => {
  const d = new Date(economyDay(t) * 86_400_000);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};
/** Start of the next economy day / week (UTC ms) — for "resets in" labels. */
export const nextDayStart = (t: number) => (economyDay(t) + 1) * 86_400_000 - RESET_OFFSET_MS;
/** Start of the next calendar month (KST). */
export const nextMonthStart = (t: number) => {
  const d = new Date(economyDay(t) * 86_400_000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - RESET_OFFSET_MS;
};
export const nextWeekStart = (t: number) => ((economyWeek(t) + 1) * 7 - 3) * 86_400_000 - RESET_OFFSET_MS;
