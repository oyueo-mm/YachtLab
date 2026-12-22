/** Lab comparison: "a" (default, production) · "b" improved · "c" bold redesign. Chosen only in the admin lab, per browser. */
export const LESSON_DESIGN_KEY = "yachtlab.lesson-design.v1";
export type LessonDesign = "a" | "b" | "c";
export function lessonDesign(): LessonDesign {
  try { const v = localStorage.getItem(LESSON_DESIGN_KEY); return v === "b" || v === "c" ? v : "a"; } catch { return "a"; }
}
