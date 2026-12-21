import { categories, upper, type Card, type Category } from "../engine";
import { ACHIEVEMENTS, ECONOMY, questById } from "../economy/live/config";
import { questReward, type QuestSlot } from "../economy/live/rewards";
import { tr } from "../i18n/tm";

/**
 * MULTI-ENGAGEMENT (D-670…): what a player can still reach in the match they are playing, and what leaving now
 * gives up. Pure and presentation-only: it never pays or decides anything. Everything that looks like a reward is
 * an ESTIMATE from the published rules and the player's own economy snapshot — the server's receipt after the
 * match is the only truth (EA-1 caps, same-opponent limits and the daily position can still change it).
 *
 * Honesty rules (OWNER 11-30):
 *  - a goal that can no longer be reached is not shown;
 *  - a reward line appears only while the player is still eligible (signed in, snapshot read, not out of the match);
 *  - nothing here says that already earned coins are lost; it only says what finishing would add;
 *  - the resign button is never hidden and asked about once.
 */

/** The most one category can still score (5 dice). Small straight is a flat 15. */
export const CATEGORY_MAX: Record<Category, number> = { aces: 5, deuces: 10, threes: 15, fours: 20, fives: 25, sixes: 30, choice: 30, four: 30, full: 30, small: 15, large: 30, yacht: 50 };
export const UPPER_BONUS_AT = 63;
export const UPPER_BONUS = 35;

const open = (card: Card) => categories.filter((c) => card[c] === undefined);
export const roundsFilled = (card: Card) => categories.length - open(card).length;
/** Most points the open categories can still add (the upper bonus counts when it can still be reached). */
export function maxGain(card: Card): number {
  const cats = open(card);
  const base = cats.reduce((s, c) => s + CATEGORY_MAX[c], 0);
  return base + (upper(card) < UPPER_BONUS_AT && upperReachable(card) ? UPPER_BONUS : 0);
}
/** Whether the upper section can still reach 63 (every open upper category at its best). */
export function upperReachable(card: Card): boolean {
  const best = categories.slice(0, 6).reduce((s, c) => s + (card[c] ?? (CATEGORY_MAX[c] as number)), 0);
  return best >= UPPER_BONUS_AT;
}

export type GoalPlayer = { playerId: string; total: number; card: Card; status?: string };
export type Goal = {
  id: "rank" | "best" | "bonus" | "finish" | "quest" | "achievement";
  /** One short line for the chip / list. */
  label: string;
  /** True when finishing the match is what earns it (rewarded goals). */
  rewarded?: boolean;
};

/** What the economy snapshot says about the signed-in player (null: signed out or not read yet → no reward lines). */
export type GoalProfile = {
  /** Highest final score of a counted match (counter `best`), 0 when none. */
  best: number;
  /** Rewarded matches already used today (the daily position of the next match is this + 1). */
  rewardedToday: number;
  daily: QuestSlot[];
  weekly: QuestSlot[];
  counters: Record<string, number>;
  achievements: string[];
};

export type GoalInput = {
  me: string;
  players: GoalPlayer[];
  profile: GoalProfile | null;
  /** The server AI seat is present (server AI matches pay the AI amount). */
  ai?: boolean;
};

/** Competition rank with shared ranks, active players first (same rule as the table chips). */
export function rankOf(players: GoalPlayer[], me: string): number {
  const mine = players.find((p) => p.playerId === me);
  if (!mine) return 0;
  return 1 + players.filter((p) => (p.status ?? "active") === "active" && p.total > mine.total).length;
}

/** Coins a finished match would pay at today's next daily position (completion part only), or null for none. */
export function estimateCompletionCoins(profile: GoalProfile, ai = false): number | null {
  const position = profile.rewardedToday + 1;
  if (position <= ECONOMY.daily.fullMatches) return ai ? ECONOMY.match.ai.complete : ECONOMY.match.friend.complete;
  if (position <= ECONOMY.daily.reducedUntil) return ECONOMY.daily.reducedCoins;
  return null;
}

/** Quests this match could finish or advance by being played to the end (estimate, from the card as it is now). */
export function questChances(profile: GoalProfile, card: Card): { label: string; coins: number; gems: number; done: boolean }[] {
  const out: { label: string; coins: number; gems: number; done: boolean }[] = [];
  const scan = (slots: QuestSlot[], period: "daily" | "weekly") =>
    slots.forEach((slot, index) => {
      if (slot.done) return;
      const def = questById(slot.id);
      if (!def) return;
      // play quests advance by finishing; a category quest advances once that category has points on the card.
      const advances = def.metric === "play" || (def.metric !== "win" && def.metric !== "days" && (card[def.metric as Category] ?? 0) > 0);
      if (!advances) return;
      const completes = slot.progress + 1 >= def.count;
      const { coins, gems } = questReward(period, index);
      out.push({ label: `${period === "daily" ? tr("일일") : tr("주간")} · ${def.label}`, coins: completes ? coins : 0, gems: completes ? gems : 0, done: completes });
    });
  scan(profile.daily, "daily");
  scan(profile.weekly, "weekly");
  return out.sort((a, b) => Number(b.done) - Number(a.done)).slice(0, 2);
}

/** Achievements one more completed match would unlock (counter one below the target). */
export function achievementChances(profile: GoalProfile, players: number): string[] {
  const out: string[] = [];
  for (const a of ACHIEVEMENTS) {
    if (profile.achievements.includes(a.id)) continue;
    const key = a.key;
    const have = profile.counters[key] ?? 0;
    // `match` is the only counter that every completed match advances; `multi` also needs 3+ players.
    if (key !== "match" && !(key === "multi" && players >= 3)) continue;
    if (have + 1 >= a.count) out.push(a.label);
  }
  return out.slice(0, 2);
}

/** The personal goals worth showing right now, most useful first. Unreachable goals are left out. */
export function matchGoals(input: GoalInput): Goal[] {
  const mine = input.players.find((p) => p.playerId === input.me);
  if (!mine || (mine.status ?? "active") !== "active") return [];
  const left = categories.length - roundsFilled(mine.card);
  if (left <= 0) return [];
  const gain = maxGain(mine.card);
  const goals: Goal[] = [];

  const rank = rankOf(input.players, input.me);
  const ahead = input.players.filter((p) => (p.status ?? "active") === "active" && p.total > mine.total).sort((a, b) => a.total - b.total)[0];
  if (ahead && rank > 1) {
    const gap = ahead.total - mine.total;
    // To move up it is enough to tie (ranks are shared); impossible even if the player in front scored nothing more → hidden.
    if (gap <= gain) goals.push({ id: "rank", label: tr("{p0}위까지 {gap}점", { p0: rank - 1, gap }) });
  } else if (rank === 1 && input.players.filter((p) => (p.status ?? "active") === "active").length > 1) {
    const next = input.players.filter((p) => p.playerId !== input.me && (p.status ?? "active") === "active").sort((a, b) => b.total - a.total)[0];
    // a tie at the top is not a lead to defend (e.g. the first round, everyone on 0)
    if (next && mine.total > next.total) goals.push({ id: "rank", label: tr("1위 지키기 · {total}점 앞", { total: mine.total - next.total }) });
  }

  const best = input.profile?.best ?? 0;
  if (best > 0) {
    if (mine.total >= best) goals.push({ id: "best", label: tr("개인 최고 {best}점 넘는 중", { best }) });
    else if (mine.total + gain >= best) goals.push({ id: "best", label: tr("개인 최고 {best}점까지 {total}점", { best, total: best - mine.total }) });
  }

  const up = upper(mine.card);
  if (up < UPPER_BONUS_AT && upperReachable(mine.card)) goals.push({ id: "bonus", label: tr("상단 보너스 +{UPPER_BONUS} · {p1}점 남음", { UPPER_BONUS, p1: UPPER_BONUS_AT - up }) });
  return goals;
}

export type ResignFacts = {
  /** "2/12" style progress. */
  filled: number;
  left: number;
  /** Reward lines (empty when the player is not eligible or the profile is unknown). */
  lines: string[];
  /** Personal goals still reachable (same list as the chip). */
  goals: Goal[];
  /** A short reassurance when something is shown; never claims that earned coins are lost. */
  note: string | null;
};

/**
 * Facts for the resign / leave confirmation. `lines` are what finishing could add, worded as estimates.
 * Own resign pays nothing (rules in src/economy/live/rewards.ts: "My own resign/timeout: nothing"), so these are
 * the things that would not happen — not a loss of anything already in the wallet.
 */
export function resignFacts(input: GoalInput & { opponents?: number }): ResignFacts {
  const mine = input.players.find((p) => p.playerId === input.me);
  const filled = mine ? roundsFilled(mine.card) : 0;
  const left = categories.length - filled;
  const goals = matchGoals(input);
  const lines: string[] = [];
  const profile = input.profile;
  if (profile && mine && left > 0) {
    const coins = estimateCompletionCoins(profile, input.ai);
    if (coins !== null) lines.push(tr("끝까지 마치면 경기 완료 보상 약 {coins}코인", { coins }));
    for (const q of questChances(profile, mine.card)) lines.push(q.done ? tr("끝까지 마치면 퀘스트 완료 가능 · {label}{p1}", { label: q.label, p1: q.coins ? tr(" ({coins}코인{p1})", { coins: q.coins, p1: q.gems ? ` +${q.gems}보석` : "" }) : "" }) : tr("끝까지 마치면 퀘스트 진행 · {label}", { label: q.label }));
    for (const a of achievementChances(profile, input.players.length)) lines.push(tr("끝까지 마치면 업적 달성 가능 · {a}", { a }));
  }
  return {
    filled,
    left,
    lines,
    goals,
    note: lines.length ? tr("예상이에요. 실제 지급은 경기 후 서버가 정해요(일일 한도·상대 조건 등). 이미 가진 재화는 그대로예요.") : null,
  };
}
