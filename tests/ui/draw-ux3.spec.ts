import { expect, test } from "@playwright/test";
import { withMotion } from "./helpers";
import { SERVER, drawAccount, drawServer } from "./draw-mock";

/**
 * GACHA-UX-3 / GACHA-FUN-3: the draw screen's single main button, count and method switches, the hand highlight
 * after the dice stop, the 10-draw confirm and the guards against a double charge. The mock server decides every
 * result before any motion; these tests only check what the screen shows and asks for.
 */
const url = `?online-server=${encodeURIComponent(SERVER)}#draw`;

test.describe("draw screen (GACHA-UX-3)", () => {
  test("quick method: one press draws once, the result matches the receipt and the balance", async ({ page }) => {
    const snap = drawAccount(1500);
    const server = await drawServer(page, snap, [{ hand: "pair", itemId: "dice.mint" }]);
    await page.goto(url);
    const go = page.locator(".draw-main");
    await expect(go).toBeVisible();
    await expect(go).toContainText("250");
    await go.dblclick();
    await expect(page.locator(".draw-result")).toBeVisible({ timeout: 15000 });
    expect(server.submitted).toHaveLength(1);
    expect(snap.wallet.coins).toBe(1250);
  });

  test("insufficient coins: the main button is off and the shortfall is written", async ({ page }) => {
    const snap = drawAccount(100);
    const server = await drawServer(page, snap);
    await page.goto(url);
    await expect(page.locator(".draw-main")).toBeDisabled();
    await expect(page.locator(".draw-reason")).toContainText("150");
    expect(server.submitted).toHaveLength(0);
  });

  test("10 draws ask first; cancelling sends nothing, confirming draws ten once", async ({ page }) => {
    const snap = drawAccount(3000);
    const server = await drawServer(page, snap, [{ hand: "full", itemId: "dice.mint" }, { hand: "pair" }]);
    await page.goto(url);
    await page.getByRole("radio", { name: "10회" }).click();
    await expect(page.locator(".draw-main")).toContainText("2,500");
    await page.locator(".draw-main").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /취소|닫기/ }).click();
    expect(server.submitted).toHaveLength(0);
    await page.locator(".draw-main").click();
    await page.getByRole("dialog").getByRole("button", { name: /코인 사용/ }).click();
    await expect(page.locator(".draw-batch")).toBeVisible({ timeout: 20000 });
    await expect.poll(() => server.submitted.length, { timeout: 20000 }).toBe(10);
    expect(snap.wallet.coins).toBe(500);
  });

  test("2.5D fallback: a draw still completes and shows the hand name", async ({ page }) => {
    await withMotion(page, "2.5d");
    await drawServer(page, drawAccount(), [{ hand: "triple", itemId: "dice.mint" }]);
    await page.goto(url);
    await page.locator(".draw-main").click();
    await expect(page.locator(".draw-result")).toBeVisible({ timeout: 20000 });
    await expect(page.locator(".draw-result")).toContainText("트리플");
  });
});
