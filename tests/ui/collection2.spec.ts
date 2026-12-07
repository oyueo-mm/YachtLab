import { expect, test, type Page } from "@playwright/test";
import { withMotion } from "./helpers";

/** COSMETIC-COLLECTION-2 (2026-12-03): 고요한 정원 · 디저트 카페 pairs light their synergy in a game; mixed pairs do not. */
async function ownLook(page: Page, look: Record<string, unknown>) {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript((l) => {
    const u = "u_" + "a".repeat(22);
    localStorage.setItem("yachtlab.session.v1", "s1." + u + "." + "b".repeat(43));
    localStorage.setItem("yachtlab.own-look.v1", JSON.stringify({ account: u, look: { emotes: [], chats: [], ...l } }));
    localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true }));
  }, look);
}

for (const [dice, board, kind] of [["dice.pebble", "board.zen_garden", "zen"], ["dice.cookie", "board.cafe", "cafe"]] as const) {
  test(`${kind}: 짝을 장착하면 보드판 클래스와 시너지가 켜진다`, async ({ page }) => {
    await withMotion(page);
    await ownLook(page, { dice, diceLv: 3, board, boardLv: 3 });
    await page.goto("#solo");
    await expect(page.locator(`.game-board.${board === "board.cafe" ? "bd-cafe" : "bd-zen"}`)).toBeVisible();
    await expect(page.locator(".game-board")).toHaveAttribute("data-synergy", kind);
    await page.locator(".roll-button").click();
    await expect(page.locator(".board-synergy-canvas")).toHaveCount(1);
  });
}

test("섞은 조합(쿠키 + 가산수 정원)은 시너지가 꺼진다", async ({ page }) => {
  await withMotion(page);
  await ownLook(page, { dice: "dice.cookie", diceLv: 3, board: "board.zen_garden", boardLv: 3 });
  await page.goto("#solo");
  await expect(page.locator(".game-board.bd-zen")).toBeVisible();
  await expect(page.locator(".game-board")).not.toHaveAttribute("data-synergy", /.+/);
});
