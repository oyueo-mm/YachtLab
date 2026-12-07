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
/** The device's AI difficulty of an offline AI game: 0 매우 쉬움 … 4 매우 어려움 (`src/GameDifficulty.tsx`). */
export type OfflineDifficulty = 0 | 1 | 2 | 3 | 4;
export const OFFLINE = {
  /**
   * OFF-O3 (ECONOMY-2 BAL, OWNER adopted 2026-11-29, decision cmsg_012b5mPN1bhJJ1JNbsYDmRxe6vzmsZ7r1ZJBLGdaoW5vNw).
   * The difficulty is the device's claim and cannot be proven (the seed is known before play), so every
   * difficulty amount is priced as if forged (D-331): small win bonuses inside the daily cap, a small first
   * win of the day per difficulty, and one first win ever per difficulty. A submission without a difficulty
   * (older clients) counts as 매우 쉬움.
   */
  version: "OFF-O3@2",
  /**
   * OFFLINE-REWARD-2 REC-B (OWNER adopted 2026-12-03, project message cmsg_012b5mPN1bhJJ1JNbsYDmRxe8SRKrmsd3h1YWJmFi2rKWs,
   * D-1131, docs/economy/OFFLINE-REWARD-2.md): AI complete 8 (was 4), win bonus by difficulty +1/+2/+3/+5/+6 (was
   * +1/+1/+2/+3/+3), solo 6 (was 3), local 8 (was 4). The daily match bonus, first wins and the daily cap are unchanged.
   * The forged-script ceiling (hardest difficulty claimed, 10 wins a day) stays below the online daily maximum (D-331).
   */
  match: {
    ai: { complete: 8, win: 0 },
    solo: { complete: 6, win: 0 },
    local: { complete: 8, win: 0 },
  } satisfies Record<OfflineMode, { complete: number; win: number }>,
  /** Offline AI win bonus by difficulty (replaces `match.ai.win`). */
  aiWin: [1, 2, 3, 5, 6] as const,
  /** First offline AI win of the KST day per difficulty (ledger `ofd:<day>:<difficulty>`), inside the daily cap. */
  firstWinDaily: [0, 0, 4, 8, 12] as const,
  /** First offline AI win ever per difficulty (ledger `ofe:<difficulty>`), inside the daily cap. */
  firstWinEver: [0, 20, 50, 100, 200] as const,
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
