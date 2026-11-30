import { useEffect, useState } from "react";
import { economy, signedIn } from "../identity/economy-client";
import type { GoalProfile } from "./match-goals";

/**
 * MULTI-ENGAGEMENT: the signed-in player's own economy snapshot, read once when a match screen opens, for the
 * personal-goal chip and the resign summary. Signed out, a read error or an unknown server → null, and the screen
 * simply shows no reward lines (never a guess). One read per match screen; no polling.
 */
export function useGoalProfile(server: string, enabled: boolean): GoalProfile | null {
  const [profile, setProfile] = useState<GoalProfile | null>(null);
  useEffect(() => {
    if (!enabled || !signedIn()) return;
    let live = true;
    economy(server)
      .then((s) => {
        if (!live || !s?.state) return;
        setProfile({ best: s.state.counters?.best ?? 0, rewardedToday: s.state.rewarded ?? 0, daily: s.state.daily ?? [], weekly: s.state.weekly ?? [], counters: s.state.counters ?? {}, achievements: s.state.achievements ?? [] });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [server, enabled]);
  return profile;
}
