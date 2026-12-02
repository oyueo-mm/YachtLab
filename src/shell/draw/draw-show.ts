/**
 * Draw (뽑기) choreography — pure, deterministic and unit-tested (NEXT-1 1-A).
 *
 * The server decides the dice, the hand and the item before anything moves (DrawPanel only starts the
 * show after the receipt arrived). Everything here is presentation: it reads the receipt and returns
 * timings, so no animation can change a result, show a different one or ask for a second reward.
 *
 * Shape of one draw:
 *   charge  the request is in flight: dice rattle in the cup (no black, silent wait)
 *   throw   real physics throw; the table light climbs the tier ladder one step at a time
 *           (일반 → 고급 → 영웅 → 전설 → 신화) and stops at the hand's tier; high tiers end in slow motion
 *   reveal  the tier's own moment (different shape, light, camera, particles and sound per tier)
 *   result  the item showcase (new / duplicate)
 */
import { HANDS, DRAW_TIERS, type DrawHand, type DrawTier } from "../../economy/live/draw";

export type DrawPhase = "idle" | "charge" | "grab" | "throw" | "reveal" | "result";

export type TierShow = {
  /** 0 (일반) … 4 (신화). */
  rank: number;
  /** ms from the throw start at which the light climbs to each next tier (rank entries). */
  ladder: number[];
  /**
   * 0..1: how much the physics playback slows over the last part of the throw (3D only). The ending of a
   * big hand plays out in slow motion; a common hand settles at normal speed.
   */
  slowFinish: number;
  /** ms of darkness and heartbeat before the reveal burst (신화 only). */
  hush: number;
  /** ms the reveal moment lasts after the burst, before the showcase. */
  reveal: number;
  /** Particle count of the burst (scaled down on low effect budgets). */
  particles: number;
  /** Camera: how far the board pushes in (scale) and how hard it shakes (px). */
  push: number;
  shake: number;
  /** Background dims during the reveal (0..1). */
  dim: number;
  /** Burst shape (not just a colour): see draw-stage.css. */
  burst: "puff" | "ring" | "sigil" | "rays" | "nova";
};

const SHOWS: Record<DrawTier, Omit<TierShow, "rank" | "ladder">> = {
  common: { slowFinish: 0, hush: 0, reveal: 380, particles: 8, push: 1, shake: 0, dim: 0, burst: "puff" },
  rare: { slowFinish: 0.15, hush: 0, reveal: 760, particles: 14, push: 1.02, shake: 0, dim: 0.1, burst: "ring" },
  epic: { slowFinish: 0.35, hush: 0, reveal: 1000, particles: 22, push: 1.04, shake: 2, dim: 0.25, burst: "sigil" },
  legendary: { slowFinish: 0.5, hush: 0, reveal: 1350, particles: 30, push: 1.06, shake: 4, dim: 0.45, burst: "rays" },
  mythic: { slowFinish: 0.62, hush: 520, reveal: 1800, particles: 42, push: 1.08, shake: 7, dim: 0.7, burst: "nova" },
};

/** First ladder step after the dice leave the hand, then one step per LADDER_STEP; 신화 waits a breath longer. */
export const LADDER_START = 380;
export const LADDER_STEP = 340;
export const MYTHIC_BREATH = 260;
/** Shortest charge: even an instant reply shows the dice being shaken (no flicker). */
export const MIN_CHARGE_MS = 520;

export const tierRank = (tier: DrawTier) => DRAW_TIERS.indexOf(tier);

export function tierShow(tier: DrawTier): TierShow {
  const rank = tierRank(tier);
  const ladder = Array.from({ length: rank }, (_, i) => LADDER_START + i * LADDER_STEP + (i === 3 ? MYTHIC_BREATH : 0));
  return { rank, ladder, ...SHOWS[tier] };
}

/** Physics playback rate multiplier at a point of the throw (0..1 of its frames). 1 = real time. */
export function slowRate(progress: number, slowFinish: number): number {
  if (slowFinish <= 0 || progress <= 0.5) return 1;
  // Ease in over 50 % → 80 % of the frames, then hold: the last tumbles and the settle play slowly.
  const t = Math.min(1, (progress - 0.5) / 0.3);
  const eased = t * t * (3 - 2 * t);
  return 1 - slowFinish * eased;
}

/**
 * Which dice make the hand (ids into `dice`), for highlighting. Uses the same rules as the server's
 * `drawHand`: a straight lights one die per value; pairs / sets light the matching values.
 */
export function handDice(dice: readonly number[], hand: DrawHand): number[] {
  const all = dice.map((_, i) => i);
  if (hand === "yacht" || hand === "full") return all;
  if (hand === "none") return [];
  if (hand === "large" || hand === "small") {
    const runs = hand === "large" ? [[1, 2, 3, 4, 5], [2, 3, 4, 5, 6]] : [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]];
    const run = runs.find((r) => r.every((v) => dice.includes(v))) ?? [];
    return run.map((v) => dice.indexOf(v));
  }
  const counts = new Map<number, number>();
  for (const v of dice) counts.set(v, (counts.get(v) ?? 0) + 1);
  const need = hand === "four" ? 4 : hand === "triple" ? 3 : 2;
  const values = new Set([...counts].filter(([, c]) => c >= need).map(([v]) => v));
  return all.filter((i) => values.has(dice[i]));
}

/** The hand's tier (the dice decide it; the item is drawn from that tier's pool on the server). */
export const handTier = (hand: DrawHand): DrawTier => HANDS[hand].tier;

/** Sound cue plan, composed from existing sounds so mute / volume / bus mix apply unchanged. */
export type DrawCue = { sfx: "clack" | "fxWhoosh" | "fxSparkle" | "fxBell" | "fxCoin" | "fxFanfare" | "combo" | "grand" | "yachtHit" | "impact" | "score"; delay: number; intensity?: number };

/** One climb of the ladder: a short rising accent (brighter for each step). */
export function ladderCue(step: number): DrawCue[] {
  return [{ sfx: step >= 3 ? "fxBell" : "score", delay: 0, intensity: 0.45 + step * 0.12 }];
}

/** The reveal moment of each tier. Delays are seconds from the burst (the hush comes before it). */
export function revealCues(tier: DrawTier, duplicate: boolean): DrawCue[] {
  const cues: DrawCue[] = [];
  switch (tier) {
    case "common":
      cues.push({ sfx: "score", delay: 0, intensity: 0.55 });
      break;
    case "rare":
      cues.push({ sfx: "fxSparkle", delay: 0, intensity: 0.7 }, { sfx: "combo", delay: 0.05, intensity: 0.8 });
      break;
    case "epic":
      cues.push({ sfx: "fxWhoosh", delay: 0, intensity: 0.8 }, { sfx: "combo", delay: 0.12 }, { sfx: "fxSparkle", delay: 0.32, intensity: 0.8 });
      break;
    case "legendary":
      cues.push({ sfx: "fxWhoosh", delay: 0 }, { sfx: "grand", delay: 0.1 }, { sfx: "fxBell", delay: 0.45 }, { sfx: "fxSparkle", delay: 0.7 });
      break;
    case "mythic":
      cues.push({ sfx: "yachtHit", delay: 0 }, { sfx: "fxFanfare", delay: 0.35 }, { sfx: "fxBell", delay: 0.9 }, { sfx: "fxSparkle", delay: 1.1 });
      break;
  }
  if (duplicate) cues.push({ sfx: "fxCoin", delay: tier === "common" ? 0.3 : 0.6, intensity: 0.6 });
  return cues;
}

/** Heartbeat during the 신화 hush (seconds from the hush start): two low thumps, twice. */
export const HUSH_CUES: DrawCue[] = [
  { sfx: "impact", delay: 0, intensity: 0.75 },
  { sfx: "impact", delay: 0.16, intensity: 0.5 },
];

/** Rattle in the cup while the request is in flight (one cue per tick). */
export const RATTLE_MS = 130;
export const rattleCue = (tick: number): DrawCue => ({ sfx: "clack", delay: 0, intensity: 0.22 + ((tick * 37) % 5) * 0.05 });

/** Deterministic particle layout for a burst (no Math.random: stable screenshots and tests). */
export type Particle = { angle: number; distance: number; size: number; delay: number; spin: number; fall: number };
export function burstParticles(count: number, seed: number): Particle[] {
  let s = (seed >>> 0) || 1;
  const r = () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0;
    return s / 4294967296;
  };
  return Array.from({ length: count }, (_, i) => ({
    angle: (360 * i) / count + (r() - 0.5) * (300 / count),
    distance: 0.55 + r() * 0.45,
    size: 0.6 + r() * 0.8,
    delay: Math.round(r() * 160),
    spin: Math.round((r() - 0.5) * 540),
    fall: 0.2 + r() * 0.8,
  }));
}

/** Total length of the show after the dice settled (hush + reveal); used for the skip and tests. */
export const revealLength = (tier: DrawTier) => SHOWS[tier].hush + SHOWS[tier].reveal;

/** Skipping the throw keeps a short tier stamp (no hush, few particles) so the tier moment is not lost (GACHA-FUN-1). */
export const SKIP_STAMP_MS = 320;
export const skipShow = (show: TierShow): TierShow => ({ ...show, hush: 0, reveal: SKIP_STAMP_MS, particles: Math.min(show.particles, 10), push: 1, shake: 0 });

/** Vibration (ms pattern) for the reveal; none for common. Only used when motion is on and the device supports it. */
export function hapticPattern(tier: DrawTier): number[] {
  switch (tier) {
    case "common": return [];
    case "rare": return [20];
    case "epic": return [30, 40, 30];
    case "legendary": return [60, 40, 80];
    case "mythic": return [100, 50, 150, 50, 250];
  }
}

/** 10-draw: how long each card stays before the next one flips (a rarer card lingers). */
const FLIP_DELAY: Record<DrawTier, number> = { common: 150, rare: 280, epic: 480, legendary: 760, mythic: 1200 };
export const flipDelay = (tier: DrawTier) => FLIP_DELAY[tier];
/** Compact cues for one card flip: a common card gets only the first (quick) sound, a duplicate adds the coin. */
export const flipCues = (tier: DrawTier, duplicate: boolean): DrawCue[] => (tier === "common" ? revealCues(tier, duplicate).slice(0, 1) : revealCues(tier, duplicate));

export type BatchSummary = { byTier: number[]; fresh: number; duplicates: number; refund: number; bestIndex: number; bestRank: number };
/** Counts of a 10-draw. The best card is the highest tier; of equal tiers the first one drawn. */
export function batchSummary(receipts: readonly { hand: DrawHand; duplicateCoins: number }[]): BatchSummary {
  const byTier = DRAW_TIERS.map(() => 0);
  let fresh = 0, refund = 0, bestIndex = 0, bestRank = -1;
  receipts.forEach((receipt, i) => {
    const rank = tierRank(handTier(receipt.hand));
    byTier[rank]++;
    if (receipt.duplicateCoins > 0) refund += receipt.duplicateCoins; else fresh++;
    if (rank > bestRank) { bestRank = rank; bestIndex = i; }
  });
  return { byTier, fresh, duplicates: receipts.length - fresh, refund, bestIndex, bestRank: Math.max(0, bestRank) };
}
