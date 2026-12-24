import { expect, test, type Page } from "@playwright/test";
import { SEEDS, fixSeed, scoreCategory, withMotion } from "./helpers";

/**
 * FX-2 (replaces NEXT-2 §5's record-only trigger): the full house moment plays when a throw lands on a full
 * house (tests/ui/fx2-combos.spec.ts); a 0-point full house record has none. The shop board detail previews
 * it with the same component (a real throw landing on full-house faces), and every press replays it.
 * Headless Chromium + SwiftShader, not a real device.
 */
// src/yacht-moment.tsx FULL_MS (not importable here: that module pulls in CSS)
const FULL_MS = 950;
// src/bonus-moment.tsx SHOW_MS
const BONUS_MS = 2400;
type Full = { key: number; triple: number; pair: number; event: string };
const fulls = (page: Page) => page.evaluate(() => ((window as unknown as { __yachtlabFull?: Full[] }).__yachtlabFull ?? []).map((x) => ({ ...x })));
const fxTypes = (page: Page) => page.evaluate(() => ((window as unknown as { __yachtlabFxEvents?: { type: string }[] }).__yachtlabFxEvents ?? []).map((e) => e.type));
const sounds = (page: Page) => page.evaluate(() => ((window as unknown as { __yachtlabSound?: { log: { name: string }[] } }).__yachtlabSound?.log ?? []).map((e) => e.name));
async function open(page: Page, seed: number) {
  await fixSeed(page, seed);
  await withMotion(page, "3d");
  await page.goto("#play");
  await expect(page.locator(".physical-dice canvas")).toBeVisible();
  const roll = page.getByRole("button", { name: "주사위 굴리기" });
  await roll.click();
  await expect(page.locator(".dice-animating")).toHaveCount(0, { timeout: 8000 });
  await page.waitForTimeout(350);
}
/**
 * The shop stage opens with a throw of random faces, and about 1 in 26 of those is itself a full house and plays the moment. A repeating run of
 * five different values makes that opening throw 1, 2, 4, 5, 6 in some order (no combination), so only the button's own throw counts.
 */
const PLAIN_OPENING = [0.05, 0.2, 0.55, 0.7, 0.9];
const pinRandom = (page: Page, values: number[]) => page.addInitScript((v) => { let i = 0; Math.random = () => v[i++ % v.length]; }, values);
const faces = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabDice: { table: () => { value: number }[] } }).__yachtlabDice.table().map((d) => d.value));

test("풀 하우스 0점 기록에는 성공 연출이 없다", async ({ page }) => {
  await open(page, SEEDS.none);
  await scoreCategory(page, "full");
  await page.waitForTimeout(700);
  expect(await fulls(page)).toHaveLength(0);
  expect(await fxTypes(page)).not.toContain("full");
});

test("상점 보드판 상세: 풀 하우스 연출 미리보기가 실제 게임과 같은 연출을 보여 주고, 다시 누르면 다시 재생된다", async ({ page }) => {
  // DEVOPS-8: the flash ends on a FULL_MS timer. Under CPU starvation (software WebGL) the page's clock and the
  // runner's wall clock drift apart, so a fixed wall-clock wait flaked. The page clock keeps running; we advance
  // it past the product's own duration so the end is checked deterministically, not raced.
  await page.clock.install();
  await pinRandom(page, PLAIN_OPENING);
  await withMotion(page);
  await page.goto("#shop");
  await page.getByRole("tab", { name: /^보드판/ }).click();
  await page.getByRole("button", { name: "화산 자세히", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "화산 상세" });
  const button = dialog.getByRole("button", { name: "풀 하우스 연출" });
  await expect(button).toBeVisible();
  await button.click();
  await expect(dialog.locator(".full-flash")).toBeVisible({ timeout: 8000 });
  await expect.poll(async () => (await fulls(page)).length).toBe(1);
  await page.clock.fastForward(FULL_MS + 50);
  await expect(dialog.locator(".full-flash")).toHaveCount(0);
  await button.click();
  await expect.poll(async () => (await fulls(page)).length, { timeout: 8000 }).toBe(2);
});

test("상점 보드판 상세: 상단 보너스 연출 미리보기 — 같은 BONUS! 팝업과 보드 반응, 다시 누르면 다시 재생 (FX-2 §5.1)", async ({ page }) => {
  // DEVOPS-8: same as the full house preview. The popup ends on a SHOW_MS timer; advance the page clock past it instead of racing a wall-clock wait.
  await page.clock.install();
  await withMotion(page);
  await page.goto("#shop");
  await page.getByRole("tab", { name: /^보드판/ }).click();
  await page.getByRole("button", { name: "화산 자세히", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "화산 상세" });
  await dialog.getByRole("tab", { name: /^Lv\.3/ }).click();
  const button = dialog.getByRole("button", { name: "상단 보너스 연출" });
  await button.click();
  await expect(dialog.locator(".bonus-pop")).toContainText("BONUS!");
  await expect.poll(async () => (await fxTypes(page)).filter((t) => t === "bonus").length).toBe(1);
  await page.clock.fastForward(BONUS_MS + 50);
  await expect(dialog.locator(".bonus-pop")).toHaveCount(0);
  await button.click();
  await expect.poll(async () => (await fxTypes(page)).filter((t) => t === "bonus").length).toBe(2);
});

test("주사위 상세에는 보드 전용 연출(풀 하우스·상단 보너스) 버튼이 없다", async ({ page }) => {
  await withMotion(page);
  await page.goto("#shop");
  await page.getByRole("tab", { name: /^주사위/ }).click();
  await page.getByRole("button", { name: "황금 자세히", exact: true }).click();
  const moments = page.getByRole("group", { name: "경기 연출 미리보기" });
  await expect(moments.getByRole("button", { name: "요트 연출" })).toBeVisible();
  await expect(moments.getByRole("button", { name: "풀 하우스 연출" })).toHaveCount(0);
  await expect(moments.getByRole("button", { name: "상단 보너스 연출" })).toHaveCount(0);
});
