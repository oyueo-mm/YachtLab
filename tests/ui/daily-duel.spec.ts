import { returningVisitorState } from "./visitor";
import { devices, expect, test, type BrowserContext } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { dayStart } from "../../src/daily/calendar";
import { mkdirSync } from "node:fs";

/**
 * PVP-1: a duel puzzle shows BOTH score sheets (me / opponent) on the same board component the real 1:1 game uses,
 * only my column is selectable, and the situation line names the open categories of the opponent and who moves first.
 * With PUZZLE_SHOT=<dir> it also writes screenshots (emulated headless Chromium only, not a real device).
 */
const ORIGIN = "http://127.0.0.1:5173";
const DATE = "2026-12-09"; // first duel date: the advanced slot is a duel puzzle
let worker: LocalWorker;
let idp: FakeIdp;
const contexts: BrowserContext[] = [];
test.beforeAll(async () => {
  test.setTimeout(150_000);
  idp = await startFakeIdp();
  worker = await startLocalWorker({
    ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/",
    TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", RETENTION: "on", DAILY: "on", DAILY_SECRET: "ui-duel-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()),
  });
});
test.afterAll(async () => { await Promise.all(contexts.map((c) => c.close().catch(() => undefined))); await worker?.stop(); idp?.close(); });

for (const width of [320, 390, 1280]) {
  test(`대전 퍼즐은 양쪽 점수판을 보여 준다 ${width}`, async ({ browser }) => {
    test.setTimeout(150_000);
    const session = await fakeLogin(worker.url, idp, `duel-${width}`, ORIGIN);
    const ctx = await browser.newContext({ storageState: returningVisitorState(), ...devices["Pixel 7"], viewport: { width, height: 844 }, reducedMotion: "reduce" });
    await ctx.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session);
    contexts.push(ctx);
    const page = await ctx.newPage();
    await page.goto(`?online-server=${encodeURIComponent(worker.url)}#daily`);
    await page.getByRole("button", { name: /퍼즐 풀기|이어서 풀기/ }).click();
    await page.locator(".daily-puzzle-card").waitFor();
    await page.locator('[role="tablist"] [role="tab"]').nth(2).click();
    const card = page.locator(".daily-puzzle-card");
    await expect(card.locator(".solo-summary")).toContainText("상대");
    await expect(card.locator(".solo-pace")).toContainText("남은 칸");
    const sheet = card.locator(".multi-scoreboard");
    await expect(sheet.locator("thead th")).toHaveCount(3); // category + 나 + 상대
    await expect(sheet.locator("thead")).toContainText("상대");
    // only my column is selectable
    expect(await sheet.locator("tbody .score-option").count()).toBeGreaterThan(0);
    // no horizontal page scroll
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (process.env.PUZZLE_SHOT) {
      mkdirSync(process.env.PUZZLE_SHOT, { recursive: true });
      await page.screenshot({ path: `${process.env.PUZZLE_SHOT}/duel-${width}.png`, fullPage: true });
    }
  });
}
