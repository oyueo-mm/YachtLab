import { AUTO_KEY, INVITE_KEY, OUTCOME_KEY, PRIOR_ACTIVITY, STEP_KEY, VISIT_KEY, needsWelcome } from "../play/tutorial-progress";
import { COACH_KEY } from "../ui/Coach";
import { TOUR_KEY } from "../review/edu/review-tour";

/**
 * ADMIN-TEST-CENTER-1 (tutorial tools): reads and resets only THIS browser's tutorial markers. Nothing here talks
 * to a server, so a reset can never touch an account, a ledger or a record on the server. The lab itself opens
 * only from the admin console (src/lab/lab-gate.ts).
 */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
const local = (): Store | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };
const session = (): Store | null => { try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; } };

/** Per-guide markers kept by this browser (guide id → time seen), the lesson outcome and the first-visit flags. */
export type TutorialSnapshot = {
  visit: string | null;
  auto: string | null;
  outcome: string | null;
  lessonStep: string | null;
  coach: Record<string, number>;
  reviewTour: Record<string, string>;
  /** What the welcome dialog would do for a visit to home right now. */
  welcomeWouldShow: boolean;
};
const json = <T,>(raw: string | null | undefined, fallback: T): T => {
  try {
    const v = JSON.parse(raw ?? "null") as T | null;
    return v && typeof v === "object" ? v : fallback;
  } catch {
    return fallback;
  }
};

export function readTutorialState(ls: Store | null = local(), ss: Store | null = session()): TutorialSnapshot {
  return {
    visit: ls?.getItem(VISIT_KEY) ?? null,
    auto: ls?.getItem(AUTO_KEY) ?? null,
    outcome: ls?.getItem(OUTCOME_KEY) ?? null,
    lessonStep: ss?.getItem(STEP_KEY) ?? null,
    coach: json<Record<string, number>>(ls?.getItem(COACH_KEY), {}),
    reviewTour: json<Record<string, string>>(ls?.getItem(TOUR_KEY), {}),
    welcomeWouldShow: needsWelcome(),
  };
}

/** Forget that any tutorial or page guide was completed or skipped. Records, settings and sign-in stay. */
export function resetTutorialMarkers(ls: Store | null = local(), ss: Store | null = session()) {
  for (const k of [AUTO_KEY, OUTCOME_KEY, COACH_KEY, TOUR_KEY, "yachtlab.first-score.v1", "yachtlab.guide-request.v1"]) ls?.removeItem(k);
  for (const k of [STEP_KEY, INVITE_KEY, "yachtlab.guide-request.v1"]) ss?.removeItem(k);
}

/**
 * Make this browser look like a first visit: tutorial markers and every sign of earlier play are removed and the
 * visit is marked "new", so the welcome shows on the next load of the home screen. Signs of earlier play are the
 * keys the welcome itself checks (sign-in session, saved rooms, records); settings are left alone.
 * Returns the keys it removed so the screen can say what changed.
 */
export function reproduceFirstVisit(ls: Store | null = local(), ss: Store | null = session()): string[] {
  const removed: string[] = [];
  const drop = (k: string) => { if (ls?.getItem(k) != null) { ls.removeItem(k); removed.push(k); } };
  resetTutorialMarkers(ls, ss);
  for (const k of PRIOR_ACTIVITY) drop(k);
  ls?.setItem(VISIT_KEY, "new");
  return removed;
}
