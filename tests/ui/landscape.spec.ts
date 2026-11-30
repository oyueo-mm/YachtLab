import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { devices, expect, test, type Page } from "@playwright/test";
import { startOnlineServer } from "../../server/online/server";
import { nick, scoreCategory, startAI, dicePortrait } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * MOBILE-LAND (D-249·D-250): phones in landscape show the board and the full score sheet side by side,
 * and rotating keeps the game (same mounted nodes, same dice, scores and round).
 */
const SIZES = [
  { width: 568, height: 320 },
  { width: 740, height: 360 },
  { width: 844, height: 390 },
  { width: 932, height: 430 },
];

async function snapshot(page: Page) {
  return page.evaluate(() => {
    const board = document.querySelector("[aria-label='게임 보드']")!;
    const sheet = document.querySelector(".game-grid > .scoreboard") as HTMLElement | null;
    const roll = document.querySelector(".roll-button")!.getBoundingClientRect();
    const b = board.getBoundingClientRect();
    const s = sheet?.getBoundingClientRect();
    return {
      probe: (board as HTMLElement).dataset.probe ?? null,
      dice: [...board.querySelectorAll("button[aria-label^='주사위 ']")].map((d) => (d as HTMLElement).getAttribute("aria-label")).join("|"),
      scores: [...document.querySelectorAll(".game-grid > .scoreboard tbody td")].map((td) => td.textContent?.trim()).join("|"),
      viewport: { w: innerWidth, h: innerHeight },
      scrollWidth: document.documentElement.scrollWidth,
      board: { x: b.x, right: b.right },
      roll: { top: roll.top, bottom: roll.bottom, height: roll.height },
      sheet: sheet && s ? { shown: getComputedStyle(sheet).display !== "none", x: s.x, right: s.right, top: s.top } : null,
      scoreButton: getComputedStyle(document.querySelector(".mobile-score-button")!).display,
    };
  });
}

test("가로 휴대폰: 보드와 점수판이 좌우로 놓이고 굴리기 버튼이 스크롤 없이 보인다", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "휴대폰 배치");
  await page.setViewportSize(SIZES[0]);
  await startAI(page, { first: "내가 먼저" });
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    const s = await snapshot(page);
    expect(s.scrollWidth, `${size.width}×${size.height} 가로 넘침`).toBeLessThanOrEqual(size.width);
    expect(s.sheet?.shown, "점수판 표시").toBe(true);
    expect(s.sheet!.x, "점수판이 보드 오른쪽").toBeGreaterThanOrEqual(s.board.right);
    expect(s.sheet!.right).toBeLessThanOrEqual(size.width);
    expect(s.scoreButton, "세로용 점수판 버튼 숨김").toBe("none");
    expect(s.roll.bottom, `${size.width}×${size.height} 굴리기 버튼이 화면 안`).toBeLessThanOrEqual(size.height);
    expect(s.roll.height).toBeGreaterThanOrEqual(44);
  }
});

test("가로 휴대폰: 하단 매칭 표시줄이 있으면 그만큼 보드를 줄여 굴리기 버튼을 가리지 않는다", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "휴대폰 배치");
  await page.setViewportSize({ width: 568, height: 320 });
  await startAI(page, { first: "내가 먼저" });
  // The quick-match bar sets this on <html> while it is shown (MOBILE match bar track).
  await page.evaluate(() => { document.documentElement.dataset.matchBar = "collapsed"; document.documentElement.style.setProperty("--match-bar-space", "62px"); });
  await page.waitForTimeout(100);
  const s = await snapshot(page);
  expect(s.roll.bottom).toBeLessThanOrEqual(320 - 62);
  expect(s.scrollWidth).toBeLessThanOrEqual(568);
});

test("회전: 진행 중인 경기·주사위·점수가 그대로이고 화면을 다시 만들지 않는다", async ({ page }, testInfo) => {
  await dicePortrait(page); // MOBILE-3: checks the 주사위 크게 layout
  test.skip(testInfo.project.name !== "mobile", "휴대폰 회전");
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await startAI(page, { first: "내가 먼저" });
  // Round 1 in portrait: roll and record through the bottom sheet.
  await page.locator(".roll-button").click();
  await scoreCategory(page);
  await expect(page.locator(".roll-button:enabled")).toBeVisible({ timeout: 20_000 });
  await page.locator(".roll-button").click();
  await expect(page.locator(".board-top b")).toHaveText("1");
  await page.locator("[aria-label='게임 보드']").evaluate((el) => ((el as HTMLElement).dataset.probe = "same-node"));
  const portrait = await snapshot(page);
  expect(portrait.dice.split("|")).toHaveLength(5);
  expect(portrait.scores).not.toBe("");

  // Rotate to landscape: same node, same dice and scores, sheet beside the board.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(200);
  const landscape = await snapshot(page);
  expect(landscape.probe).toBe("same-node");
  expect(landscape.dice).toBe(portrait.dice);
  expect(landscape.scores).toBe(portrait.scores);
  expect(landscape.sheet?.shown).toBe(true);
  await expect(page.locator(".board-top b")).toHaveText("1");

  // Record round 2 straight from the sheet in landscape, then rotate back.
  await scoreCategory(page);
  await expect(page.locator(".roll-button:enabled")).toBeVisible({ timeout: 20_000 });
  const scored = await snapshot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  const back = await snapshot(page);
  expect(back.probe).toBe("same-node");
  expect(back.scores).toBe(scored.scores);
  expect(back.sheet?.shown).toBe(false);
  expect(back.scoreButton).not.toBe("none");
  expect(back.scrollWidth).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});

test("온라인 1:1: 가로 휴대폰에서 보드·점수판이 좌우로 놓이고 회전해도 방과 경기가 이어진다", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "두 기기를 한 테스트에서 직접 만든다");
  test.setTimeout(120_000);
  const server = await startOnlineServer({ port: 0, dataDir: await mkdtemp(join(tmpdir(), "yachtlab-land-")), allowedOrigins: ["http://127.0.0.1:5173"], turnTimeoutMs: null });
  const entry = (room?: string) => `?online-server=${encodeURIComponent(server.url)}${room ? `&room=${room}` : ""}#online`;
  const make = async (phone: boolean) => (await browser.newContext({ storageState: returningVisitorState(), ...(phone ? devices["Pixel 7"] : { viewport: { width: 1280, height: 900 } }),
    baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" })).newPage();
  try {
    const a = await make(false);
    const b = await make(true);
    await a.goto(entry());
    const friend = a.getByRole("tab", { name: "친구 대전" });
    await expect(a.getByRole("button", { name: "방 만들기" }).or(friend)).toBeVisible();
    if (await friend.count()) await friend.click();
    await nick(a, "민수");
    await a.getByRole("button", { name: "방 만들기" }).click();
    await expect(a.getByRole("heading", { name: "대기실" })).toBeVisible();
    const code = (await a.getByLabel("초대 코드").textContent())!.trim();
    await b.goto(entry(code));
    await expect(b.getByText("민수 님의 방에 초대받았어요")).toBeVisible();
    await nick(b, "지민");
    await b.getByRole("button", { name: "입장하기" }).click();
    await expect(a.getByRole("list", { name: "참가자" })).toContainText("지민");
    await a.getByRole("button", { name: "게임 시작" }).click();
    await a.locator(".roll-button:enabled").click();
    await scoreCategory(a);
    // The phone's turn, in landscape.
    await b.setViewportSize({ width: 844, height: 390 });
    await expect(b.locator(".roll-button:not(.waiting):enabled")).toBeVisible({ timeout: 15_000 });
    const s = await b.evaluate(() => {
      const board = document.querySelector(".game-board")!.getBoundingClientRect();
      const sheet = document.querySelector(".game-grid > .scoreboard")!;
      const roll = document.querySelector(".roll-button")!.getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, boardRight: board.right, sheetX: sheet.getBoundingClientRect().x, sheet: getComputedStyle(sheet).display, rollBottom: roll.bottom };
    });
    expect(s.sw).toBeLessThanOrEqual(844);
    expect(s.sheet).not.toBe("none");
    expect(s.sheetX).toBeGreaterThanOrEqual(s.boardRight);
    expect(s.rollBottom).toBeLessThanOrEqual(390);
    await b.screenshot({ path: testInfo.outputPath("online-844x390.png") });
    await b.locator(".roll-button").click();
    await expect(b.locator(".board-top b")).toHaveText("1");
    // Rotate back mid-turn: still in the room, still this roll.
    await b.setViewportSize({ width: 412, height: 915 });
    await expect(b.locator(".board-top b")).toHaveText("1");
    await scoreCategory(b);
    await expect(b.locator(".roll-button.waiting")).toBeVisible();
    await expect(a.locator(".roll-button:not(.waiting):enabled")).toBeVisible({ timeout: 15_000 });
  } finally {
    await server.close();
  }
});
