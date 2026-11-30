import { expect, test, type Page } from "@playwright/test";
import { scoreCategory, startAI, startLocal, withMotion, dicePortrait } from "./helpers";

/**
 * MOBILE-2 (D-360·D-361·D-362): landscape game screens show the whole score sheet (two halves side by
 * side), the in-game header is compact, and rotating — even mid-throw with 3D dice — keeps the game.
 * Chromium emulation; real devices are checked separately.
 */
const SPLIT = [
  { width: 740, height: 360 },
  { width: 844, height: 390 },
  { width: 915, height: 412 },
  { width: 932, height: 430 },
  { width: 1024, height: 600 },
];

async function sheet(page: Page) {
  return page.evaluate(() => {
    const s = document.querySelector(".game-grid .scoreboard") as HTMLElement;
    const box = s.getBoundingClientRect();
    const rows = [...s.querySelectorAll("tr[data-category], tr.bonus-row, tr.total-row")].map((tr) => {
      const r = (tr.querySelector("th") as HTMLElement).getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, h: r.height };
    });
    const roll = document.querySelector(".roll-button")!.getBoundingClientRect();
    return {
      display: getComputedStyle(s.querySelector("table")!).display,
      halfHead: getComputedStyle(s.querySelector(".score-half-head")!).display,
      section: getComputedStyle(s.querySelector(".section-row")!).display,
      scrolls: s.scrollHeight - s.clientHeight,
      inside: rows.every((r) => r.top >= box.top - 1 && r.bottom <= box.bottom + 1),
      minRow: Math.min(...rows.slice(0, 12).map((r) => r.h)),
      rows: rows.length,
      sheetBottom: box.bottom,
      rollBottom: roll.bottom,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
}

test("가로: 점수판이 상단|하단 두 칸으로 놓여 12족보·보너스·총점이 스크롤 없이 보인다", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "휴대폰 배치");
  for (const mode of ["ai", "local"] as const) {
    await page.setViewportSize(SPLIT[1]);
    if (mode === "ai") await startAI(page, { first: "내가 먼저" });
    else await startLocal(page, { count: 2 });
    for (const size of SPLIT) {
      await page.setViewportSize(size);
      await page.waitForTimeout(150);
      const s = await sheet(page);
      const at = `${mode} ${size.width}×${size.height}`;
      expect(s.display, at).toBe("grid");
      expect(s.halfHead, at).not.toBe("none");
      expect(s.rows, at).toBe(14);
      expect(s.scrolls, `${at} 점수판 내부 스크롤 없음`).toBeLessThanOrEqual(1);
      expect(s.inside, `${at} 모든 행이 점수판 안`).toBe(true);
      expect(s.minRow, `${at} 행 높이`).toBeGreaterThanOrEqual(32);
      expect(s.sheetBottom, at).toBeLessThanOrEqual(size.height);
      expect(s.rollBottom, at).toBeLessThanOrEqual(size.height);
      expect(s.overflow, at).toBeLessThanOrEqual(0);
    }
  }
});

test("세로·좁은 가로·PC는 기존 한 줄 점수판을 유지한다", async ({ page }, testInfo) => {
  await dicePortrait(page); // MOBILE-3: checks the 주사위 크게 layout
  test.skip(testInfo.project.name !== "mobile", "휴대폰 배치");
  await page.setViewportSize({ width: 568, height: 320 });
  await startAI(page, { first: "내가 먼저" });
  for (const size of [{ width: 568, height: 320 }, { width: 667, height: 375 }, { width: 1180, height: 820 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    const s = await sheet(page);
    expect(s.display, `${size.width}`).toBe("table");
    expect(s.halfHead).toBe("none");
  }
  // Portrait uses the bottom sheet (MobileScoreSheet); the in-grid table keeps its one-column layout.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const portrait = await sheet(page);
  expect(portrait.display).toBe("table");
  expect(portrait.halfHead).toBe("none");
});

test("가로 게임 중 헤더: 상점·인벤토리·친구는 숨고 메뉴·설정·프로필은 남는다", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "휴대폰 배치");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("#shop");
  const header = page.locator(".shell-top");
  await expect(header.getByRole("button", { name: "인벤토리" })).toBeVisible();
  await startAI(page);
  await expect(header.getByRole("button", { name: "인벤토리" })).toBeHidden();
  await expect(header.getByRole("button", { name: "상점" })).toBeHidden();
  await expect(header.getByRole("button", { name: "설정" })).toBeVisible();
  const box = await header.boundingBox();
  expect(box!.height).toBe(44);
  expect(await header.evaluate((h) => getComputedStyle(h).backgroundColor)).toBe("rgb(255, 255, 255)");
  // Portrait game keeps the shortcuts.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(header.getByRole("button", { name: "인벤토리" })).toBeVisible();
});

test("회전: 3D 주사위가 구르는 중에 돌려도 같은 캔버스로 이어지고 경기·눈·굴림 수가 유지된다", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "휴대폰 회전");
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/favicon|net::/.test(m.text()) && errors.push(m.text()));
  await withMotion(page, "3d");
  await page.setViewportSize({ width: 390, height: 844 });
  await startAI(page, { first: "내가 먼저" });
  const canvases = () => page.evaluate(() => document.querySelectorAll(".game-board canvas").length);
  await page.locator(".roll-button").click();
  // Rotate while the dice are still in the air.
  await page.waitForTimeout(120);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(120);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(120);
  await page.setViewportSize({ width: 932, height: 430 });
  await expect(page.locator(".roll-button:enabled")).toBeVisible({ timeout: 15_000 });
  const marked = await page.evaluate(() => {
    const c = document.querySelector(".game-board canvas") as HTMLCanvasElement | null;
    if (c) c.dataset.probe = "same";
    return c ? { w: c.width, h: c.height } : null;
  });
  const dice = await page.locator("[aria-label='게임 보드'] button[aria-label^='주사위 ']").evaluateAll((d) => d.map((x) => x.getAttribute("aria-label")).join("|"));
  const rollsLabel = await page.locator(".roll-button").textContent();
  const count = await canvases();
  // Twenty rotations: same canvas node, canvas follows the tray size, no extra WebGL canvases, no errors.
  for (let i = 0; i < 20; i++) {
    await page.setViewportSize(i % 2 ? { width: 932, height: 430 } : { width: 430, height: 932 });
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(300);
  expect(await canvases()).toBe(count);
  const after = await page.evaluate(() => {
    const c = document.querySelector(".game-board canvas") as HTMLCanvasElement | null;
    return c ? { probe: c.dataset.probe ?? null, w: c.width, h: c.height } : null;
  });
  expect(marked, "3D 캔버스").not.toBeNull();
  expect(after?.probe).toBe("same");
  expect(after!.w).toBeGreaterThan(0);
  expect(await page.locator("[aria-label='게임 보드'] button[aria-label^='주사위 ']").evaluateAll((d) => d.map((x) => x.getAttribute("aria-label")).join("|"))).toBe(dice);
  expect(await page.locator(".roll-button").textContent()).toBe(rollsLabel);
  expect(errors).toEqual([]);
});

test("가로 2단 점수판: 하단 머리글도 상단과 같은 좌석 색으로 현재 차례를 표시한다", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "휴대폰 배치");
  await page.setViewportSize({ width: 844, height: 390 });
  await startAI(page, { first: "AI 먼저" });
  const colours = () =>
    page.evaluate(() => {
      const s = document.querySelector(".game-grid .scoreboard")!;
      const colour = (e: Element | null) => (e ? getComputedStyle(e).color : null);
      return { top: colour(s.querySelector("thead th.current .score-col-name")), bottom: colour(s.querySelector(".score-half-head td.current .score-col-name")) };
    });
  const c = await colours();
  expect(c.top).not.toBeNull();
  expect(c.bottom).toBe(c.top);
});

// OWNER NEXT-2 add-on (D-368): the recent-action line under the board ("AI · 보통 · 초이스 24점 기록")
// is not rendered in any mode; the sheet still shows the recorded score.
const starts = {
  "1인": async (page: Page) => { await page.goto("#solo"); await expect(page.locator(".roll-button")).toBeVisible(); },
  AI: (page: Page) => startAI(page, { first: "내가 먼저" }),
  로컬: (page: Page) => startLocal(page, { count: 2 }),
};
for (const [mode, start] of Object.entries(starts))
  test(`${mode}: 점수를 기록해도 보드 아래 최근 행동 줄이 렌더링되지 않는다`, async ({ page }) => {
    await start(page);
    await page.locator(".roll-button").click();
    await scoreCategory(page, "choice");
    await expect(page.locator('.game-grid [data-category="choice"] .fixed-score').first()).toBeAttached();
    await expect(page.locator(".game-feedback")).toHaveCount(0);
    await expect(page.getByText(/점 기록$/)).toHaveCount(0);
  });
