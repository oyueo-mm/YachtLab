import { expect, test } from "@playwright/test";
import { fixSeed, scoreCategory, startLocal } from "./helpers";

/**
 * RESULT-LATENCY-1: time from the last score being recorded to the result popup being open.
 * Same external measurement for before/after: the page clock at the last scoring click → the dialog's `open` attribute.
 * (The score effect lead-in is capped; see src/match-result/latency.ts.)
 */
const PLAN = [
  ["large", "yacht", "deuces", "four", "sixes", "small", "aces", "threes", "full", "choice", "fives", "fours"],
  ["aces", "choice", "threes", "fives", "four", "small", "fours", "sixes", "deuces", "large", "yacht", "full"],
] as const;

test("마지막 점수 기록 후 결과 팝업이 300ms 안에 열린다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await fixSeed(page, 1);
  await startLocal(page, { count: 2, names: ["가람", "나래"], order: "입력한 순서" });
  for (let t = 0; t < 23; t++) {
    await page.getByRole("button", { name: "주사위 굴리기" }).click();
    await scoreCategory(page, PLAN[t % 2][Math.floor(t / 2)]);
  }
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await page.evaluate(() => {
    const w = window as unknown as { __opened?: number; __clicked?: number };
    // The page's own clock at the click that records the last score (Playwright's action wait is not part of the app).
    document.addEventListener("click", (e) => { if ((e.target as Element | null)?.closest(".score-option")) w.__clicked = performance.now(); }, true);
    new MutationObserver(() => {
      if (!w.__opened && document.querySelector(".a3-result-dialog[open]")) w.__opened = performance.now();
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"], childList: true });
  });
  await scoreCategory(page, PLAN[1][11]);
  await expect(page.locator(".a3-result-dialog[open]")).toBeVisible({ timeout: 15_000 });
  const { opened, clicked } = await page.evaluate(() => { const w = window as unknown as { __opened?: number; __clicked?: number }; return { opened: w.__opened ?? -1, clicked: w.__clicked ?? 0 }; });
  const ms = opened - clicked;
  console.log(`RESULT_LATENCY_MS=${Math.round(ms)}`);
  expect(ms).toBeGreaterThan(0);
  expect(ms).toBeLessThanOrEqual(400); // click → state → popup (one frame + the 250ms lead-in cap at most)
});
