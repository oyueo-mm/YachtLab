import { expect, test, type Locator } from "@playwright/test";

/** Press through the DOM: another lab panel can sit over a control on a phone and block a real pointer click. */
const tap = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

/**
 * SPACE-3D-1 (admin lab): technical checks only. The real-time spaces draw with the real dice table over it, survive every level and a real throw
 * without a shader or script error, and the page reports a frame time. How it looks is the OWNER's call.
 */
/** One test per theme and layout, so each stays well inside the time limit on a slow runner and a failure names the combination. */
for (const [theme, label, side] of [["hell", "지옥", "candidate"], ["heaven", "천국", "candidate"], ["heaven", "천국 누운 문", "second"]] as const) {
  for (const [preset, name] of [["PC 가로", "PC"], ["폰 세로", "폰"]] as const) {
    test(`실시간 3D 공간(${label}, ${name})은 Lv.1~3과 실제 굴림에서 오류 없이 그려지고 화면에 그림이 있다`, async ({ page }) => {
      test.setTimeout(240000);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (c) => { if (c.type() === "error" && /shader|webgl|glsl/i.test(c.text())) errors.push(c.text()); });
      await page.route(/workers\.dev|\/api\//, (route) => route.abort());
      await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
      await page.goto("?lab=1&labitem=hell-space#cosmetics-lab");
      await tap(page.getByTestId("s3d-toggle"));
      const host = page.getByTestId("s3d-host");
      await expect(host.locator("canvas").first()).toBeVisible({ timeout: 60000 });
      await tap(page.getByTestId(`s3d-theme-${theme}`));
      await tap(page.getByTestId(`s3d-side-${side}`));
      await tap(page.getByTestId("space3d-lab").getByRole("button", { name: preset }));
      await expect(host.locator("canvas").first()).toBeVisible({ timeout: 60000 });
      for (const lv of [1, 2, 3]) { await tap(page.getByTestId(`s3d-lv-${lv}`)); await page.waitForTimeout(600); }
      await tap(page.getByTestId("s3d-roll"));
      await page.waitForTimeout(2500);
      const shot = await host.screenshot();
      expect(shot.length).toBeGreaterThan(4000); // a blank canvas compresses to almost nothing
      await expect(page.getByTestId("space3d-lab")).toContainText("ms", { timeout: 30000 });
      await expect(page.getByTestId("s3d-note")).toContainText("독립 평가");
      if (name === "폰") { await tap(page.getByTestId("s3d-pair")); await expect(page.getByTestId("s3d-host-live").locator("canvas").first()).toBeVisible({ timeout: 60000 }); await expect(host.locator("canvas").first()).toBeVisible(); }
      expect(errors).toEqual([]);
    });
  }
}
