/**
 * REFERRAL-1 friend referral reward (policy REF-1@1, docs/economy/ECON-REVIEW-1.md §7; OWNER 12-21: 500 coins to the
 * inviter and 500 to the invitee). Pure rules, no I/O. Every number is a knob of this versioned config: a change takes
 * effect for NEW qualifying matches only (the inviter amount is decided once and stored per invitee).
 * The Worker pays only with `REFERRAL=on`, which needs the policy approval record (default off).
 */
import { tr } from "../../i18n/tm";

export const REFERRAL_VERSION = "REF-1@1";

export const REFERRAL = {
  version: REFERRAL_VERSION,
  /** Coins the invited member gets at their first normal completed match. */
  inviteeCoins: 500,
  /** Inviter payout by how many paying referrals they already have: first `fullCount` pay `fullCoins`, the next `tailCount` pay `tailCoins`, then 0. */
  inviter: { fullCount: 10, fullCoins: 500, tailCount: 20, tailCoins: 100, perDay: 3 },
  /** The invitee must link the code within this long after creating the account, with no completed match yet. */
  linkWindowMs: 14 * 86_400_000,
  /** The qualifying match must have been played for at least this long and scored at least this much (the invitee's own score). */
  minDurationMs: 180_000,
  minScore: 60,
  /** The inviter needs this many rewarded matches and an account at least this old. */
  inviterMinMatches: 3,
  inviterMinAgeMs: 3 * 86_400_000,
  /** A pending inviter payout is retried until this long after qualification, then closed (the invitee keeps theirs). */
  retryWindowMs: 14 * 86_400_000,
} as const;

/** What the inviter gets for the next paying referral (decided once per invitee). `count` = paying referrals so far, `today` = paid in the last 24 h. */
export function inviterAmount(count: number, today: number, cfg = REFERRAL.inviter): number {
  if (today >= cfg.perDay) return 0;
  if (count < cfg.fullCount) return cfg.fullCoins;
  if (count < cfg.fullCount + cfg.tailCount) return cfg.tailCoins;
  return 0;
}

/** A finished match that qualifies the invitee: server-verified, rewarded (reason "ok"), completed by me, long and good enough. */
export function qualifyingMatch(m: { source: string; verification: string; kind?: string; endReason: string; startedAt: number; endedAt: number; score: number }, reason: string, cfg = REFERRAL): boolean {
  return m.source === "server" && m.verification === "server-verified" && (m.kind === "random" || m.kind === "friend") && reason === "ok"
    && m.endReason === "completed" && m.endedAt - m.startedAt >= cfg.minDurationMs && m.score >= cfg.minScore;
}

/** Ledger label (display text goes through tr(); the Worker runs in Korean). */
export const referralLabel = (): string => tr("친구 추천 보상");

/** What an inviter still needs before their invites can pay (age and rewarded matches). One rule for the payout and for the screen. */
export function inviterProgress(createdAt: number, completedMatches: number, now: number, cfg = REFERRAL): { eligible: boolean; daysLeft: number; matchesLeft: number } {
  const daysLeft = Math.max(0, Math.ceil((cfg.inviterMinAgeMs - (now - createdAt)) / 86_400_000));
  const matchesLeft = Math.max(0, cfg.inviterMinMatches - completedMatches);
  return { eligible: daysLeft === 0 && matchesLeft === 0, daysLeft, matchesLeft };
}
