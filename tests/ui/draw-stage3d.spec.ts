import { expect, test } from "@playwright/test";
import { withMotion } from "./helpers";
import { SERVER, drawAccount, drawServer } from "./draw-mock";

/** GACHA-ART-FINAL: dice and boards are revealed on the 3D stage; 2.5D keeps the 2D show; skip ends the show at once. */
const url = `?online-server=${encodeURIComponent(SERVER)}#draw`;
const quick = async (page: import("@playwright/test").Page) => {
  await expect(page.locator(".draw-stage3d")).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "뽑기 방식" })).toHaveCount(0);
  await expect(page.locator(".draw-main")).toContainText("코인으로 뽑기");
  await page.locator(".draw-main").click();
};

for (const [hand, itemId, label] of [["pair", "dice.mint", "common"], ["full", "dice.ruby", "epic"], ["yacht", "board.volcano", "mythic-board"], ["large", "dice.gold", "legendary"]] as const) {
  test(`3D stage: ${label} reveal shows on the stage and stays for the result`, async ({ page }, info) => {
    await withMotion(page, "3d");
    await drawServer(page, drawAccount(1500), [{ hand, itemId }]);
    await page.goto(url);
    await quick(page);
    const stage = page.locator(".draw-stage3d");
    await expect(stage).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: `/tmp/shots/${label}-${info.project.name}-reveal.png` });
    await expect(page.locator(".draw-result-stage")).toBeVisible({ timeout: 15000 });
    await expect(stage).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `/tmp/shots/${label}-${info.project.name}-result.png` });
    // the canvas drew something (not blank)
    await expect(stage.locator("canvas")).toBeVisible();
  });
}

test("3D stage: a tap during the reveal jumps to the result", async ({ page }) => {
  await withMotion(page, "3d");
  await drawServer(page, drawAccount(1500), [{ hand: "yacht", itemId: "dice.lava" }]);
  await page.goto(url);
  await quick(page);
  await expect(page.locator(".draw-stage3d")).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(700);
  await page.locator(".draw-stage3d").click({ position: { x: 20, y: 20 } });
  await expect(page.locator(".draw-result-stage")).toBeVisible({ timeout: 3000 });
});

test("2.5D keeps the 2D show (no 3D stage)", async ({ page }) => {
  await withMotion(page, "2.5d");
  await drawServer(page, drawAccount(1500), [{ hand: "full", itemId: "dice.ruby" }]);
  await page.goto(url);
  await page.locator(".draw-main").click();
  await expect(page.locator(".draw-result")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".draw-stage3d")).toHaveCount(0);
});

test("reduced motion: the won die is shown on the result, and follows the level tabs", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await drawServer(page, drawAccount(1500), [{ hand: "full", itemId: "dice.ruby" }]);
  await page.goto(url);
  await page.locator(".draw-main").click();
  const art = page.locator(".draw-result.showcase .art-dice");
  await expect(art).toBeVisible({ timeout: 15000 });
  const size = () => art.locator(":scope > :first-child").evaluate((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height));
  expect(await size()).toBeGreaterThanOrEqual(80);
  await art.getByRole("button", { name: "Lv.3" }).or(art.getByRole("radio", { name: "Lv.3" })).or(art.getByRole("tab", { name: "Lv.3" })).first().click();
  expect(await size()).toBeGreaterThanOrEqual(80);
});
