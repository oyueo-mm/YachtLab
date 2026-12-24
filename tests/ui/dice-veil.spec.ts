import { expect, test, type Page } from "@playwright/test";

test.use({ contextOptions: { reducedMotion: "no-preference" } });

/** GRAPHICS-METHOD-1: a player never sees the older painted dice first and the baked ones a moment later (the pictures of a look can arrive late). */
async function solo(page: Page, delay: number) {
  await page.addInitScript(() => localStorage.setItem("yachtlab.nextdice", "all")); // CI has no GPU: ask for the baked dice all the same
  await page.route(/sheets\/.*\.webp|classic\.[cs]-.*\.webp/, async (route) => {
    if (route.request().resourceType() !== "script") await new Promise((done) => setTimeout(done, delay));
    await route.continue().catch(() => undefined);
  });
  await page.goto("/YachtLab/#solo");
}
const table = (page: Page) => page.locator("canvas.dice-table-canvas");

test("새 주사위 그림이 늦게 와도 예전 그림이 먼저 보이지 않고, 준비되면 굴릴 수 있다", async ({ page }) => {
  await solo(page, 900);
  await expect(table(page)).toHaveAttribute("data-veil", "1", { timeout: 20_000 });
  await expect(table(page)).toHaveCSS("visibility", "hidden");
  const roll = page.locator(".roll-button:enabled").first();
  await expect(roll).toBeVisible({ timeout: 20_000 });
  await roll.click();
  await expect(table(page)).toHaveAttribute("data-next-die", "classic-1");
  await expect(table(page)).toHaveCSS("visibility", "visible");
});

test("그림이 오지 않으면 기다림을 끝내고 그려 둔 주사위로 굴린다", async ({ page }) => {
  await solo(page, 60_000);
  const roll = page.locator(".roll-button:enabled").first();
  await expect(roll).toBeVisible({ timeout: 20_000 });
  await roll.click();
  await expect(table(page)).toHaveCSS("visibility", "visible");
  await expect(table(page)).toHaveAttribute("data-next-die", "");
});
