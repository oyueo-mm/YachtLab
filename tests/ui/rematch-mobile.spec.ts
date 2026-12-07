import { expect, test, type Page } from "@playwright/test";
import { scoreCategory, startAI } from "./helpers";

/**
 * NEXT1-REMATCH(D-224): 경기 종료 후 "한 번 더 플레이"를 누르면 휴대폰 화면이 깨지던 문제의 회귀 시험.
 * 원인: 사람 vs AI 화면에서 주사위 영역과 결과 창이 같은 React key(기보 id)를 써서, 재대결 때 이전 경기의
 * 주사위 줄이 지워지지 않고 보드에 쌓였다(재대결마다 보드가 한 줄씩 길어짐). 이전 경기의 0점 알림도 새 판에 남았다.
 */
async function layout(page: Page) {
  return page.evaluate(() => ({
    viewport: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    diceRows: document.querySelectorAll("[aria-label='게임 보드'] .dice-row").length,
    zeroToasts: document.querySelectorAll(".a3-zero-toast").length,
    board: Math.round(document.querySelector("[aria-label='게임 보드']")!.getBoundingClientRect().height),
  }));
}

test("휴대폰: AI 대전 재대결 후에도 주사위 줄은 하나이고 보드 크기·가로 폭이 그대로다", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "휴대폰 배치 회귀");
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 360, height: 640 });
  await startAI(page, { first: "내가 먼저", speed: "빠르게" });
  for (let round = 0; round < 12; round++) {
    await expect(page.locator(".roll-button:enabled")).toBeVisible({ timeout: 20_000 });
    await page.locator(".roll-button").click();
    await scoreCategory(page);
  }
  const result = page.locator(".a3-result-dialog[open]");
  await expect(result).toBeVisible({ timeout: 20_000 });
  await result.getByRole("button", { name: "한 번 더 플레이" }).click();
  await expect(result).toHaveCount(0);
  await expect(page.locator(".board-top b")).toHaveText("0");
  const after = await layout(page);
  expect(after.diceRows).toBe(1);
  expect(after.zeroToasts).toBe(0);
  expect(after.scrollWidth).toBeLessThanOrEqual(after.viewport);
  // 첫 판 안내 문구가 빠지는 만큼만 달라질 수 있다. 이전 버그는 주사위 한 줄(약 90px)씩 커졌다.
  expect(after.board).toBeLessThan(300);
  await expect(page.locator(".roll-button")).toBeInViewport();
  expect(errors.filter((e) => /same key|two children/i.test(e))).toEqual([]);
});
