import { expect, test, type Page } from "@playwright/test";
import { SEEDS, fixSeed, openSettings, startAI, startLocal } from "./helpers";

/**
 * MOBILE-3 (D-506~D-509): the default phone portrait game screen ("점수판 함께", src/ui/portrait.css).
 * The whole sheet (12 categories, bonus, totals) and the board are on the first screen, a score is one tap
 * on its cell, and the roll button sits at the bottom and does not move between rolls and turns.
 * Chromium emulation only; real devices are checked separately.
 */
const PHONES = [
  { width: 320, height: 568 },
  { width: 360, height: 740 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
  { width: 430, height: 932 },
];

async function layout(page: Page) {
  return page.evaluate(() => {
    const sheet = document.querySelector(".game-grid .scoreboard") as HTMLElement;
    const rows = [...sheet.querySelectorAll("tr[data-category], tr.bonus-row, tr.total-row")].map((tr) => (tr.querySelector("th") as HTMLElement).getBoundingClientRect());
    const roll = document.querySelector(".roll-button")!.getBoundingClientRect();
    const board = document.querySelector(".game-board")!.getBoundingClientRect();
    return {
      vh: innerHeight,
      rows: rows.length,
      rowsOnScreen: rows.filter((r) => r.top >= 0 && r.bottom <= innerHeight + 1).length,
      minRow: Math.min(...rows.slice(0, 12).map((r) => r.height)),
      sheetBottom: sheet.getBoundingClientRect().bottom,
      boardTop: board.top,
      roll: { top: Math.round(roll.top), bottom: Math.round(roll.bottom), height: roll.height },
      overflow: document.documentElement.scrollWidth - innerWidth,
      scoreButton: !!document.querySelector(".mobile-score-button") && getComputedStyle(document.querySelector(".mobile-score-button")!).display !== "none",
    };
  });
}

for (const size of PHONES)
  test(`세로 ${size.width}×${size.height} AI 대전: 점수판 전체와 굴리기 버튼이 첫 화면에, 굴린 뒤에도 버튼 위치 고정`, async ({ page }) => {
    await page.setViewportSize(size);
    await startAI(page, { first: "내가 먼저" });
    const before = await layout(page);
    expect(before.rows).toBe(14); // 12 categories + upper bonus + total
    expect(before.rowsOnScreen).toBe(14);
    expect(before.minRow).toBeGreaterThanOrEqual(30);
    expect(before.sheetBottom).toBeLessThanOrEqual(before.boardTop);
    expect(before.roll.bottom).toBeLessThanOrEqual(before.vh);
    expect(before.roll.height).toBeGreaterThanOrEqual(44);
    expect(before.overflow).toBe(0);
    expect(before.scoreButton).toBe(false);
    await page.getByRole("button", { name: "주사위 굴리기" }).click();
    await expect(page.getByRole("group", { name: "추천 점수 바로 기록" })).toHaveCount(0); // BOARD-SPACE-3: the strip is gone
    const after = await layout(page);
    expect(after.roll.top).toBe(before.roll.top);
    expect(after.rowsOnScreen).toBe(14);
  });

test("세로 AI 대전: 점수판 칸을 한 번 누르면 바로 기록되고 차례가 넘어간다(확정 단계 없음), 상대 칸은 누를 수 없다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixSeed(page, 20);
  await startAI(page, { first: "내가 먼저" });
  const before = await layout(page);
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  const row = page.locator(".game-grid .scoreboard tr[data-category='choice']");
  // only my column offers a score; the AI column has none
  await expect(row.locator(".score-option")).toHaveCount(1);
  await row.locator(".score-option").click();
  await expect(row.locator(".score-option")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".roll-button")).toBeDisabled();
  // the AI's turn does not move the roll button either
  expect((await layout(page)).roll.top).toBe(before.roll.top);
});

test("세로 로컬 2인: 두 사람 열이 모두 보이고 현재 차례만 기록, 도구 줄은 보드 아래 첫 화면 안", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startLocal(page, { count: 2, names: ["가람", "나래"] });
  const sheet = page.locator(".game-grid .scoreboard");
  await expect(sheet.locator("thead")).toContainText("가람");
  await expect(sheet.locator("thead")).toContainText("나래");
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await expect(sheet.locator("tr[data-category='choice'] .score-option")).toHaveCount(1);
  await sheet.locator("tr[data-category='choice'] .score-option").click();
  await expect(page.locator(".board-top")).toContainText("나래");
  const { tools, roll, vh } = await page.evaluate(() => ({
    tools: document.querySelector(".multi-local-game > .game-tools")!.getBoundingClientRect().toJSON(),
    roll: document.querySelector(".roll-button")!.getBoundingClientRect().toJSON(),
    vh: innerHeight,
  }));
  expect(tools.top).toBeGreaterThan(roll.bottom);
  expect(tools.bottom).toBeLessThanOrEqual(vh + 1);
});

test("세로 1인 플레이: 현재 점수·개인 최고 한 줄, 점수판 전체, 라운드는 보드 윗줄", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("#solo");
  await expect(page.locator(".solo-summary")).toBeVisible();
  await expect(page.locator(".board-top")).toContainText("라운드 1/12");
  const box = await page.locator(".solo-summary").boundingBox();
  expect(box!.height).toBeLessThanOrEqual(44);
  const l = await layout(page);
  expect(l.rowsOnScreen).toBe(14);
  expect(l.roll.bottom).toBeLessThanOrEqual(l.vh);
});

test("세로 배치 설정: 경기 중 '주사위 크게'로 바꾸면 이전 배치(점수 기록 버튼)로, 경기는 그대로", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixSeed(page, 20);
  await startAI(page, { first: "내가 먼저" });
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  // distinct labels: a second (2.5D) copy of the dice can be in the board for a moment while the 3D tray settles
  const diceLabels = () => page.evaluate(() => [...new Set([...document.querySelectorAll(".game-board [aria-label^='주사위 ']")].map((e) => e.getAttribute("aria-label")))].sort());
  const dice = await diceLabels();
  expect(dice.length).toBeGreaterThan(0);
  await openSettings(page, "게임");
  await page.getByRole("radiogroup", { name: "세로 화면 배치" }).getByText("주사위 크게", { exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "점수판 열기" })).toBeVisible();
  await expect(page.locator(".page-play .game-grid > .scoreboard")).toBeHidden();
  await expect.poll(diceLabels).toEqual(dice); // the tray re-mounts for the other layout
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("yachtlab.settings.v1")!).portraitLayout)).toBe("dice");
});

test("이전 설정값(기본·컴팩트)은 새 기본 배치로 읽힌다", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ portraitLayout: "compact" })));
  await page.goto("#home");
  expect(await page.evaluate(() => document.documentElement.dataset.portraitLayout)).toBe("sheet");
});

test("세로 → 가로 회전: 경기가 유지되고 가로 분할 점수판으로, 다시 세로로 돌아와도 점수판 전체가 보인다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startAI(page, { first: "내가 먼저" });
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await expect(page.locator(".board-top b")).toHaveText("1");
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator(".board-top b")).toHaveText("1");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".board-top b")).toHaveText("1");
  expect((await layout(page)).rowsOnScreen).toBe(14);
});

test("태블릿 세로(768×1024)는 이 배치를 쓰지 않는다(기존 PC·태블릿 배치 유지)", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await startAI(page, { first: "내가 먼저" });
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".game-grid")!).display)).not.toBe("flex");
});

test("세로: 요트가 나오면 점수판의 요트 칸이 바로 강조되고 자동 기록은 하지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixSeed(page, SEEDS.yacht);
  await startAI(page, { first: "내가 먼저" });
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  const row = page.locator(".game-grid > .scoreboard tr[data-category='yacht']");
  await expect(row).toHaveClass(/yacht-ready/);
  await expect(row.locator("th")).toBeInViewport(); // the row is display: contents in the split sheet
  await expect(page.locator(".game-grid > .scoreboard .fixed-score")).toHaveCount(0);
});

test("짧은 화면(375×667): 내 차례·AI 차례(2.5D 주사위 줄이 잠깐 함께 보일 때 포함) 내내 굴리기 버튼 위치 고정", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(() => localStorage.setItem("yachtlab.first-score.v1", "recorded"));
  await startAI(page, { first: "내가 먼저" });
  const top = () => page.evaluate(() => Math.round(document.querySelector(".roll-button")!.getBoundingClientRect().top + scrollY));
  const seen = new Set([await top()]);
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  for (let i = 0; i < 10; i++) { seen.add(await top()); await page.waitForTimeout(100); }
  await page.locator(".game-grid .scoreboard .score-option").first().click();
  for (let i = 0; i < 40; i++) { seen.add(await top()); await page.waitForTimeout(100); }
  expect([...seen]).toHaveLength(1);
  expect((await layout(page)).roll.bottom).toBeLessThanOrEqual(667);
});

test("AI 차례: 굴리기 버튼이 상태를 보여 주고(생각·굴림·기록) 잠기며 크기·위치가 같고, 내 차례에 문구가 복원된다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await fixSeed(page, 20);
  await startAI(page, { first: "내가 먼저" });
  const roll = page.locator(".roll-button");
  const box0 = await roll.boundingBox();
  await expect(roll).toContainText("주사위 굴리기");
  await expect(roll).toContainText("회 남음");
  await roll.click();
  await page.locator(".game-grid .scoreboard tr[data-category='choice'] .score-option").click();
  await expect(roll).toContainText(/AI (생각 중…|굴리는 중…|점수 기록 중)/);
  await expect(roll).toBeDisabled();
  await expect(roll).not.toContainText("회 남음");
  await expect(page.getByText("AI가 계산하고 있습니다")).toHaveCount(0);
  const box1 = await roll.boundingBox();
  expect(box1!.y).toBeCloseTo(box0!.y, 0);
  expect(box1!.width).toBeCloseTo(box0!.width, 0);
  expect(box1!.height).toBeCloseTo(box0!.height, 0);
  await expect(roll).toContainText("주사위 굴리기", { timeout: 20000 });
  await expect(roll).toContainText("3회 남음");
});
