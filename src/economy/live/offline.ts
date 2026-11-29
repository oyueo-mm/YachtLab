/**
 * OFFLINE-I (NEXT-1 owner item 5, 2026-11-29): verified offline play rewards — research recommendation
 * O2 (docs/economy/OFFLINE-PLAY-REWARDS.md). Default OFF (Worker var `OFFLINE_REWARDS`), pending the
 * owner decision on the issuance structure.
 *
 * A match counts only when the server issued its ticket (dice seed) and replayed the submitted action
 * list to a finished game. Rewards go to the same wallet as online play (member account or guest
 * wallet), with their own daily cap, so online rewards and online daily counters never change.
 * Offline matches advance only play-count quests / play-day counters and the "matches played"
 * achievements: the seed is known before play, so score-, dice- or win-based progress is not trusted.
 */
export type OfflineMode = "ai" | "solo" | "local";
export const OFFLINE = {
  version: "OFF-O2@1",
  match: {
    ai: { complete: 4, win: 1 },
    solo: { complete: 3, win: 0 },
    local: { complete: 3, win: 0 },
  } satisfies Record<OfflineMode, { complete: number; win: number }>,
  /** Rewarded offline matches per economy day (KST), separate from the online order. */
  dailyCap: 10,
  /** Unused tickets a wallet may hold; tickets expire after `ticketTtlDays`. */
  maxOutstanding: 10,
  ticketsPerDay: 20,
  ticketTtlDays: 7,
  /** Replay guard: a 12-round game of up to 6 seats needs far fewer actions. */
  maxActions: 600,
  maxPlayers: 6,
} as const;
