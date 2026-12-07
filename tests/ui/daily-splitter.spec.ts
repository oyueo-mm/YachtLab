import { returningVisitorState } from "./visitor";
import { devices, expect, test, type Browser, type BrowserContext } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { dayStart } from "../../src/daily/calendar";

/**
 * DAILY-UX-5 splitter on the daily screens (shares BoardSplitter with the real game). Harness copied from daily-reward.spec.ts. Original: DAILY-REWARD-1 UI (headless Chromium emulation, not a real device): the puzzle home card and puzzle screen show the
 * per-level coins and the all-clear progress, an answer shows the verdict, my value vs the best, the recommended action,
 * the top 3 (full list folded) and the next-level button; the layout does not overflow on phones.
 * Worker: ECONOMY + RETENTION on so the reward amounts are shown.
 */
let worker: LocalWorker;
let idp: FakeIdp;
const ORIGIN = "http://127.0.0.1:5173";
const DATE = "2026-12-04";
const contexts: BrowserContext[] = [];
test.beforeAll(async () => {
  test.setTimeout(150_000);
  idp = await startFakeIdp();
  worker = await startLocalWorker({
    ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/",
    TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", RETENTION: "on", DAILY: "on", DAILY_SECRET: "ui-reward-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()),
  });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); idp?.close(); });
const at = (hash: string) => `?online-server=${encodeURIComponent(worker.url)}#${hash}`;

async function visitor(browser: Browser, session: string, width?: number) {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), ...(width ? { ...devices["Pixel 7"], viewport: { width, height: 800 } } : { viewport: { width: 1280, height: 900 } }) });
  await ctx.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session);
  contexts.push(ctx);
  return ctx.newPage();
}
const overflow = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);


const sheetW = (page: import("@playwright/test").Page) => page.evaluate(() => Math.round(document.querySelector(".ui1-sheet")!.getBoundingClientRect().width));
const faces = (page: import("@playwright/test").Page) => page.locator(".daily-puzzle-card .dice-row .die-button, .daily-puzzle-card .die-hit").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));

/** The board / score sheet splitter works on the puzzle and the challenge exactly as in a game: drag, saved size restored after a reload, double click resets; dice and state untouched. */
test("퍼즐·도전: 보드판·족보판 스플리터 드래그·저장·복원·초기화, 주사위 값 유지", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "the browser context is made here");
  test.setTimeout(120_000);
  const session = await fakeLogin(worker.url, idp, `split-${testInfo.project.name}`, ORIGIN);
  const page = await visitor(browser, session);
  await page.goto(at("daily"));
  await page.getByRole("button", { name: "퍼즐 풀기" }).click();
  for (const level of [/쉬움/, /보통/, /어려움/]) {
    await page.getByRole("tab", { name: level }).click();
    if (await page.locator(".daily-puzzle-card .game-board").count()) break;
  }
  const sep = page.getByRole("separator");
  await expect(sep).toBeVisible();
  const w0 = await sheetW(page);
  const dice0 = await faces(page);
  const box = (await sep.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => sheetW(page)).toBeGreaterThan(w0 + 60);
  const w1 = await sheetW(page);
  expect(await page.evaluate(() => localStorage.getItem("yachtlab.board-split.v1"))).toContain("desktop");
  expect(await faces(page)).toEqual(dice0); // resizing never touches the dice
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  await page.reload();
  await page.getByRole("button", { name: "퍼즐 풀기" }).click();
  for (const level of [/쉬움/, /보통/, /어려움/]) {
    await page.getByRole("tab", { name: level }).click();
    if (await page.locator(".daily-puzzle-card .game-board").count()) break;
  }
  await expect.poll(() => sheetW(page)).toBeGreaterThan(w1 - 6); // the saved size is back
  await page.getByRole("separator").dblclick();
  await expect.poll(() => sheetW(page)).toBeLessThan(w1 - 60); // back to the default layout
});
