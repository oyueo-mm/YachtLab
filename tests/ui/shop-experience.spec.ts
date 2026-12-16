import { expect, test } from "@playwright/test";
import { pickDetail, withMotion } from "./helpers";

/** SHOP-PREVIEW-NEXT-1 (D-1440): the shop's full-size in-app experience. */
test("상점 상세 '크게 체험하기': 하나의 스테이지만 살아 있고, 닫으면 같은 상세·단계로 돌아오며 장착·보유는 그대로다", async ({ page }) => {
  await withMotion(page);
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.goto("#shop");
  await pickDetail(page, "테마 컬렉션", "번개 컬렉션");
  await page.locator('[data-item="board.storm"] .item-card-button').click();
  const detail = page.getByRole("dialog", { name: /상세/ });
  await expect(detail.locator(".fx-preview")).toHaveCount(1);
  const before = await page.evaluate(() => JSON.stringify({ own: localStorage.getItem("yachtlab.own-look.v1"), settings: localStorage.getItem("yachtlab.settings.v1") }));
  await detail.getByRole("button", { name: "크게 체험하기" }).click();
  const exp = page.getByRole("dialog", { name: /크게 체험/ });
  await expect(exp).toBeVisible();
  // one live stage: the small preview is gone while the big one runs
  await expect(page.locator(".fx-preview")).toHaveCount(1);
  await expect(exp.locator(".fx-preview")).toHaveAttribute("data-board", "board.storm");
  const box = await exp.locator(".fx-preview").boundingBox();
  const vp = page.viewportSize()!;
  expect(box!.height).toBeGreaterThan(vp.height * 0.4);
  // the showcase opens in 감상 mode: a scene timeline waits for the player (no automatic change), the manual controls are one tap away in 상세
  const timeline = exp.getByRole("navigation", { name: "장면 타임라인" });
  await expect(timeline.getByRole("button", { name: /기본 모습/ })).toHaveAttribute("aria-current", "step");
  await timeline.getByRole("button", { name: /^굴리기$/ }).click();
  await expect(timeline.getByRole("button", { name: /^굴리기$/ })).toHaveAttribute("aria-current", "step");
  await exp.getByRole("button", { name: "다음 장면" }).click();
  await expect(timeline.getByRole("button", { name: /^라지 스트레이트$/ })).toHaveAttribute("aria-current", "step");
  // no automatic scene changes: the scene stays until the player picks another or starts 자동 감상
  await page.waitForTimeout(600);
  await expect(timeline.getByRole("button", { name: /^라지 스트레이트$/ })).toHaveAttribute("aria-current", "step");
  await exp.getByRole("button", { name: "자동 감상" }).click();
  await exp.getByRole("button", { name: "일시정지" }).click();
  await exp.getByRole("button", { name: "상세", exact: true }).click();
  // every moment button is reachable; replaying never throws
  for (const name of ["스몰 스트레이트", "풀 하우스", "요트", "굴리기", "초기화"]) await exp.getByRole("button", { name, exact: true }).first().click();
  await exp.getByRole("button", { name: "라지", exact: true }).click();
  await exp.getByRole("button", { name: "감상", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(exp).toHaveCount(0);
  await expect(detail).toBeVisible();
  await expect(detail.locator(".fx-preview")).toHaveCount(1);
  expect(await page.evaluate(() => JSON.stringify({ own: localStorage.getItem("yachtlab.own-look.v1"), settings: localStorage.getItem("yachtlab.settings.v1") }))).toBe(before);
  // close button and back both return to the detail
  await detail.getByRole("button", { name: "크게 체험하기" }).click();
  await page.getByRole("dialog", { name: /크게 체험/ }).getByRole("button", { name: "닫기" }).click();
  await expect(page.getByRole("dialog", { name: /크게 체험/ })).toHaveCount(0);
  await detail.getByRole("button", { name: "크게 체험하기" }).click();
  await page.goBack();
  await expect(page.getByRole("dialog", { name: /크게 체험/ })).toHaveCount(0);
  await expect(detail).toBeVisible();
});
