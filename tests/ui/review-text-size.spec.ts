import { expect } from "@playwright/test";
import { test } from "./warm-profile";
import { seedReplays, soloReplay } from "./review-fixtures";

/**
 * UX-AUDIT-1 (F-04): reading text in the game review is never below the design system's smallest step (11 px, --t-micro),
 * and nothing in the review scrolls sideways. SVG chart ticks are drawn in a scaled viewBox and are not counted.
 * Emulation only.
 */
test.use({ serviceWorkers: "block" });

const smallText = (page: import("@playwright/test").Page, rootSelector: string) => page.evaluate((rootSelector) => {
  const root = document.querySelector(rootSelector) ?? document.body;
  const out: [string, number][] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? "").trim(); const el = n.parentElement;
    if (!text || !el || el.closest("svg")) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 10.99) out.push([text.slice(0, 16), size]);
  }
  return out;
}, rootSelector);

for (const [w, h] of [[390, 844], [320, 568]]) {
  test(`게임 리뷰의 글자는 11px 아래로 내려가지 않는다 (${w}px)`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await seedReplays(page, { multi: [soloReplay()] });
    // the records list the review opens from
    await expect(page.getByRole("button", { name: "게임 리뷰" }).first()).toBeVisible();
    expect(await smallText(page, "main")).toEqual([]);
    await page.getByRole("button", { name: "게임 리뷰" }).first().click();
    const review = page.getByRole("dialog", { name: "게임 리뷰", exact: true });
    await expect(review.getByText(/분석 완료|저장된 분석/)).toBeVisible({ timeout: 60_000 });
    const small = await page.evaluate(() => {
      const root = document.querySelector('[role="dialog"][aria-label="게임 리뷰"]') ?? document.querySelector('[role="dialog"]') ?? document.body;
      const out: [string, number][] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = (n.textContent ?? "").trim(); const el = n.parentElement;
        if (!text || !el || el.closest("svg")) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (size < 10.99) out.push([text.slice(0, 16), size]);
      }
      return out;
    });
    expect(small).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
