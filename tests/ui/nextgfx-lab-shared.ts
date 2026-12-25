import { expect, test, type Locator, type Page } from "@playwright/test";

/** What the next-generation board lab specs share (nextgfx-lab*.spec.ts, split so no one shard carries all of their software-rendered time). */
/** Press through the DOM: another lab panel's content can sit over a control on a phone and block a real pointer click. */
export const tap = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

/**
 * ENGINE-NEXT-2B (admin lab): technical checks only — the panel starts on request, the WebGL2 canvas sits in the tray of the real dice table, every board
 * draws at every level without a shader or context error, the dice events reach it, a missing WebGL2 falls back to the Canvas2D board, and nothing
 * calls the economy. How it looks and feels is the OWNER's call (VERIFY-SPLIT). CI renders in software, so the frames are few: no frame rate is asserted.
 */
export const BOARDS = ["심해", "가산수 정원", "벚꽃길", "초원", "수묵 산수", "얼음", "사막", "화산", "바다", "숲", "꽃밭", "우주", "네온", "오로라", "폭풍", "황금", "대리석", "디저트 카페 식탁보", "디저트 카페 (1차 시안)", "아케이드", "해도", "황금 보물창고", "네온 시티", "실버 플레이트", "브론즈 플레이트", "초록 펠트", "파랑 펠트", "보라 펠트", "빨강 펠트", "모래 펠트", "네이비 벨벳", "크리스마스", "오크 나무", "월넛 나무", "갈색 가죽", "검정 가죽"];

/** Every test of these specs: a long budget, no server, and a record of the calls made (noEconomyCalls). */
export function labHooks() {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(150000);
    const calls: string[] = [];
    await page.route(/workers\.dev|\/api\//, (route) => { calls.push(route.request().url()); return route.abort(); });
    (page as unknown as { calls: string[] }).calls = calls;
    await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  });
}
export const noEconomyCalls = (page: Page) => expect((page as unknown as { calls: string[] }).calls.filter((u) => /economy|draw|wallet|shop/.test(u))).toEqual([]);
/** Opens the board lab at its cheapest drawing. */
export async function openLab(page: Page) {
  await page.goto("?lab=1#cosmetics-lab");
  await expect(page.getByTestId("ngx-lab-idle")).toBeVisible({ timeout: 40000 });
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible();
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  return lab;
}
/** Every board in parts: one software-rendered pass over all of them does not fit one test's time. */
export const parts = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, k) => list.slice(k * size, (k + 1) * size));
