import { test, expect, type Page } from "@playwright/test";

/**
 * IOS-AUDIO-1: WebKit에서 오디오가 첫 탭에 켜지고, 중단된 뒤 다시 켜지고, 효과음 요청이 실제로 재생되는지.
 * 에뮬레이션 결과다. 무음 스위치·통화·잠금 화면은 실제 iPhone에서만 확인된다.
 */
type Diag = { log: { name: string; played: boolean }[]; audio: () => { state: string; session: string | null }; suspend: () => Promise<void> };
const diag = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabSound: Diag }).__yachtlabSound.audio());
const state = async (page: Page) => (await diag(page)).state;
const home = async (page: Page) => {
  await page.goto("./");
  await expect(page.locator(".lobby .mode-card").first()).toBeVisible();
};

test("첫 탭 한 번에 오디오가 켜지고 미디어 세션으로 설정된다", async ({ page }) => {
  await home(page);
  expect(await state(page)).toBe("none");
  await page.touchscreen.tap(3, 300);
  await expect.poll(() => state(page), { timeout: 8000 }).toBe("running");
  const { session } = await diag(page);
  // Safari 16.4+ 는 audioSession 을 제공한다(없으면 null). 배경 음악 기본 켜짐이면 playback 이어야 한다.
  if (session !== null) expect(session).toBe("playback");
});

test("중단된 오디오는 화면 복귀 또는 다음 탭에서 다시 켜진다", async ({ page }) => {
  await home(page);
  await page.touchscreen.tap(3, 300);
  await expect.poll(() => state(page), { timeout: 8000 }).toBe("running");
  await page.evaluate(() => (window as unknown as { __yachtlabSound: Diag }).__yachtlabSound.suspend());
  await expect.poll(() => state(page)).not.toBe("running");
  await page.touchscreen.tap(3, 300);
  await expect.poll(() => state(page), { timeout: 8000 }).toBe("running");
});

test("효과음 요청이 재생으로 기록된다", async ({ page }) => {
  await home(page);
  await page.touchscreen.tap(3, 300);
  await expect.poll(() => state(page), { timeout: 8000 }).toBe("running");
  const played = await page.evaluate(async () => {
    const path = "/YachtLab/src/sound.ts";
    const mod = await import(/* @vite-ignore */ path);
    mod.playSfx("score");
    return (window as unknown as { __yachtlabSound: Diag }).__yachtlabSound.log.filter((e) => e.name === "score" && e.played).length;
  });
  expect(played).toBeGreaterThan(0);
});
