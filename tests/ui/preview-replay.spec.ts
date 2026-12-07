import { expect, test, type Page } from "@playwright/test";
import { withMotion } from "./helpers";

/** NEXT-1 1-E: the item detail plays its show on entry, replays on the same Lv. tab, and has no listen button. */
const log = (page: Page) => page.evaluate(() => (window as any).__yachtlabSound.log.map((x: { name: string; pack?: string }) => [x.name, x.pack ?? ""]) as string[][]);
const count = async (page: Page, name: string) => (await log(page)).filter(([n]) => n === name).length;

async function openItem(page: Page, tab: string, name: string) {
  await page.getByRole("tab", { name: new RegExp("^" + tab) }).click();
  await page.getByRole("button", { name: `${name} 자세히`, exact: true }).click();
  return page.getByRole("dialog", { name: `${name} 상세` });
}

test("주사위 상세: 들어오면 한 번 굴러 소재 소리가 나고, 같은 Lv.을 다시 누르면 처음부터 다시 굴러간다", async ({ page }) => {
  // The graphics runner may be slow. Keep the individual replay assertions at 8 seconds.
  test.setTimeout(90_000);
  await withMotion(page, "2.5d");
  await page.goto("#shop");
  const dialog = await openItem(page, "주사위", "황금");
  await expect(dialog.getByRole("button", { name: "소리 듣기" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /효과음 비교/ })).toHaveCount(0);
  // Entrance throw with this die's material, without pressing anything.
  await expect.poll(() => log(page), { timeout: 8000 }).toContainEqual(["impact", "gold"]);
  // The moments sit in the throw row, one button each.
  const moments = dialog.getByRole("group", { name: "경기 연출 미리보기" });
  for (const label of ["굴려 보기", "요트 연출", "라지 스트레이트 연출", "승리 연출"]) await expect(moments.getByRole("button", { name: label, exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  const lv1 = dialog.getByRole("tab", { name: /^Lv\.1/ });
  await expect(lv1).toHaveAttribute("aria-selected", "true");
  const before = await count(page, "throw");
  await lv1.click();
  await expect.poll(() => count(page, "throw"), { timeout: 8000 }).toBeGreaterThan(before);
  // Two quick clicks are one replay (no stacked throws).
  await page.waitForTimeout(1500);
  const mid = await count(page, "throw");
  // Both clicks inside one task: the app counts clicks closer than 300 ms once, and two separate Playwright clicks
  // can land further apart than that on a loaded runner (seen in CI as two replays, 4 throws instead of 3).
  await lv1.evaluate((el) => { (el as HTMLElement).click(); (el as HTMLElement).click(); });
  await page.waitForTimeout(1200);
  expect(await count(page, "throw")).toBe(mid + 1);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("보드판 상세: Lv.1에서도 들어오면 굴러 표면 소리가 난다", async ({ page }) => {
  test.skip(test.info().project.name === "mobile", "data path");
  await withMotion(page, "2.5d");
  await page.goto("#shop");
  const dialog = await openItem(page, "보드판", "오로라");
  await expect(dialog.getByRole("button", { name: "족보 반응" })).toHaveCount(0);
  await expect.poll(() => count(page, "impact"), { timeout: 8000 }).toBeGreaterThan(0);
});

test("이모티콘 상세: 들어오면 효과음과 함께 재생되고, 같은 Lv.을 다시 누르면 다시 재생된다", async ({ page }) => {
  await page.goto("#shop");
  const dialog = await openItem(page, "이모티콘", "신남");
  // 신남은 다이 캐릭터(DIE-EMOTE-UNIFY-1): 단계별 자체 효과음(emoteLv3 경로의 yay.N)이 난다
  await expect.poll(() => log(page)).toContainEqual(["emoteLv3", ""]);
  const lv = dialog.getByRole("tab", { name: /^Lv\.1/ });
  if (await lv.count()) {
    const before = await count(page, "emoteLv3");
    await lv.click();
    await expect.poll(() => count(page, "emoteLv3")).toBeGreaterThan(before);
  }
});
