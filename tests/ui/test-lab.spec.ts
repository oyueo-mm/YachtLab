import { returningVisitorState } from "./visitor";
import { expect, test, type BrowserContext, type FrameLocator, type Page } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";

/**
 * TEST-LAB-1: the 온라인 테스트 연구실 against the LOCAL lab Worker (wrangler dev with worker/wrangler.lab.toml — the same
 * isolated Worker that is deployed, nothing external). One browser page plays several seats of a real online match through the console:
 * every seat is the real app page in an iframe with its own storage and WebSocket.
 */
const KEY = "lab-test-key-0123456789-abcdefgh";
let worker: LocalWorker;
let context: BrowserContext | null = null;
test.beforeAll(async ({}, testInfo) => {
  if (testInfo.project.name === "mobile") return;
  test.setTimeout(120_000);
  worker = await startLocalWorker({ LAB_KEY: KEY, ALLOWED_ORIGINS: "http://127.0.0.1:5173", MAX_ROOMS: "6", DAILY_ROOM_LIMIT: "60", CREATE_PER_MINUTE: "100", JOIN_PER_MINUTE: "500" }, { config: "worker/wrangler.lab.toml" });
});
test.afterEach(async () => {
  await context?.close().catch(() => undefined);
  context = null;
});
test.afterAll(async () => {
  await worker?.stop();
});

const consoleUrl = () => `?online-server=${encodeURIComponent(worker.url)}#test-lab`;
async function openConsole(browser: import("@playwright/test").Browser, viewport = { width: 1280, height: 900 }, mobile = false) {
  context = await browser.newContext({ storageState: returningVisitorState(), viewport, isMobile: mobile, hasTouch: mobile, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(consoleUrl());
  await page.getByLabel("연구실 키").fill(KEY);
  await page.getByRole("button", { name: "연결", exact: true }).click();
  await expect(page.getByRole("radiogroup", { name: "참가자 수" })).toBeVisible();
  return page;
}
const seat = (page: Page, n: number): FrameLocator => page.frameLocator(`iframe[title="참가자 ${n} 화면"]`);
const pick = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^P${n}`) }).click();

/** My turn in this round: roll once, then record the first quick pick (or the first open category). */
async function playRound(f: FrameLocator) {
  const roll = f.locator(".roll-button");
  await expect(roll).toBeEnabled({ timeout: 20_000 });
  await roll.click();
  await expect(f.locator(".board-top b")).toHaveText("1");
  await expect(async () => {
    const quick = f.getByRole("group", { name: "추천 점수 바로 기록" }).getByRole("button").first();
    if (await quick.isVisible()) await quick.click();
    else if (await f.locator(".multi-scores .score-option").first().isVisible()) await f.locator(".multi-scores .score-option").first().click();
    else {
      await f.getByRole("button", { name: "점수판 열기" }).click();
      await f.locator(".mobile-quick-score .mobile-quick-score-button").first().click();
    }
    await expect(f.locator(".board-top b")).toHaveText("0", { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

test("연구실 키가 없거나 틀리면 막히고, 맞으면 설정 화면이 열린다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  context = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1280, height: 900 }, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(consoleUrl());
  await page.getByLabel("연구실 키").fill("wrong-key-wrong-key-wrong-key-0000");
  await page.getByRole("button", { name: "연결", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("키가 맞지 않아요");
  await page.getByLabel("연구실 키").fill(KEY);
  await page.getByRole("button", { name: "연결", exact: true }).click();
  await expect(page.getByRole("radiogroup", { name: "참가자 수" })).toBeVisible();
});

test("3인 동시 진행: 한 사람이 세 자리를 전환하며 실제 서버 대전을 끝까지 하고, 두 자리는 자동 진행으로 돌린다", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "직접 브라우저 컨텍스트를 만든다");
  test.setTimeout(240_000);
  const page = await openConsole(browser);
  await page.getByRole("radio", { name: "3명" }).click();
  await page.getByRole("radio", { name: "동시" }).click();
  await page.getByRole("button", { name: "방 만들고 시작" }).click();
  // every seat is a separate real page; the host's lobby is the real 대기실
  await expect(seat(page, 1).getByRole("heading", { name: "대기실" })).toBeVisible({ timeout: 20_000 });
  await expect(seat(page, 1).getByText("참가자 3 / 3명")).toBeVisible();
  await pick(page, 2);
  await seat(page, 2).getByRole("button", { name: "준비 완료" }).click();
  await pick(page, 3);
  await seat(page, 3).getByRole("button", { name: "준비 완료" }).click();
  await pick(page, 1);
  await seat(page, 1).getByRole("button", { name: /게임 시작/ }).click();
  for (const n of [1, 2, 3]) {
    await pick(page, n);
    await expect(seat(page, n).locator(".game-board .multi-seat")).toHaveCount(3);
  }
  // seats 2 and 3 play themselves (their own WebSocket clients); the host plays by hand
  await pick(page, 1);
  await page.getByRole("button", { name: "연구실 도구" }).click();
  await page.getByRole("button", { name: "나머지 모두 자동" }).click();
  await page.getByRole("button", { name: "연구실 도구" }).click();
  for (let round = 1; round <= 12; round++) {
    await playRound(seat(page, 1)).catch(async (e) => {
      console.log(JSON.stringify(await page.evaluate(() => (window as unknown as { __ylLabTrail: () => unknown[] }).__ylLabTrail().slice(-40)), null, 1));
      throw e;
    });
  }
  await expect(seat(page, 1).getByRole("list", { name: "최종 순위" })).toBeVisible({ timeout: 30_000 });
  await pick(page, 3);
  await expect(seat(page, 3).getByRole("list", { name: "최종 순위" })).toBeVisible();
});
