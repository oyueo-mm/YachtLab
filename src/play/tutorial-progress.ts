const VISIT = "yachtlab.visited.v1";
const AUTO = "yachtlab.tutorial-auto.v1";
const OUTCOME = "yachtlab.tutorial-outcome.v1";
/** ONBOARDING-2: the lesson page the welcome was on (this tab only), so a reload resumes there. */
const STEP = "yachtlab.onboarding-step.v1";

export type TutorialOutcome = "completed" | "skipped" | "experienced";

export function registerVisit() {
  try {
    if (localStorage.getItem(VISIT)) return;
    // Installations from before the visit marker already have saved settings, profile or game data.
    const returning = Object.keys(localStorage).some((key) => key.startsWith("yachtlab."));
    localStorage.setItem(VISIT, returning ? "1" : "new");
  } catch {}
}

/**
 * ONBOARDING-2 (D-470): a brand-new browser is asked once whether it knows Yacht Dice, on whatever screen it
 * opens first (home, a game, an invite link…). Returning visitors and anyone who already answered, skipped or
 * started the first-game tutorial are never asked. Without storage nothing is shown (no repeat on every load).
 */
export function needsWelcome() {
  try {
    return localStorage.getItem(VISIT) === "new" && !localStorage.getItem(AUTO) && !localStorage.getItem(OUTCOME);
  } catch {
    return false;
  }
}

export function beginFirstGameTutorial() {
  try {
    if (localStorage.getItem(VISIT) !== "new" || localStorage.getItem(AUTO) || localStorage.getItem(OUTCOME)) return false;
    localStorage.setItem(AUTO, "started");
    return true;
  } catch {
    return false;
  }
}

export function finishTutorial(outcome: TutorialOutcome) {
  try {
    if (localStorage.getItem(OUTCOME) !== "completed") localStorage.setItem(OUTCOME, outcome);
  } catch {}
  clearLessonStep();
}

export function savedLessonStep(): number {
  try {
    const n = Number(sessionStorage.getItem(STEP));
    return Number.isInteger(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveLessonStep(step: number) {
  try {
    sessionStorage.setItem(STEP, String(step));
  } catch {}
}

export function clearLessonStep() {
  try {
    sessionStorage.removeItem(STEP);
  } catch {}
}
