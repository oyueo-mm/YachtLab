import type { MatchRecord } from "./records";

/**
 * BUG-OFFLINE-PROGRESS (D-600): the personal match records a screen shows.
 *
 * Signed in, the account's server list used to replace this device's list outright. A game that ended a moment
 * ago — or one that could not be sent yet (offline, sync back-off, a refused batch) — was then missing from the
 * win/loss figures until the record sync acknowledged it. Now the two lists are joined by record id:
 *  - every record of the server list (its copy wins: it carries the trust level the server stored);
 *  - plus this device's games played while signed in to THIS account (`owner === account`) that the server
 *    list does not have yet.
 * Another account's games on a shared device, and untagged or guest games (they reach the account through the
 * record sync's guest-link rule, or not at all), are never added. Signed out, the device list is used as before.
 * Personal records only: nothing here feeds coins, quests, ratings or server achievements.
 */
export function mergeAccountRecords(remote: readonly MatchRecord[] | null, local: readonly MatchRecord[], account: string | null): MatchRecord[] {
  if (!account || !remote) return [...local];
  const seen = new Set(remote.map((r) => r.recordId));
  const pending = local.filter((r) => r.owner === account && !seen.has(r.recordId));
  return [...remote, ...pending].sort((a, b) => b.endedAt - a.endedAt);
}

/** How many of `merged` are this device's games the server does not list yet (shown as "동기화 대기"). */
export function pendingCount(remote: readonly MatchRecord[] | null, merged: readonly MatchRecord[]): number {
  if (!remote) return 0;
  const seen = new Set(remote.map((r) => r.recordId));
  return merged.filter((r) => !seen.has(r.recordId)).length;
}
