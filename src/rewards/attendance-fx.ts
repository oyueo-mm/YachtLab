import type { RewardGrantView, RewardsStatus } from "../identity/economy-client";

/** What a confirmed attendance claim looked like, for the stamp and the reward reveal. */
export type Stamp = { key: number; index: number; coins: number; gems: number; special: boolean };

type Attendance = RewardsStatus["attendance"];
let counter = 0;

/**
 * FX for a claim, derived ONLY from the server's before/after attendance state and the granted rows it
 * returned. Returns null when nothing was confirmed (no new claim or nothing granted), so a failed or
 * duplicate request never shows a stamp. "Special" = the last day of the cycle or any gem reward.
 * Pure: the reward amounts are the server's, the policy is not read or changed here.
 */
export function stampFor(before: Attendance, after: Attendance, granted: readonly Pick<RewardGrantView, "coins" | "gems" | "source">[]): Stamp | null {
  if (before.claimedToday || !after.claimedToday) return null;
  const rows = granted.filter((g) => g.source === "attendance");
  if (rows.length === 0) return null;
  const coins = rows.reduce((a, g) => a + g.coins, 0);
  const gems = rows.reduce((a, g) => a + g.gems, 0);
  const index = before.claimed;
  const special = gems > 0 || index === before.rewards.length - 1;
  return { key: ++counter, index, coins, gems, special };
}
