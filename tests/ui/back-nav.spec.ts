import { expect, test, type Page } from "@playwright/test";
import { startOnlineServer, type RunningOnlineServer } from "../../server/online/server";

/**
 * BUG-NAV (NEXT-2 §2.2, D-315~D-317): in-app back and the browser / phone back go to the screen the player came
 * from, not to a fixed one (and never to the old #offline chooser).
 */
const modes = (page: Page) => page.getByRole("navigation", { name: "게임 모드" });
const home = async (page: Page) => {
  await expect(page).toHaveURL(/#home$|\/YachtLab\/(\?[^#]*)?$/);
  await expect(page.locator(".home-screen")).toBeVisible();
};

test("홈 → AI 대전·함께 플레이 설정: 화면의 뒤로와 브라우저 뒤로 모두 홈으로 간다", async ({ page }) => {
  await page.goto("");
  await modes(page).getByRole("button", { name: /AI 대전/ }).click();
  await expect(page).toHaveURL(/#play-setup$/);
  await page.getByRole("button", { name: "뒤로" }).click();
  await home(page);
  // the in-app back stepped back in the history: forward returns to the setup, back again is home
  await page.goForward();
  await expect(page).toHaveURL(/#play-setup$/);
  await page.goBack();
  await home(page);

  await modes(page).getByRole("button", { name: /함께 플레이/ }).click();
  await expect(page).toHaveURL(/#pvp-setup$/);
  await page.goBack();
  await home(page);
  await modes(page).getByRole("button", { name: /함께 플레이/ }).click();
  await page.getByRole("button", { name: "뒤로" }).click();
  await home(page);
});

test("홈 → AI 대전 → 게임: 뒤로는 설정, 다시 뒤로는 홈이고 옛 오프라인 선택 화면은 나오지 않는다", async ({ page }) => {
  await page.goto("");
  await modes(page).getByRole("button", { name: /AI 대전/ }).click();
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(page).toHaveURL(/#play$/);
  await page.goBack();
  await expect(page).toHaveURL(/#play-setup$/);
  await page.getByRole("button", { name: "뒤로" }).click();
  await home(page);
  await expect(page.getByRole("heading", { name: "오프라인 대전" })).toHaveCount(0);
});

test("프로필 → AI 대전 설정의 뒤로는 프로필로 돌아간다(진입 경로 기준, 홈 고정 아님)", async ({ page }) => {
  await page.goto("#profile");
  await page.evaluate(() => (location.hash = "#play-setup"));
  await expect(page.getByRole("heading", { name: "사람 vs AI" })).toBeVisible();
  await page.getByRole("button", { name: "뒤로" }).click();
  await expect(page).toHaveURL(/#profile$/);
});

test("직접 주소로 연 설정 화면의 뒤로는 그 항목을 홈으로 바꾸고, 새로고침 뒤에도 진입 경로를 기억한다", async ({ page }) => {
  await page.goto("#play-setup");
  await page.getByRole("button", { name: "뒤로" }).click();
  await home(page);
  await modes(page).getByRole("button", { name: /AI 대전/ }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "사람 vs AI" })).toBeVisible();
  await page.getByRole("button", { name: "뒤로" }).click();
  await home(page);
});

test("홈 → 1인 플레이: 브라우저 뒤로는 홈", async ({ page }) => {
  await page.goto("");
  await modes(page).getByRole("button", { name: /1인 플레이/ }).click();
  await expect(page).toHaveURL(/#solo$/);
  await page.goBack();
  await home(page);
});

test("상점 → 상품 상세: 브라우저 뒤로는 상세만 닫고 상품 목록에 머문다", async ({ page }) => {
  await page.goto("");
  await page.evaluate(() => (location.hash = "#shop"));
  const nav = page.getByRole("tablist", { name: "상품군" });
  await nav.getByRole("tab", { name: /^주사위/ }).click();
  const more = page.getByRole("button", { name: /자세히$/ }).first();
  await more.click();
  const dialog = page.locator("dialog.item-detail[open]");
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/#shop$/);
  await expect(nav.getByRole("tab", { name: /^주사위/ })).toHaveAttribute("aria-selected", "true");
  // closing with its own button leaves no extra entry: one back is home
  await more.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/#shop$/);
  await page.waitForTimeout(100);
  await page.goBack();
  await home(page);
});

test("상품 상세를 연 채 주소창으로 다른 화면에 가도, 뒤로 한 번은 상점이고 한 번 더는 홈이다", async ({ page }) => {
  await page.goto("");
  await page.evaluate(() => (location.hash = "#shop"));
  await page.getByRole("tablist", { name: "상품군" }).getByRole("tab", { name: /^주사위/ }).click();
  await page.getByRole("button", { name: /자세히$/ }).first().click();
  await expect(page.locator("dialog.item-detail[open]")).toBeVisible();
  await page.evaluate(() => (location.hash = "#profile"));
  await expect(page.locator(".page-profile")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#shop$/);
  await expect(page.locator("dialog.item-detail[open]")).toHaveCount(0);
  await page.goBack();
  await home(page);
});

test.describe("온라인", () => {
  let server: RunningOnlineServer;
  test.beforeEach(async ({ baseURL }) => {
    server = await startOnlineServer({ port: 0, turnTimeoutMs: 120_000, dataDir: null, allowedOrigins: [new URL(baseURL!).origin] });
  });
  test.afterEach(async () => await server?.close());

  test("홈 → 친구 대전 → 방: 방을 나가면 친구 대전, 뒤로는 홈이고 나간 방으로 돌아가지 않는다", async ({ page }) => {
    await page.goto(`?online-server=${encodeURIComponent(server.url)}`);
    await modes(page).getByRole("button", { name: /친구 대전/ }).click();
    await expect(page).toHaveURL(/#online$/);
    await page.getByRole("form", { name: "새 방 만들기" }).getByRole("button", { name: "방 만들기" }).click();
    await expect(page.getByRole("heading", { name: "대기실" })).toBeVisible();
    await expect(page).toHaveURL(/room=/);
    await page.getByRole("button", { name: "방 나가기" }).click();
    await expect(page).toHaveURL(/#online$/);
    await expect(page).not.toHaveURL(/room=/);
    await page.goBack();
    await home(page);
    await page.goForward();
    await expect(page).toHaveURL(/#online$/);
    await expect(page).not.toHaveURL(/room=/);
    await expect(page.getByRole("heading", { name: "대기실" })).toHaveCount(0);
  });

  test("홈 → 친구 대전의 브라우저 뒤로는 홈", async ({ page }) => {
    await page.goto(`?online-server=${encodeURIComponent(server.url)}`);
    await modes(page).getByRole("button", { name: /친구 대전/ }).click();
    await expect(page).toHaveURL(/#online$/);
    await page.goBack();
    await home(page);
  });
});

test("휴대폰 가로 화면(568×320·844×390)에서도 설정 화면의 뒤로가 보이고 누르면 홈이며 가로로 넘치지 않는다", async ({ page }) => {
  for (const [width, height] of [[568, 320], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("");
    await modes(page).getByRole("button", { name: /AI 대전/ }).click();
    const back = page.getByRole("button", { name: "뒤로" });
    await expect(back).toBeInViewport();
    const box = (await back.boundingBox())!;
    expect(box.height, `${width}x${height}`).toBeGreaterThanOrEqual(32);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await back.click();
    await home(page);
  }
});
