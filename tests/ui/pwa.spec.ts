import { expect, test, type Page } from "@playwright/test";
import { scoreCategory, startAI, withMotion, openSettings } from "./helpers";

async function ready(page: Page) {
  await page.goto("");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test("설치 가능한 매니페스트와 버전별 캐시는 로컬·기본 AI를 네트워크 없이 연다", async ({ page, context }) => {
  await ready(page);
  const manifest = await page.request.get("manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  expect(await manifest.json()).toMatchObject({
    display: "standalone",
    start_url: "./#home",
    scope: "./",
    icons: expect.arrayContaining([expect.objectContaining({ purpose: "maskable", sizes: "512x512" })]),
  });

  const keys = await page.evaluate(async () => {
    const names = await caches.keys();
    return (await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys()).map((request) => request.url)))).flat();
  });
  expect(keys).toEqual(expect.arrayContaining([expect.stringMatching(/\/index\.html$/), expect.stringMatching(/\/assets\/worker-.*\.js$/)]));
  expect(keys.some((url) => /\/api\/|\/auth\/|version\.json|\?/.test(url))).toBe(false);
  // Optional views are cached after use. The offline core still includes 3D and default AI.
  expect(keys.some((url) => /\/assets\/stage-.*\.js$/.test(url))).toBe(true);
  expect(keys.some((url) => /\/assets\/ReviewPage-.*\.js$/.test(url))).toBe(false);
  const worker = await (await page.request.get("sw.js")).text();
  const optional = JSON.parse(/^const OPTIONAL_ASSETS = (.*);$/m.exec(worker)![1]) as string[];
  const review = optional.find((url) => /ReviewPage-.*\.js$/.test(url))!;
  expect(review).toBeTruthy();
  expect(await page.evaluate(async (path) => {
    const url = new URL(path, location.href).href;
    return (await fetch(url)).ok && !!(await caches.match(url));
  }, review)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "온라인 요트다이스" })).toBeVisible();
  await page.goto("#pvp");
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await scoreCategory(page, "choice");
  await expect(page.locator('.game-grid [data-category="choice"] .fixed-score')).toHaveCount(1);
  await page.getByRole("button", { name: "홈으로", exact: true }).click();
  await page.getByRole("dialog", { name: "게임을 나갈까요?" }).getByRole("button", { name: "나가기" }).click();
  await expect(page.getByRole("button", { name: /AI 대전/ })).toBeVisible();
  await startAI(page, { algorithm: "Greedy", first: "AI 먼저" });
  await expect(page.getByRole("button", { name: "주사위 굴리기" })).toBeEnabled({ timeout: 15_000 });
});

test("최고 난이도 AI는 오프라인에서 점수 표를 불러와 첫 차례를 마친다", async ({ page, context }) => {
  await ready(page);
  await context.setOffline(true);
  await page.reload();
  await startAI(page, { algorithm: "Win DP v4-D", first: "AI 먼저" });
  await expect(page.getByRole("button", { name: "주사위 굴리기" })).toBeEnabled({ timeout: 20_000 });
});

test("설치 후 오프라인 튜토리얼에서 물리 주사위를 굴린다", async ({ page, context }) => {
  await withMotion(page, "3d");
  await ready(page);
  await context.setOffline(true);
  await page.goto("#practice");
  const guide = page.getByRole("region", { name: "한 차례 연습하기" });
  await guide.getByRole("button", { name: "주사위 굴리기" }).click();
  await expect(guide.getByRole("status").filter({ hasText: "킵해요" })).toBeAttached();
  await expect.poll(() => page.evaluate(() => (
    window as unknown as { __yachtlabDice?: { last?: { mode: string } } }
  ).__yachtlabDice?.last?.mode)).toBe("3d");
});

test("모바일 설치 안내 닫기는 새로고침 뒤에도 유지된다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { get: () => "iPhone Safari" });
  });
  await page.goto("#home");
  const banner = page.getByRole("complementary", { name: "앱 설치" });
  await banner.getByRole("button", { name: "추가 방법" }).click();
  await expect(banner).toContainText("홈 화면에 추가");
  await banner.getByRole("button", { name: "설치 안내 닫기" }).click();
  await page.reload();
  await expect(banner).toHaveCount(0);
});

test("standalone에서는 설치 안내를 숨긴다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { get: () => "iPhone Safari" });
    Object.defineProperty(navigator, "standalone", { get: () => true });
  });
  await page.goto("#home");
  await expect(page.getByRole("complementary", { name: "앱 설치" })).toHaveCount(0);
});

async function offerInstall(page: Page, outcome: "accepted" | "dismissed") {
  await page.evaluate((answer) => {
    const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & Record<string, unknown>;
    const w = window as unknown as { __installPrompts: number };
    w.__installPrompts = 0;
    event.prompt = () => { w.__installPrompts++; return Promise.resolve(); };
    event.userChoice = Promise.resolve({ outcome: answer, platform: "web" });
    window.dispatchEvent(event);
  }, outcome);
}
const prompts = (page: Page) => page.evaluate(() => (window as unknown as { __installPrompts: number }).__installPrompts);

test("설정과 메뉴의 앱 설치 버튼은 브라우저 설치 창을 연다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // A Chromium without an install offer (not eligible yet, or already installed) shows no button.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" });
  });
  await page.goto("#home");
  await openSettings(page, "도움말");
  await expect(page.getByRole("dialog", { name: "설정" }).getByRole("button", { name: /설치/ })).toHaveCount(0);
  await page.getByRole("dialog", { name: "설정" }).getByRole("button", { name: "설정 닫기" }).click();

  await offerInstall(page, "dismissed");
  await page.getByRole("button", { name: "메뉴", exact: true }).click();
  await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("button", { name: "앱 설치" }).click();
  expect(await prompts(page)).toBe(1);
  // A declined prompt is not shown again by us; the browser offers a new one later.
  await expect(page.getByRole("complementary", { name: "앱 설치" })).toHaveCount(0);

  await offerInstall(page, "accepted");
  await openSettings(page, "도움말");
  await page.getByRole("dialog", { name: "설정" }).getByRole("button", { name: /설치/ }).click();
  expect(await prompts(page)).toBe(1);
  await openSettings(page, "도움말");
  await expect(page.getByRole("dialog", { name: "설정" }).getByRole("button", { name: /설치/ })).toHaveCount(0);
});

test("홈 설치 배너는 거절하면 다시 권하지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("#home");
  await offerInstall(page, "dismissed");
  const banner = page.getByRole("complementary", { name: "앱 설치" });
  await banner.getByRole("button", { name: "설치", exact: true }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await offerInstall(page, "dismissed");
  await expect(banner).toHaveCount(0);
  // The settings entry stays available: the player can still choose to install.
  await openSettings(page, "도움말");
  await expect(page.getByRole("dialog", { name: "설정" }).getByRole("button", { name: /설치/ })).toBeVisible();
});

test("카카오톡 인앱 브라우저는 외부 브라우저로 여는 방법을 안내한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.9.0" });
  });
  await page.goto("#home");
  // No Safari instructions banner inside KakaoTalk: they would not work there.
  await expect(page.getByRole("complementary", { name: "앱 설치" })).toHaveCount(0);
  await page.getByRole("button", { name: "메뉴", exact: true }).click();
  await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("button", { name: "앱 설치" }).click();
  const guide = page.getByRole("dialog", { name: "앱 설치" });
  await expect(guide).toContainText("카카오톡 안의 브라우저에서는");
  await expect(guide.getByRole("link", { name: "브라우저로 열기" })).toHaveAttribute("href", /^kakaotalk:\/\/web\/openExternal\?url=/);
  const box = await guide.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await guide.getByRole("button", { name: "앱 설치 닫기" }).click();
  await expect(guide).toBeHidden();
});

test("인스타그램 인앱 브라우저는 첫 화면에서 기본 브라우저로 여는 방법을 알려 준다", async ({ page }) => {
  for (const [w, h] of [[320, 568], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.20.113 (iPhone15,2; iOS 17_5)" });
    });
    await page.goto("#home");
    const notice = page.getByRole("complementary", { name: "브라우저로 열기" });
    await expect(notice).toContainText("Safari에서 열기");
    await expect(notice.getByRole("button", { name: /링크 복사/ })).toBeVisible();
    const box = await notice.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(w);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  }
  await page.getByRole("complementary", { name: "브라우저로 열기" }).getByRole("button", { name: "안내 닫기" }).click();
  await page.reload();
  await expect(page.getByRole("complementary", { name: "브라우저로 열기" })).toHaveCount(0);
});

test("iOS Safari는 설정에서 홈 화면 추가 방법을 보여 준다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1" });
  });
  await page.goto("#home");
  await openSettings(page, "도움말");
  await page.getByRole("dialog", { name: "설정" }).getByRole("button", { name: /설치/ }).click();
  const guide = page.getByRole("dialog", { name: "앱 설치" });
  await expect(guide).toContainText("홈 화면에 추가");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("전체 화면 버튼으로 들어가도 설치 버튼은 남는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1" });
    // Emulate a tab whose Fullscreen API is active: display-mode: fullscreen matches, fullscreenElement is set.
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => q.includes("display-mode: fullscreen") ? ({ ...real(q), matches: true, media: q, addEventListener() {}, removeEventListener() {} }) as MediaQueryList : real(q);
    Object.defineProperty(document, "fullscreenElement", { get: () => document.documentElement });
  });
  await page.goto("#home");
  await openSettings(page, "도움말");
  await expect(page.getByRole("dialog", { name: "설정" }).getByRole("button", { name: /설치/ })).toBeVisible();
  const style = await page.evaluate(() => {
    const ol = document.createElement("ol");
    ol.className = "install-steps";
    document.body.append(ol);
    return getComputedStyle(ol).listStyleType;
  });
  expect(style).toBe("decimal");
});
