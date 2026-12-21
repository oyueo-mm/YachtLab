import { reportMission } from "../economy/onboarding/report";
export const VISIT_KEY = "yachtlab.visited.v1";
export const AUTO_KEY = "yachtlab.tutorial-auto.v1";
export const OUTCOME_KEY = "yachtlab.tutorial-outcome.v1";
/** ONBOARDING-2: the lesson page the welcome was on (this tab only), so a reload resumes there. */
export const STEP_KEY = "yachtlab.onboarding-step.v1";

export type TutorialOutcome = "completed" | "skipped" | "experienced";

export function registerVisit() {
  try {
    if (localStorage.getItem(VISIT_KEY)) return;
    // Installations from before the visit marker already have saved settings, profile or game data.
    const returning = Object.keys(localStorage).some((key) => key.startsWith("yachtlab."));
    localStorage.setItem(VISIT_KEY, returning ? "1" : "new");
  } catch {}
}

/**
 * ONBOARDING-2 (D-470): a brand-new browser is asked once whether it knows Yacht Dice, on whatever screen it
 * opens first (home, a game, an invite link…). Returning visitors and anyone who already answered, skipped or
 * started the first-game tutorial are never asked. Without storage nothing is shown (no repeat on every load).
 */
/**
 * ONBOARDING-2 follow-up (D-475): signs that this browser already played or signed in before the welcome existed
 * (a visitor marked "new" earlier who only ever played online, so no tutorial answer was stored). Only keys written
 * by real activity count: an account session, a room seat, a finished game's records or a first recorded score.
 */
export const PRIOR_ACTIVITY = [
  "yachtlab.session.v1",
  "yachtlab.online.seats",
  "yachtlab.online.rooms",
  "yachtlab.records.v1",
  "yachtlab.local-records.v1",
  "yachtlab.solo-records.v1",
  "yachtlab.first-score.v1",
  "yachtlab.quick-matched.v1",
  "yachtlab.offline.results.v1",
];
const meaningful = (value: string | null) => !!value && !/^\s*(\[\s*\]|\{\s*\}|null|0|)\s*$/.test(value);

/** True for a browser that is not a first-time visitor: it answered the welcome, was seen before the visit marker existed, or holds real play or sign-in data. */
export function hasPlayedBefore() {
  try {
    const visit = localStorage.getItem(VISIT_KEY);
    return (!!visit && visit !== "new") || !!localStorage.getItem(OUTCOME_KEY) || !!localStorage.getItem(AUTO_KEY) || PRIOR_ACTIVITY.some((key) => meaningful(localStorage.getItem(key)));
  } catch {
    return true;
  }
}

export function needsWelcome() {
  try {
    return localStorage.getItem(VISIT_KEY) === "new" && !localStorage.getItem(AUTO_KEY) && !localStorage.getItem(OUTCOME_KEY) &&
      !PRIOR_ACTIVITY.some((key) => meaningful(localStorage.getItem(key)));
  } catch {
    return false;
  }
}

export function beginFirstGameTutorial() {
  try {
    if (localStorage.getItem(VISIT_KEY) !== "new" || localStorage.getItem(AUTO_KEY) || localStorage.getItem(OUTCOME_KEY)) return false;
    localStorage.setItem(AUTO_KEY, "started");
    return true;
  } catch {
    return false;
  }
}

export function finishTutorial(outcome: TutorialOutcome) {
  try {
    if (localStorage.getItem(OUTCOME_KEY) !== "completed") localStorage.setItem(OUTCOME_KEY, outcome);
  } catch {}
  if (outcome === "completed") reportMission("tutorial"); // ONBOARDING-1: counted once per account, only when signed in
  clearLessonStep();
}

export function savedLessonStep(): number {
  try {
    const n = Number(sessionStorage.getItem(STEP_KEY));
    return Number.isInteger(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveLessonStep(step: number) {
  try {
    sessionStorage.setItem(STEP_KEY, String(step));
  } catch {}
}

export function clearLessonStep() {
  try {
    sessionStorage.removeItem(STEP_KEY);
  } catch {}
}

/** D-476: the invite code the welcome opened over (this tab), kept across a reload or a back to home until it closes. */
export const INVITE_KEY = "yachtlab.onboarding-invite.v1";

export function savedWelcomeInvite(): string | null {
  try {
    const code = sessionStorage.getItem(INVITE_KEY);
    return code && /^[A-Z2-9]{6}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

export function saveWelcomeInvite(code: string | null) {
  try {
    if (code) sessionStorage.setItem(INVITE_KEY, code);
    else sessionStorage.removeItem(INVITE_KEY);
  } catch {}
}
