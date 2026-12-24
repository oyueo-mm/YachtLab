import { expect, test, type Page } from "@playwright/test";
import { withMotion } from "./helpers";

/** COSMETIC-COLLECTION-4 (rev 10): 황금·네온 — one shared tray canvas, synergy on, cleanup after leaving. */
async function ownLook(page: Page, look: Record<string, unknown>) {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript((l) => {
    const u = "u_" + "a".repeat(22);
    localStorage.setItem("yachtlab.session.v1", "s1." + u + "." + "b".repeat(43));
    localStorage.setItem("yachtlab.own-look.v1", JSON.stringify({ account: u, look: { emotes: [], chats: [], ...l } }));
    localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true }));
  }, look);
}
const probe = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __yachtlabBoardFx?: { layers: number; canvases: number }; __yachtlabFxClock?: { subs: number } };
    return { layers: w.__yachtlabBoardFx?.layers ?? 0, canvases: w.__yachtlabBoardFx?.canvases ?? 0, subs: w.__yachtlabFxClock?.subs ?? 0 };
  });

for (const [name, dice, board, kind] of [
  ["황금(신규 짝)", "dice.gold_ruby", "board.gold_vault", "gold"],
  ["황금(기존 주사위+신규 보드판)", "dice.gold", "board.gold_vault", "gold"],
  ["실버", "dice.silver", "board.silver_plate", "silver"],
  ["브론즈", "dice.bronze", "board.bronze_plate", "bronze"],
  ["네온(신규 짝)", "dice.neon_cyan", "board.neon_grid", "neon"],
  ["네온(기존 주사위+신규 보드판)", "dice.neon_pink", "board.neon_grid", "neon"],
] as const) {
  test(`${name}: 짝 장착은 시너지가 켜지고 캔버스 하나를 나눠 쓰며, 나가면 모두 정리된다`, async ({ page }) => {
    await withMotion(page, "3d");
    await ownLook(page, { dice, diceLv: 1, board, boardLv: 3 });
    await page.goto("");
    await page.getByRole("navigation", { name: "게임 모드" }).getByRole("button", { name: /1인 플레이/ }).click();
    await expect(page.locator(".game-board")).toHaveAttribute("data-synergy", kind);
    await expect(page.locator(".board-fx-canvas")).toHaveCount(1);
    await expect.poll(() => probe(page).then((p) => p.layers)).toBe(2); // board scene + synergy painter
    await page.locator(".roll-button").click();
    await expect(page.locator(".roll-button")).toBeEnabled({ timeout: 15000 });
    expect((await probe(page)).canvases).toBe(1);
    await page.goBack();
    await page.getByRole("button", { name: "나가기" }).click();
    await expect(page.locator(".home-screen")).toBeVisible();
    await expect(page.locator(".game-board")).toHaveCount(0);
    await expect.poll(() => probe(page), { timeout: 5000 }).toMatchObject({ layers: 0, canvases: 0, subs: 0 });
  });
}
