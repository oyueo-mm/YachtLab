import { expect, test } from "@playwright/test";

/**
 * LAB-FIX-1: the machine failing to start (no WebGL) used to unmount the whole app (white page, nav included).
 * Now the panel shows a message with a retry and the rest of the lab stays up. Technical check only.
 */
test("WebGL을 만들 수 없으면 앱은 그대로 두고 뽑기 패널에 안내와 다시 시도를 보인다", async ({ page }) => {
  test.setTimeout(120000);
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem("yachtlab.visited.v1", "1");
    const w = window as unknown as { __noGL?: boolean };
    w.__noGL = true;
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (w.__noGL && /webgl/.test(type)) return null;
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest) as never;
    } as typeof orig;
  });
  await page.goto("?lab=1&labitem=crane#cosmetics-lab");
  const lab = page.getByTestId("crane-lab");
  await expect(lab).toBeVisible({ timeout: 40000 });
  await lab.getByRole("button", { name: "낮음" }).evaluate((el) => (el as HTMLElement).click());
  await page.getByTestId("crane-start").evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("crane-fail")).toBeVisible({ timeout: 20000 });
  // the app is still there
  await expect(lab).toBeVisible();
  expect(await page.evaluate(() => (document.getElementById("root")?.innerHTML.length ?? 0) > 1000)).toBe(true);
  // retry once the device works again
  await page.evaluate(() => { (window as unknown as { __noGL?: boolean }).__noGL = false; });
  await page.getByTestId("crane-fail").getByRole("button", { name: "다시 시도" }).evaluate((el) => (el as HTMLElement).click());
  await expect(page.locator("[data-testid=crane-lab] canvas")).toBeVisible({ timeout: 90000 });
  await expect(page.getByTestId("crane-fail")).toHaveCount(0);
});

test("뽑기 기계 chunk를 못 불러와도(배포 직후 옛 페이지) 앱은 그대로 두고 한 번만 새로고침한 뒤 안내를 보인다", async ({ page }) => {
  test.setTimeout(120000);
  let loads = 0;
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.route(/CraneLab(\.tsx|-[\w-]+\.js)/, (route) => { loads++; return route.fulfill({ status: 404, body: "not found" }); });
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  await page.goto("?lab=1&labitem=crane#cosmetics-lab");
  await expect(page.getByTestId("crane-fail")).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole("heading", { name: "꾸미기 미리보기" })).toBeVisible();
  expect(loads).toBeGreaterThanOrEqual(1);
  expect(loads).toBeLessThanOrEqual(4); // one reload at most, never a loop
});

/** LAB-FIX-2: a 48 kHz / 96 kHz device made the 44.1 kHz room impulse throw in ConvolverNode, which used to take the whole machine down. */
const forceRate = (rate: number) => (page: import("@playwright/test").Page) => page.addInitScript((r) => {
  const Orig = window.AudioContext;
  class Forced extends Orig { constructor(o?: AudioContextOptions) { super({ ...(o ?? {}), sampleRate: r }); } }
  window.AudioContext = Forced as typeof AudioContext;
}, rate);
const startMachine = async (page: import("@playwright/test").Page) => {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  await page.goto("?lab=1&labitem=crane#cosmetics-lab");
  const lab = page.getByTestId("crane-lab");
  await expect(lab).toBeVisible({ timeout: 40000 });
  await lab.getByRole("button", { name: "낮음" }).evaluate((el) => (el as HTMLElement).click());
  await page.getByTestId("crane-start").click({ force: true });
  await expect(page.locator("[data-testid=crane-lab] canvas")).toBeVisible({ timeout: 90000 });
  await page.keyboard.press("Space").catch(() => undefined);
  await page.waitForTimeout(1500);
};
for (const rate of [44100, 48000, 96000]) {
  test(`오디오 장치가 ${rate} Hz여도 잔향 버퍼가 맞아 기계가 정상 시작한다`, async ({ page }) => {
    test.setTimeout(120000);
    await forceRate(rate)(page);
    await startMachine(page);
    await page.mouse.click(10, 10); // a user gesture, so the audio context may run
    await page.evaluate(() => { const w = window as unknown as { __craneAudioPlay: (id: string) => void }; w.__craneAudioPlay("power"); w.__craneAudioPlay("clawOpen"); w.__craneAudioPlay("coins"); });
    await page.waitForTimeout(800);
    const st = await page.evaluate(() => (window as unknown as { __craneAudioState: () => { failure: string | null; contextRate: number | null; convolverRate: number | null } }).__craneAudioState());
    expect(st.failure).toBeNull();
    expect(st.contextRate).toBe(rate);
    expect(st.convolverRate).toBe(rate);
    await expect(page.getByTestId("crane-fail")).toHaveCount(0);
    await expect(page.getByTestId("crane-audio-note")).toHaveCount(0);
  });
}

test("오디오 그래프를 만들 수 없어도 기계는 무음으로 돌고 소리 안내만 따로 보인다", async ({ page }) => {
  test.setTimeout(120000);
  await page.addInitScript(() => { AudioContext.prototype.createConvolver = () => { throw new DOMException("forced", "NotSupportedError"); }; });
  await startMachine(page);
  await page.mouse.click(10, 10);
  await page.evaluate(() => (window as unknown as { __craneAudioPlay: (id: string) => void }).__craneAudioPlay("power"));
  await expect(page.getByTestId("crane-audio-note")).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId("crane-fail")).toHaveCount(0);
  await expect(page.locator("[data-testid=crane-lab] canvas")).toBeVisible();
});
