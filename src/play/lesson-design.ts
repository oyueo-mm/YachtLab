/**
 * Lab comparison: "a" (production, default) · "b" improved · "c" bold redesign.
 * Chosen by the lab compare page through `<html data-design="tutorial | c-tutorial">` (PR 824), or by the
 * admin lab's tutorial test list through localStorage (this browser only).
 */
export const LESSON_DESIGN_KEY = "yachtlab.lesson-design.v1";
export type LessonDesign = "a" | "b" | "c";
export function lessonDesign(): LessonDesign {
  try {
    const words = (document.documentElement.getAttribute("data-design") ?? "").split(/\s+/);
    if (words.includes("c-tutorial")) return "c";
    if (words.includes("tutorial")) return "b";
    const v = localStorage.getItem(LESSON_DESIGN_KEY);
    return v === "b" || v === "c" ? v : "a";
  } catch { return "a"; }
}
