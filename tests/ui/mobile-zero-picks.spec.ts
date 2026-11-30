import { expect, test, type Page } from "@playwright/test";
import { fixSeed, startLocal } from "./helpers";

// MOBILE-UX: when no open category scores, the phone quick-pick row lists open categories that can
// take a 0 (never recorded by itself), with a note that depends on whether a roll is left. The row
// keeps its 56px, so "점수 기록" below it never moves.
const SEED = Number(process.env.ZERO_SEED ?? 7);

const roll = (page: Page) => page.locator(".roll-area .roll-button");
const scoring = (page: Page) => page.getByRole("group", { name: "추천 점수 바로 기록" });
const zero = (page: Page) => page.getByRole("group", { name: "0점 기록 가능한 족보" });
const recordBottom = (page: Page) => page.evaluate(() => document.querySelector(".mobile-score-button")!.getBoundingClientRect().bottom);

/** Plays greedy quick picks until a roll leaves nothing that scores; returns the rolls used this turn and where
 *  "점수 기록" sat just before the last roll. */
async function playUntilNothingScores(page: Page) {
  for (let turn = 0; turn < 30; turn++) {
    for (let rolls = 1; rolls <= 3; rolls++) {
      const bottom = await recordBottom(page);
      await roll(page).click();
      await expect(scoring(page).or(zero(page))).toBeVisible();
      if (await zero(page).isVisible()) return { rolls, bottom };
    }
    await page.waitForTimeout(400); // past the 350ms mis-tap guard
    await scoring(page).getByRole("button").first().click();
    await expect(scoring(page).or(zero(page))).toBeHidden();
  }
  throw new Error("seed never reached a roll where nothing scores");
}

for (const size of [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
])
  test(`휴대폰 ${size.width}×${size.height} 1인 플레이: 점수 나는 족보가 없으면 0점 후보와 안내, 자동 기록 없음`, async ({ page }) => {
    await page.setViewportSize(size);
    await fixSeed(page, SEED);
    await page.goto("#solo");
    const { rolls, bottom } = await playUntilNothingScores(page);
    const group = zero(page);
    const buttons = group.getByRole("button");
    expect(await buttons.count()).toBeGreaterThan(0);
    expect(await buttons.count()).toBeLessThanOrEqual(3);
    for (const name of await buttons.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))) expect(name).toMatch(/ 0점 기록$/);
    await expect(group.getByRole("status")).toHaveText(rolls < 3 ? /다시 굴리거나 0점 기록/ : /빈 족보에 0점 기록/);
    // Same reserved height: nothing below moved, and the row is still 56px.
    expect(Math.abs((await recordBottom(page)) - bottom)).toBeLessThanOrEqual(1);
    expect(Math.round((await group.boundingBox())!.height)).toBe(56);
    const note = await group.getByRole("status").evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, h: el.getBoundingClientRect().height }));
    expect(note, JSON.stringify(note)).toBeTruthy(); expect(note.h).toBeLessThanOrEqual(15);
    // Nothing was recorded by showing the options.
    const round = page.locator(".solo-summary .round");
    const before = await round.textContent();
    await page.waitForTimeout(500);
    await expect(round).toHaveText(before!);
    await expect(group).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`zero-${size.width}.png`) });
    if (rolls < 3) {
      // A re-roll is still allowed; the last roll of the turn switches the note to "0점을 기록해야 함".
      await expect(roll(page)).toBeEnabled();
      for (let r = rolls; r < 3; r++) await roll(page).click();
      if (await zero(page).isVisible()) {
        await expect(roll(page)).toBeDisabled();
        await expect(zero(page).getByRole("status")).toHaveText(/빈 족보에 0점 기록/);
      }
    }
    // Tapping a 0 pick (after the guard) records exactly that category as 0 and ends the turn.
    await page.waitForTimeout(400);
    if (!(await zero(page).isVisible())) return; // the last re-roll scored after all
    const first = buttons.first();
    const label = (await first.getAttribute("aria-label"))!.replace(/ 0점 기록$/, "");
    await first.click();
    await expect(zero(page)).toBeHidden();
    await expect(round).not.toHaveText(before!);
    expect(label.length).toBeGreaterThan(0);
  });

test("휴대폰 오프라인 다인전 390×844: 같은 0점 후보 줄(AI·온라인과 같은 공통 컴포넌트)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixSeed(page, SEED);
  await startLocal(page, { count: 2 });
  const { rolls } = await playUntilNothingScores(page);
  await expect(zero(page).getByRole("status")).toHaveText(rolls < 3 ? /다시 굴리거나/ : /빈 족보에 0점 기록/);
  expect(Math.round((await zero(page).boundingBox())!.height)).toBe(56);
});

test("가로 휴대폰 844×390: 점수판이 옆에 보이므로 빠른 기록 줄은 그대로 숨김", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await fixSeed(page, SEED);
  await page.goto("#solo");
  await roll(page).click();
  await expect(page.locator(".roll-area .quick-picks")).toBeHidden();
});
