import { expect, test } from "@playwright/test";
import { openScenario, VIEWPORTS } from "./layout/scenarios";

/** CATEGORY-HELP-2: the 족보 guide is reachable in every sheet size, lists all 13 topics, stays on screen, and never scores. */
const sizes = VIEWPORTS.filter((v) => v.tier === "core");
for (const vp of sizes)
  test(`족보 도움말 목록 ${vp.name}`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "뷰포트별 브라우저 컨텍스트를 직접 만든다");
    test.setTimeout(60_000);
    const sc = await openScenario(browser, "solo-ai", vp);
    try {
      const page = sc.page;
      await sc.myIdle();
      const filled = () => page.locator(".scoreboard td.filled, .scoreboard td.locked").count();
      const before = await filled();
      const btn = page.locator(".category-guide-btn").first();
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
      const panel = page.locator(".category-guide");
      await expect(panel).toBeVisible();
      await expect(panel.locator("li")).toHaveCount(13);
      const box = (await panel.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(vp.w + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(vp.h + 1);
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
      expect(await filled()).toBe(before);
    } finally {
      await sc.close();
    }
  });
