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

/** B candidate (admin lab, ?design=table): the same guide with the lesson's pictures; every size keeps it on screen and the game untouched. */
for (const [name, w, h] of [["phone", 390, 844], ["small phone", 320, 568], ["landscape", 844, 390], ["pc", 1366, 768]] as const)
  test(`족보 도움말 B안 후보 ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("?design=table&online-server=http%3A%2F%2F127.0.0.1%3A9#play");
    await expect(page.locator(".roll-button").first()).toBeVisible();
    const btn = page.locator(".category-guide-btn").first();
    // the visible pill stays small; the touch target (its ::after) reaches 44px
    const target = await btn.evaluate((el) => { const s = getComputedStyle(el, "::after"); return { h: parseFloat(s.height), w: parseFloat(s.width) }; });
    expect(target.h).toBeGreaterThanOrEqual(40);
    const before = await page.locator(".scoreboard td.filled, .scoreboard td.locked").count();
    await btn.click();
    const panel = page.locator(".category-guide[data-b]");
    await expect(panel).toBeVisible();
    // 상단 tab: six numbers + the bonus; 하단 tab: the six combos. Jump chips scroll to a row.
    await expect(panel.locator("li")).toHaveCount(7);
    await expect(panel.locator(".category-guide-calc").first()).toContainText("=");
    await panel.getByRole("tab", { name: "하단" }).click();
    await expect(panel.locator("li")).toHaveCount(6);
    // The jump chips show only when the list is longer than the panel; then a chip brings its row into view.
    const chips = panel.locator(".category-guide-jump");
    const scrolls = await panel.evaluate((e) => e.scrollHeight > e.clientHeight + 1);
    if (scrolls) {
      await expect(chips).toBeVisible();
      await chips.locator("button").last().click();
      await expect(panel.locator("li[data-jump]")).toHaveCount(1);
      const last = (await panel.locator("li[data-jump]").boundingBox())!;
      expect(last.y).toBeGreaterThanOrEqual((await panel.boundingBox())!.y - 1);
    } else await expect(chips).toBeHidden();
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(w + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(h + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    expect(await page.locator(".scoreboard td.filled, .scoreboard td.locked").count()).toBe(before);
  });
