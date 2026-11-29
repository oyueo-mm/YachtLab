import { useEffect } from "react";
import { playSfx } from "../sound";
import { achievementIcon } from "./achievement-icons";
import { achievementIdFromGrantLabel } from "./achievements-model";
import "./achievement-unlock.css";

/**
 * ACHIEVE (D-279): the unlock notice. No pop-up: the achievement appears in the reward list that is already on
 * screen after a match (result panel, home reward toast) with its own icon, and one short chime plays once.
 * Nothing here grants anything; the list is built from the server receipt as before.
 */
export function AchievementGrantIcon({ label }: { label: string }) {
  const id = achievementIdFromGrantLabel(label);
  const Icon = achievementIcon(id ?? "");
  return <span className="ach-unlock-icon" aria-hidden="true"><Icon size={13} strokeWidth={2.4} /></span>;
}

/** Achievements already announced in this tab: an achievement is earned once, so its label is the key. */
const chimed = new Set<string>();
export const resetAchievementChimes = () => chimed.clear();

/**
 * Plays the achievement chime once for achievements not announced yet in this tab, so the result panel and the
 * home reward notice never both chime for the same unlock. `labels` are the receipt grant labels.
 */
export function useAchievementChime(labels: readonly string[], delay = 0.9) {
  const key = labels.join("\n");
  useEffect(() => {
    const fresh = labels.filter((l) => !chimed.has(l));
    if (!fresh.length) return;
    fresh.forEach((l) => chimed.add(l));
    playSfx("achievement", { delay });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, delay]);
}
