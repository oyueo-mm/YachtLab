import { categories, type Card, type Category } from "../engine";
import { socialItem } from "../social/catalog";

/**
 * AI-SOCIAL-1 / AI-PERSONALITY-1: rule-based reactions for an AI opponent (no LLM, no external API).
 *
 * Independence rules (tested in tests/ai-social.test.ts):
 *  - The reactor only receives PUBLIC events (what a human at the table could see: dice on the table,
 *    scores written, the other side's reactions). It never receives the AI's decision, its evaluation,
 *    win probability or model internals, so nothing hidden can leak through a reaction.
 *  - It never touches the game RNG or `Math.random`; it has its own seeded generator, so turning it on or
 *    off cannot change a single die, an AI move or a result.
 *  - It never calls back into the AI, the engine's transition or any state: it only returns "say this
 *    item after this delay". The screen shows it; strategy code is not imported here.
 *  - Personality is independent of AI difficulty.
 */

export const AI_PERSONALITIES = ["calm", "friendly", "competitive", "emotional", "playful", "silent"] as const;
export type AiPersonality = (typeof AI_PERSONALITIES)[number];

/** What happened, in table-visible terms. */
export type PublicEvent =
  | { t: "start" }
  | { t: "roll"; seat: number; rollNo: number; dice: number[] }
  | { t: "score"; seat: number; category: Category; points: number; cardBefore: Card; cardAfter: Card; totalsBefore: number[]; totalsAfter: number[]; round: number }
  | { t: "end"; totals: number[]; winner: number | "draw" }
  /** The human sent a preset (chat/emote id from the social catalog). */
  | { t: "peer"; id: string };

export type Situation =
  | "greet" | "near_yacht_self" | "near_yacht_peer" | "missed_yacht" | "yacht_self" | "yacht_peer"
  | "big_self" | "big_peer" | "bonus_self" | "bonus_peer" | "zero_self"
  | "comeback_self" | "behind_self" | "tight_game" | "win" | "lose" | "draw"
  | "reply_praise" | "reply_greet" | "reply_gg" | "reply_cheer" | "reply_rematch" | "reply_other";

export type Reaction = { id: string; situation: Situation; delayMs: number };

type Pool = Partial<Record<AiPersonality | "default", readonly string[]>>;

const c = (id: string) => "chat." + id;
const e = (id: string) => "emote." + id;

/** Candidate items per situation. Only light, friendly lines: no taunts (the impact-style provocations are excluded). */
export const POOLS: Record<Situation, Pool> = {
  greet: { default: [c("good_luck"), c("hello"), e("smile")], competitive: [c("good_luck"), e("cool")], playful: [c("hello"), e("dice")] },
  near_yacht_self: { default: [e("please"), c("dice_help"), e("clover"), c("this_time"), c("yacht_chance")], calm: [c("calm"), e("think")], competitive: [c("yacht_chance"), e("fired_up"), c("this_time")], playful: [c("dice_help"), e("dice"), e("clover")], emotional: [e("please"), c("this_time"), c("nervous")], friendly: [e("clover"), e("please")] },
  near_yacht_peer: { default: [c("nervous"), e("sweat")], friendly: [c("fighting"), e("clover")], competitive: [c("nervous"), e("think")], playful: [e("sweat"), e("think")] },
  missed_yacht: { default: [c("almost"), e("cry"), c("so_close")], calm: [e("sweat")], competitive: [e("fired_up"), e("sweat")], playful: [e("sweat"), e("laugh"), c("dice_help")], friendly: [c("so_close"), e("sweat")] },
  yacht_self: { default: [e("party"), e("sparkles"), c("legend_game"), e("fire")], calm: [e("sparkles"), e("smile")], friendly: [e("party"), e("yay"), c("legend_game")], competitive: [c("planned"), e("confident"), e("cool")], emotional: [e("party"), e("yay"), e("wow"), e("gasp")], playful: [e("laugh"), c("lucky_day"), c("it_worked"), e("dice")] },
  yacht_peer: { default: [e("wow"), e("gasp"), c("great"), e("clap")], calm: [e("clap"), c("nice")], friendly: [e("clap"), c("congrats"), c("great")], competitive: [e("fired_up"), c("not_over")], emotional: [e("gasp"), e("wow"), e("cry")], playful: [e("laugh"), e("gasp"), c("legend_game")] },
  big_self: { default: [e("sparkles"), e("yay"), e("thumbs_up")], calm: [e("smile")], competitive: [e("cool"), c("it_worked")], playful: [c("lucky_skill"), e("dice")], emotional: [e("yay"), e("party")] },
  big_peer: { default: [c("nice"), e("thumbs_up"), e("clap"), c("good_pick")], calm: [e("thumbs_up")], competitive: [c("not_over"), e("think")], emotional: [e("wow"), e("clap")] },
  bonus_self: { default: [c("bonus_get"), e("hundred"), e("target")], calm: [e("smile")], playful: [c("bonus_get"), e("cool")] },
  bonus_peer: { default: [c("great"), e("clap"), c("nice"), e("wow")], competitive: [e("think"), c("not_over")], calm: [e("clap")] },
  zero_self: { default: [e("sweat"), e("think")], emotional: [e("cry"), e("sweat")], playful: [e("sweat"), e("laugh")], calm: [e("think")] },
  comeback_self: { default: [c("comeback"), c("turnaround"), e("fired_up"), c("not_over")], calm: [e("think")], friendly: [e("yay"), c("fun_game")] },
  behind_self: { default: [c("still_chance"), c("not_over"), e("think"), e("sweat"), c("keep_playing")], calm: [e("think")], friendly: [c("fun_game"), c("still_chance")], competitive: [c("keep_playing"), c("not_over"), e("fired_up")], emotional: [e("cry"), e("please")] },
  tight_game: { default: [c("nervous"), c("fun_game"), e("sweat"), c("calm")], calm: [c("calm")], competitive: [c("nervous"), e("fired_up")], emotional: [c("nervous"), e("sweat")] },
  win: { default: [c("gg"), c("rematch"), e("handshake"), c("fun_game")], calm: [c("gg"), e("handshake")], friendly: [c("gg"), e("handshake"), c("lucky")], competitive: [c("gg"), c("rematch")], emotional: [e("party"), c("gg")], playful: [c("lucky"), e("laugh"), c("rematch")] },
  lose: { default: [c("gg"), e("handshake"), c("congrats"), c("great")], calm: [c("gg"), e("handshake")], friendly: [c("congrats"), c("gg")], competitive: [c("rematch"), c("learn")], emotional: [e("cry"), c("congrats"), c("gg")], playful: [e("sweat"), c("rematch"), c("congrats")] },
  draw: { default: [c("gg"), e("handshake"), c("fun_game"), c("rematch")] },
  reply_praise: { default: [e("smile"), c("thanks"), e("thumbs_up")], competitive: [e("cool"), e("smile")], calm: [e("smile")] },
  reply_greet: { default: [c("hello"), e("smile"), c("good_luck")] },
  reply_gg: { default: [c("gg"), e("handshake")] },
  reply_cheer: { default: [c("thanks"), e("thumbs_up"), e("smile")], competitive: [e("fired_up")] },
  reply_rematch: { default: [e("thumbs_up"), c("fighting")] },
  reply_other: { default: [e("smile"), e("sweat")], playful: [e("laugh"), e("smile")] },
};

/** How the human's own presets are read (everything not listed counts as "other"). */
const PEER_KIND: Record<string, Situation> = {
  [c("great")]: "reply_praise", [c("nice")]: "reply_praise", [c("congrats")]: "reply_praise", [c("nice_roll")]: "reply_praise", [c("good_pick")]: "reply_praise",
  [e("clap")]: "reply_praise", [e("thumbs_up")]: "reply_praise", [e("fire")]: "reply_praise", [e("hundred")]: "reply_praise", [e("crown")]: "reply_praise",
  [c("hello")]: "reply_greet", [c("good_luck")]: "reply_greet", [e("smile")]: "reply_greet",
  [c("gg")]: "reply_gg", [e("handshake")]: "reply_gg", [c("see_you")]: "reply_gg", [c("fun_game")]: "reply_gg",
  [c("rematch")]: "reply_rematch",
  [c("fighting")]: "reply_cheer", [c("still_chance")]: "reply_cheer", [c("so_close")]: "reply_cheer", [c("almost")]: "reply_cheer", [e("cry")]: "reply_cheer",
};
export const peerSituation = (id: string): Situation => PEER_KIND[id] ?? "reply_other";

type Profile = {
  /** Overall eagerness 0..1 (silent = 0). */
  sensitivity: number;
  /** Minimum gap between two reactions (not applied to the opening, the finish or a Yacht). */
  cooldownMs: number;
  /** Budget per game (the finish and Yacht moments are free). */
  maxPerGame: number;
  /** Chance to answer one of the human's presets. */
  reply: number;
  /** Situation weights (default 1). */
  likes: Partial<Record<Situation, number>>;
};

export const PROFILES: Record<AiPersonality, Profile> = {
  calm: { sensitivity: 0.5, cooldownMs: 20_000, maxPerGame: 4, reply: 0.3, likes: { near_yacht_self: 0.3, near_yacht_peer: 0.2, missed_yacht: 0.4, zero_self: 0.4, behind_self: 0.4, tight_game: 0.6, big_self: 0.5, big_peer: 0.5 } },
  friendly: { sensitivity: 0.8, cooldownMs: 9_000, maxPerGame: 8, reply: 0.7, likes: { yacht_peer: 1.4, big_peer: 1.3, bonus_peer: 1.4, near_yacht_peer: 1.2, comeback_self: 0.5, zero_self: 0.5 } },
  competitive: { sensitivity: 0.8, cooldownMs: 9_000, maxPerGame: 7, reply: 0.45, likes: { comeback_self: 1.5, behind_self: 1.3, tight_game: 1.3, big_self: 1.2, yacht_self: 1.2, big_peer: 0.6 } },
  emotional: { sensitivity: 1, cooldownMs: 5_000, maxPerGame: 12, reply: 0.6, likes: { near_yacht_self: 1.4, missed_yacht: 1.5, yacht_peer: 1.3, zero_self: 1.2 } },
  playful: { sensitivity: 0.9, cooldownMs: 7_000, maxPerGame: 9, reply: 0.55, likes: { near_yacht_self: 1.2, missed_yacht: 1.2, zero_self: 1.2, tight_game: 0.7 } },
  silent: { sensitivity: 0, cooldownMs: 0, maxPerGame: 0, reply: 0, likes: {} },
};

/** Base importance 0..1 and whether the moment skips the cooldown/budget. */
const SALIENCE: Record<Situation, { s: number; free?: boolean }> = {
  greet: { s: 0.6, free: true }, near_yacht_self: { s: 0.45 }, near_yacht_peer: { s: 0.25 }, missed_yacht: { s: 0.6 }, yacht_self: { s: 1, free: true }, yacht_peer: { s: 0.9, free: true },
  big_self: { s: 0.4 }, big_peer: { s: 0.3 }, bonus_self: { s: 0.55 }, bonus_peer: { s: 0.5 }, zero_self: { s: 0.35 },
  comeback_self: { s: 0.6 }, behind_self: { s: 0.35 }, tight_game: { s: 0.45 }, win: { s: 1, free: true }, lose: { s: 1, free: true }, draw: { s: 1, free: true },
  reply_praise: { s: 1 }, reply_greet: { s: 1 }, reply_gg: { s: 1 }, reply_cheer: { s: 1 }, reply_rematch: { s: 1 }, reply_other: { s: 0.5 },
};

/** mulberry32 — the reactor's private generator (never the game's). */
export function reactionRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UPPER = categories.slice(0, 6);
const upperSum = (card: Card) => UPPER.reduce((s, k) => s + (card[k] ?? 0), 0);
const maxSame = (dice: number[]) => Math.max(...[1, 2, 3, 4, 5, 6].map((v) => dice.filter((d) => d === v).length));

export type ReactorOptions = {
  personality: AiPersonality;
  aiSeat: number;
  /** Seed for the reactor's own generator (e.g. derived from the match id, NOT the game seed stream). */
  seed: number;
  /** 0..1 multiplier from a player setting ("적게" = 0.5). 0 turns reactions off. */
  frequency?: number;
};

export class AiReactor {
  private rng: () => number;
  private used = new Map<string, number>();
  private lastAt = -Infinity;
  private count = 0;
  /** Reactions since the human last sent one (fatigue). */
  private unanswered = 0;
  private maxSeenThisTurn = 0;
  private greeted = false;
  private ended = false;
  private situationUses = new Map<Situation, number>();

  constructor(private opt: ReactorOptions) {
    this.rng = reactionRng(opt.seed);
  }

  get personality() {
    return this.opt.personality;
  }
  get reactionsSent() {
    return this.count;
  }

  /** Feed one public event; returns at most one reaction to show after `delayMs`. */
  observe(ev: PublicEvent, nowMs: number): Reaction | null {
    const profile = PROFILES[this.opt.personality];
    const freq = this.opt.frequency ?? 1;
    if (profile.sensitivity === 0 || freq <= 0) return null;
    if (ev.t === "peer") this.unanswered = 0;
    const found = this.situationsOf(ev);
    // Highest weighted importance wins; one reaction per event.
    let best: { sit: Situation; w: number } | null = null;
    for (const sit of found) {
      const w = SALIENCE[sit].s * (profile.likes[sit] ?? 1);
      if (!best || w > best.w) best = { sit, w };
    }
    if (!best) return null;
    const { sit } = best;
    const free = !!SALIENCE[sit].free;
    const isReply = sit.startsWith("reply_");
    if (this.ended) return null;
    if (!free && !isReply) {
      if (this.count >= Math.round(profile.maxPerGame * freq)) return null;
      if (nowMs - this.lastAt < profile.cooldownMs / Math.max(freq, 0.25)) return null;
    }
    // Replies keep a short gap so a flurry of human presets is not echoed one-for-one.
    if (isReply && nowMs - this.lastAt < 2500) return null;
    let p: number;
    if (isReply) p = profile.reply * freq;
    else if (free) p = Math.min(1, (this.opt.personality === "calm" ? 0.85 : 1) * Math.min(1, freq + 0.25));
    else p = Math.min(1, best.w * profile.sensitivity * freq);
    if (!isReply) p *= Math.pow(0.7, Math.max(0, this.unanswered - 1));
    if (this.rng() >= p) return null;
    const id = this.pick(sit);
    if (!id) return null;
    this.used.set(id, (this.used.get(id) ?? 0) + 1);
    this.situationUses.set(sit, (this.situationUses.get(sit) ?? 0) + 1);
    this.lastAt = nowMs;
    this.count++;
    this.unanswered++;
    if (sit === "win" || sit === "lose" || sit === "draw") this.ended = true;
    const delayMs = Math.round((sit === "win" || sit === "lose" || sit === "draw" ? 1000 : isReply ? 800 : 650) + this.rng() * (isReply ? 1200 : 850));
    return { id, situation: sit, delayMs };
  }

  private pick(sit: Situation): string | null {
    const pool = POOLS[sit];
    const base = (pool[this.opt.personality] ?? pool.default ?? []).filter((id) => {
      const item = socialItem(id);
      return !!item && !item.retired && item.style !== "impact";
    });
    if (!base.length) return null;
    // Prefer items not used yet in this game; weight the rest by 1/(1+uses)^2 so repeats are rare.
    const weights = base.map((id) => 1 / (1 + (this.used.get(id) ?? 0)) ** 2);
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.rng() * total;
    for (let i = 0; i < base.length; i++) {
      r -= weights[i];
      if (r <= 0) return base[i];
    }
    return base[base.length - 1];
  }

  private situationsOf(ev: PublicEvent): Situation[] {
    const ai = this.opt.aiSeat;
    switch (ev.t) {
      case "start":
        if (this.greeted) return [];
        this.greeted = true;
        return ["greet"];
      case "roll": {
        const out: Situation[] = [];
        const same = maxSame(ev.dice);
        const mine = ev.seat === ai;
        if (ev.rollNo === 1) this.maxSeenThisTurn = same;
        if (ev.rollNo === 2 && same === 4) out.push(mine ? "near_yacht_self" : "near_yacht_peer");
        if (ev.rollNo === 3 && mine && this.maxSeenThisTurn === 4 && same < 5) out.push("missed_yacht");
        // remember four-of-a-kind after roll 2 for the final roll check
        if (ev.rollNo === 2) this.maxSeenThisTurn = same;
        return out;
      }
      case "score": {
        const out: Situation[] = [];
        const mine = ev.seat === ai;
        if (ev.category === "yacht" && ev.points > 0) out.push(mine ? "yacht_self" : "yacht_peer");
        else if (ev.points === 0 && mine) out.push("zero_self");
        else if (((ev.category === "full" || ev.category === "four") && ev.points >= 20) || (ev.category === "large" && ev.points > 0)) out.push(mine ? "big_self" : "big_peer");
        if (upperSum(ev.cardBefore) < 63 && upperSum(ev.cardAfter) >= 63) out.push(mine ? "bonus_self" : "bonus_peer");
        const standing = standingSituation(ai, ev.totalsBefore, ev.totalsAfter, ev.round);
        if (standing) out.push(standing);
        return out;
      }
      case "end":
        if (ev.winner === "draw") return ["draw"];
        return [ev.winner === ai ? "win" : "lose"];
      case "peer":
        return [peerSituation(ev.id)];
    }
  }
}

/**
 * Standing situations that need both scores (comeback / behind / tight). The screen passes totals after a
 * score is written; kept separate so `observe` can stay a per-event function.
 */
export function standingSituation(aiSeat: number, before: number[], after: number[], round: number): Situation | null {
  const other = 1 - aiSeat;
  const diffBefore = before[aiSeat] - before[other];
  const diffAfter = after[aiSeat] - after[other];
  if (round >= 6 && diffBefore < 0 && diffAfter > 0) return "comeback_self";
  if (round >= 6 && diffAfter <= -30) return "behind_self";
  if (round >= 10 && Math.abs(diffAfter) <= 10) return "tight_game";
  return null;
}
