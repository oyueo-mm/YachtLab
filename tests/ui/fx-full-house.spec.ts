import { expect, test, type Page } from "@playwright/test";
import { SEEDS, fixSeed, scoreCategory, withMotion } from "./helpers";

/**
 * NEXT-2 §5: the full house moment fires only on a RECORDED full house with points (the record snapshot),
 * once per record, with the record's triple and pair; the board answers with its own "full" reaction.
 * The shop board detail previews it with the same component, and every press replays it.
 * Headless Chromium + SwiftShader, not a real device.
 */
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
const faces = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabDice: { table: () => { value: number }[] } }).__yachtlabDice.table().map((d) => d.value));

test("풀 하우스를 기록하면 기록 당시의 3개·2개 묶음이 합쳐지는 전용 연출이 한 번, 보드도 반응한다", async ({ page }) => {
  await open(page, SEEDS.full);
  const values = await faces(page);
  await scoreCategory(page, "full");
  await expect(page.locator(".full-flash")).toBeVisible();
  await expect(page.locator(".score-fx-label")).toContainText("풀 하우스");
  const list = await fulls(page);
  expect(list).toHaveLength(1);
  const count = (v: number) => values.filter((x) => x === v).length;
  expect(count(list[0].triple)).toBe(3);
  expect(count(list[0].pair)).toBe(2);
  await expect(page.locator(".full-flash")).toHaveAttribute("data-triple", String(list[0].triple));
  expect(await fxTypes(page)).toContain("full");
  expect(await sounds(page)).toContain("fullHit");
  // short (0.95 s, lighter than the straight) and not replayed by re-renders
  await expect(page.locator(".full-flash")).toHaveCount(0, { timeout: 1500 });
  await page.waitForTimeout(600);
  expect(await fulls(page)).toHaveLength(1);
});

test("풀 하우스가 가능한 상태에서 다른 칸을 기록하거나, 풀 하우스에 0점을 기록하면 연출이 없다", async ({ page }) => {
  await open(page, SEEDS.full);
  await scoreCategory(page, "choice");
  await page.waitForTimeout(900);
  expect(await fulls(page)).toHaveLength(0);
  await expect(page.locator(".full-flash")).toHaveCount(0);
});

test("풀 하우스 0점 기록에는 성공 연출이 없다", async ({ page }) => {
  await open(page, SEEDS.none);
  await scoreCategory(page, "full");
  await page.waitForTimeout(700);
  expect(await fulls(page)).toHaveLength(0);
  expect(await fxTypes(page)).not.toContain("full");
});

test("상점 보드판 상세: 풀 하우스 연출 미리보기가 실제 게임과 같은 연출을 보여 주고, 다시 누르면 다시 재생된다", async ({ page }) => {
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
  await expect(dialog.locator(".full-flash")).toHaveCount(0, { timeout: 2000 });
  await button.click();
  await expect.poll(async () => (await fulls(page)).length, { timeout: 8000 }).toBe(2);
});

test("상점 보드판 상세: 상단 보너스 연출 미리보기 — 같은 BONUS! 팝업과 보드 반응, 다시 누르면 다시 재생 (FX-2 §5.1)", async ({ page }) => {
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
  await expect(dialog.locator(".bonus-pop")).toHaveCount(0, { timeout: 4000 });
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
