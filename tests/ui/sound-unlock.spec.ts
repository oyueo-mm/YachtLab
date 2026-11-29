import { test, expect, type Page } from "@playwright/test";
import { scoreCategory, startAI } from "./helpers";

/**
 * NEXT1-SOUND (D-226): sound must start on the very first tap of a touch screen and come back after an
 * interruption. Chromium is run with the real autoplay policy (a gesture is required), the way phones
 * behave; on a touch screen only pointerup/touchend/click count as that gesture, not pointerdown.
 */
test.use({ launchOptions: { args: ["--autoplay-policy=user-gesture-required"], ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}) } });

type Diag = { log: { name: string; played: boolean }[]; audio: () => { state: string }; suspend: () => Promise<void> };
const state = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabSound: Diag }).__yachtlabSound.audio().state);
const bgm = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabBgm: { scene: string } }).__yachtlabBgm.scene);
const played = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabSound: Diag }).__yachtlabSound.log.filter((e) => e.played).length);
/** The home screen is up (the unlock listeners are installed by the app's first effect). */
const home = async (page: Page) => {
  await page.goto("./");
  await expect(page.locator(".lobby .mode-card").first()).toBeVisible();
};
const tap = async (page: Page, x = 3, y = 300) => {
  if (test.info().project.use.hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
};

test("첫 탭 한 번에 오디오가 켜지고 배경 음악이 시작된다", async ({ page }) => {
  await home(page);
  expect(await state(page)).toBe("none"); // autoplay policy: nothing before a gesture
  await tap(page);
  await expect.poll(() => state(page), { timeout: 5000 }).toBe("running");
  await expect.poll(() => bgm(page), { timeout: 15000 }).toBe("home");
});

test("중단(전화·백그라운드)으로 멈춘 오디오는 다음 탭이나 화면 복귀 때 다시 켜진다", async ({ page }) => {
  await home(page);
  await tap(page);
  await expect.poll(() => state(page), { timeout: 5000 }).toBe("running");
  // Interruption, then the page comes back (pageshow / visibilitychange): resumes without a tap.
  await page.evaluate(() => (window as unknown as { __yachtlabSound: Diag }).__yachtlabSound.suspend());
  await expect.poll(() => state(page)).toBe("suspended");
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await expect.poll(() => state(page), { timeout: 5000 }).toBe("running");
  // Interruption again: the next tap anywhere brings it back.
  await page.evaluate(() => (window as unknown as { __yachtlabSound: Diag }).__yachtlabSound.suspend());
  await expect.poll(() => state(page)).toBe("suspended");
  await tap(page);
  await expect.poll(() => state(page), { timeout: 5000 }).toBe("running");
  await expect.poll(() => bgm(page), { timeout: 15000 }).toBe("home");
});

test("사람 vs AI: 첫 굴림부터 효과음이 나고 재대결 뒤에도 계속 난다", async ({ page }) => {
  test.setTimeout(150_000);
  await startAI(page, { algorithm: "Random", first: "내가 먼저" });
  const roll = page.getByRole("button", { name: "주사위 굴리기" });
  for (let round = 0; round < 12; round++) {
    await expect(roll).toBeEnabled({ timeout: 15_000 });
    await (test.info().project.use.hasTouch ? roll.tap() : roll.click());
    if (round === 0) {
      await expect.poll(() => state(page), { timeout: 5000 }).toBe("running");
    }
    await scoreCategory(page);
  }
  const dialog = page.locator(".a3-result-dialog");
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  expect(await played(page)).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "한 번 더 플레이" }).click();
  await expect(page.locator(".a3-result-dialog[open]")).toHaveCount(0);
  const before = await played(page);
  await expect(roll).toBeEnabled({ timeout: 15_000 });
  await (test.info().project.use.hasTouch ? roll.tap() : roll.click());
  await expect.poll(() => played(page), { timeout: 5000 }).toBeGreaterThan(before);
  expect(await state(page)).toBe("running");
});
