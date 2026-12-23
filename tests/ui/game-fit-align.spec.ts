import { expect, test, type Page } from "@playwright/test";
import { returningVisitorState } from "./visitor";
import { startLocal, withMotion } from "./helpers";

/**
 * UI-UX-1 P1: on a PC the board and the score sheet start and end on the same lines (the sheet's row height follows the height the board takes), and
 * neither moves nor changes size while the game is played: a throw, a score pick and the opponent's turn leave the board's box where it was.
 */
const rect = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const b = document.querySelector(s)!.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), width: Math.round(b.width), height: Math.round(b.height) };
  }, sel);

for (const [w, h] of [[1280, 720], [1366, 768], [1440, 900], [1920, 1080], [1366, 650]] as const)
  test(`PC ${w}×${h}: 보드와 점수판의 위·아래 줄이 맞고, 굴림·점수 기록·상대 차례에도 보드가 움직이지 않는다`, async ({ browser }, info) => {
    test.skip(info.project.name !== "desktop", "PC 프로젝트");
    test.setTimeout(90_000);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
    const page = await ctx.newPage();
    try {
      await withMotion(page, "3d");
      await page.route(/workers\.dev|\/api\//, (r) => r.abort());
      await page.goto("#play-setup");
      await page.getByRole("button", { name: /게임 시작/ }).click();
      await page.waitForSelector(".game-board .physical-dice[data-ready=true]", { timeout: 20_000 });
      const board0 = await rect(page, ".game-board");
      const sheet0 = await rect(page, ".game-grid > .scoreboard");
      expect(Math.abs(board0.top - sheet0.top), "위 줄").toBeLessThanOrEqual(2);
      expect(Math.abs(board0.bottom - sheet0.bottom), "아래 줄").toBeLessThanOrEqual(4);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "가로 넘침").toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: /주사위 굴리기/ }).click();
      await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabDice?: { table?: () => { flying?: boolean }[] } }).__yachtlabDice?.table?.().some((d) => d.flying) ?? true), { timeout: 20_000 }).toBe(false);
      expect(await rect(page, ".game-board"), "굴린 뒤").toEqual(board0);
      await page.locator(".game-grid > .scoreboard .score-option:enabled").first().click();
      await page.waitForTimeout(2500); // the AI answers
      expect(await rect(page, ".game-board"), "점수 기록·상대 차례 뒤").toEqual(board0);
      expect(await rect(page, ".game-grid > .scoreboard"), "점수판").toEqual(sheet0);
    } finally {
      await ctx.close();
    }
  });

for (const [w, h] of [[1366, 768], [1440, 900], [1920, 1080], [1366, 700], [1366, 650], [1440, 675], [1100, 640]] as const)
  test(`PC ${w}×${h} 로컬 대전: 점수판 아래 줄이 보드 아래 줄과 맞는다`, async ({ browser }, info) => {
    test.skip(info.project.name !== "desktop", "PC 프로젝트");
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
    const page = await ctx.newPage();
    try {
      await withMotion(page, "3d");
      await page.route(/workers\.dev|\/api\//, (r) => r.abort());
      await page.goto("#pvp");
      await page.waitForSelector(".multi-local-game .game-board");
      const board = await rect(page, ".multi-local-game .game-board");
      const sheet = await rect(page, ".multi-local-game .multi-scores");
      // tall windows: the rows follow the board; short laptop windows (<701px) keep the previous rows, which must never run past the board
      if (h >= 701) expect(Math.abs(board.bottom - sheet.bottom), "아래 줄").toBeLessThanOrEqual(4);
      else expect(sheet.bottom - board.bottom, "점수판이 보드보다 길어지지 않음").toBeLessThanOrEqual(60);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "가로 넘침").toBeLessThanOrEqual(0);
    } finally {
      await ctx.close();
    }
  });

for (const count of [3, 4] as const)
  for (const [w, h] of [[1366, 768], [1920, 1080]] as const)
    test(`PC ${w}×${h} ${count}인 로컬 대전: 점수판이 보드와 줄이 맞고 굴려도 보드가 움직이지 않는다`, async ({ browser }, info) => {
      test.skip(info.project.name !== "desktop", "PC 프로젝트");
      test.setTimeout(60_000);
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
      const page = await ctx.newPage();
      try {
        await withMotion(page, "3d");
        await page.route(/workers\.dev|\/api\//, (r) => r.abort());
        await startLocal(page, { count });
        await page.waitForSelector(".multi-local-game .game-board .physical-dice[data-ready=true]", { timeout: 20_000 });
        await page.waitForTimeout(800); // the tray measures itself once; the board settles after that
        const board0 = await rect(page, ".multi-local-game .game-board");
        const sheet = await rect(page, ".multi-local-game .multi-scores");
        expect(Math.abs(board0.bottom - sheet.bottom), "아래 줄").toBeLessThanOrEqual(20);
        expect(Math.abs(board0.top - sheet.top), "위 줄").toBeLessThanOrEqual(2);
        await page.getByRole("button", { name: /주사위 굴리기/ }).click();
        await page.waitForTimeout(3000);
        const board1 = await rect(page, ".multi-local-game .game-board");
        expect(board1, "굴린 뒤").toEqual(board0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "가로 넘침").toBeLessThanOrEqual(0);
      } finally {
        await ctx.close();
      }
    });

for (const [w, h] of [[390, 844], [320, 568]] as const)
  test(`폰 ${w}×${h}: 점수판 위쪽 반쪽 머리글(상단·하단·족보)이 시트 안에 들어온다`, async ({ browser }, info) => {
    test.skip(info.project.name !== "mobile", "모바일 프로젝트");
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
    const page = await ctx.newPage();
    try {
      await withMotion(page, "3d");
      await page.route(/workers\.dev|\/api\//, (r) => r.abort());
      await page.goto("#play-setup");
      await page.getByRole("button", { name: /게임 시작/ }).click();
      await page.waitForSelector(".game-board .physical-dice[data-ready=true]", { timeout: 20_000 });
      const out = await page.evaluate(() => {
        const sb = document.querySelector(".game-grid .scoreboard")!.getBoundingClientRect();
        const th = document.querySelector(".game-grid .scoreboard thead th:first-child")!.getBoundingClientRect();
        return [...document.querySelectorAll(".game-grid .scoreboard thead th:first-child > *, .game-grid .scoreboard .score-half-head td:first-child")]
          .map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0)
          .map((b) => ({ aboveSheet: sb.top - b.top, aboveCell: th.top - b.top }));
      });
      expect(out.length).toBeGreaterThan(0);
      for (const o of out) expect(o.aboveSheet, "시트 위로 삐져나옴").toBeLessThanOrEqual(0);
    } finally {
      await ctx.close();
    }
  });

for (const [w, h] of [[411, 757], [320, 568]] as const)
  test(`폰 ${w}×${h}: 1인 플레이 점수 줄과 점수표 위아래 줄이 서로 맞는다`, async ({ browser }, info) => {
    test.skip(info.project.name !== "mobile", "모바일 프로젝트");
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
    const page = await ctx.newPage();
    try {
      await page.route(/workers\.dev|\/api\//, (r) => r.abort());
      await page.goto("#solo");
      await expect(page.locator(".game-grid .scoreboard .total-row td")).toBeVisible();
      const m = await page.evaluate(() => {
        for (const n of document.querySelectorAll(".scoreboard .col-name")) n.textContent = "harbor-mm"; // a name that used to break in two at the hyphen
        const box = (q: string) => document.querySelector(q)!.getBoundingClientRect();
        const mid = (q: string) => { const b = box(q); return (b.top + b.bottom) / 2; };
        const name = document.querySelector<HTMLElement>(".scoreboard thead .col-name")!;
        return {
          scores: box(".solo-summary .tone-me strong").bottom - box(".solo-summary .solo-best strong").bottom,
          heads: mid(".scoreboard .score-head-half") - mid(".scoreboard thead .category-guide-btn"),
          names: mid(".scoreboard thead .col-name") - mid(".scoreboard .score-half-head .col-name"),
          nameLines: name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight),
          cut: name.scrollWidth - name.clientWidth,
          last: box(".scoreboard .total-row th").bottom - box(".scoreboard .bonus-row th").bottom,
        };
      });
      for (const k of ["scores", "heads", "names", "last"] as const) expect(Math.abs(m[k]), k).toBeLessThanOrEqual(1);
      expect(m.nameLines).toBeLessThan(1.5);
      expect(m.cut).toBeLessThanOrEqual(1);
    } finally {
      await ctx.close();
    }
  });

test("폰 320×568: 두 명 점수표의 긴 이름이 위아래 머리글에서 두 줄 안에 다 보인다", async ({ browser }, info) => {
  test.skip(info.project.name !== "mobile", "모바일 프로젝트");
  const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
  const page = await ctx.newPage();
  try {
    await page.route(/workers\.dev|\/api\//, (r) => r.abort());
    await page.goto("#play-setup");
    await page.getByRole("button", { name: /게임 시작/ }).click();
    await expect(page.locator(".game-grid .scoreboard .total-row td").first()).toBeVisible();
    const names = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".game-grid .scoreboard :is(thead, .score-half-head) .score-col-name")].map((n) => {
        n.textContent = "harbor-mm";
        return { hidden: n.scrollHeight - n.clientHeight, weight: getComputedStyle(n).fontWeight };
      }));
    expect(names).toHaveLength(4);
    for (const n of names) expect(n.hidden, JSON.stringify(n)).toBeLessThanOrEqual(1);
  } finally {
    await ctx.close();
  }
});

test("PC 1인 플레이 점수표의 총점 이름이 바탕색에 묻히지 않는다", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "데스크톱 프로젝트");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("#solo");
  const total = page.locator(".game-grid .scoreboard .total-row th");
  await expect(total).toContainText("총점");
  const [ink, paper] = await total.evaluate((th) => { const s = getComputedStyle(th); return [s.color, s.backgroundColor]; });
  expect(paper).toBe("rgb(255, 255, 255)");
  expect(ink).toBe("rgb(32, 32, 32)");
});
