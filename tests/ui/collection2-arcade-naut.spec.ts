import { expect, test, type Page } from "@playwright/test";
import { withMotion } from "./helpers";

/** COSMETIC-COLLECTION-2 (rev 7): 레트로 아케이드 · 항해 지도 — one shared tray canvas, synergy on, cleanup after leaving. */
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
  ["레트로 아케이드", "dice.pixel_cube", "board.arcade_screen", "arcade"],
  ["항해 지도", "dice.brass_parchment", "board.sea_chart", "nautical"],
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
