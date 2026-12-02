import { returningVisitorState } from "./visitor";
import { devices, expect, test, type BrowserContext } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { dayStart } from "../../src/daily/calendar";
import { mkdirSync, writeFileSync } from "node:fs";

/**
 * PUZZLE-UX-2 measurement (not a regression test): with PUZZLE_SHOT=<dir> it captures the puzzle screens at 320–430 px
 * and writes document heights to <dir>/<tag>-metrics.json. PUZZLE_TAG is "before" or "after". Emulated headless Chromium only.
 */
const OUT = process.env.PUZZLE_SHOT;
const TAG = process.env.PUZZLE_TAG ?? "after";
const ORIGIN = "http://127.0.0.1:5173";
const DATE = "2026-12-04";
test.skip(!OUT, "set PUZZLE_SHOT to capture");
let worker: LocalWorker;
let idp: FakeIdp;
const contexts: BrowserContext[] = [];
test.beforeAll(async () => {
  test.setTimeout(150_000);
  idp = await startFakeIdp();
  worker = await startLocalWorker({
    ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/",
    TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", RETENTION: "on", DAILY: "on", DAILY_SECRET: "ui-reward-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()),
  });
});
test.afterAll(async () => { await Promise.all(contexts.map((c) => c.close().catch(() => undefined))); await worker?.stop(); idp?.close(); });

const metrics: Record<string, unknown> = {};
for (const width of [320, 360, 390, 430]) {
  test(`퍼즐 화면 측정 ${width}`, async ({ browser }, testInfo) => {
    test.setTimeout(150_000);
    mkdirSync(OUT!, { recursive: true });
    const session = await fakeLogin(worker.url, idp, `shot-${TAG}-${width}`, ORIGIN);
    const ctx = await browser.newContext({ storageState: returningVisitorState(), ...devices["Pixel 7"], viewport: { width, height: 800 }, reducedMotion: "reduce" });
    await ctx.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session);
    contexts.push(ctx);
    const page = await ctx.newPage();
    await page.goto(`?online-server=${encodeURIComponent(worker.url)}#daily`);
    await page.getByRole("button", { name: "퍼즐 풀기" }).click();
    await page.locator(".daily-puzzle-card").waitFor();
    const m: Record<string, number> = {};
    const measure = async (name: string) => {
      await page.waitForTimeout(300);
      m[name] = await page.evaluate(() => document.documentElement.scrollHeight);
      m[name + "_content"] = await page.evaluate(() => { const r = document.querySelector(".daily-puzzles")!.getBoundingClientRect(); return Math.round(r.bottom + scrollY); });
      m[name + "_x"] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await page.screenshot({ path: `${OUT}/${TAG}-${name}-${width}.png`, fullPage: true });
    };
    const levels = page.locator('[role="tablist"] [role="tab"]');
    const n = await levels.count();
    for (let i = 0; i < n; i++) { await levels.nth(i).click(); await measure(`idle-lv${i + 1}`); }
    await levels.nth(1).click();
    await page.locator(".die-button").nth(0).click();
    await page.locator(".die-button").nth(2).click();
    await page.screenshot({ path: `${OUT}/${TAG}-held-lv2-${width}.png`, fullPage: false });
    await levels.nth(0).click();
    await levels.nth(1).click();
    await levels.nth(0).click();
    const card = page.locator(".daily-puzzle-card");
    const choice = card.locator(".daily-choices button").first();
    if (await choice.count()) await choice.click(); else await card.locator(".score-option").first().click();
    await card.getByRole("region", { name: /결과와 해설|결과/ }).waitFor();
    await measure("result-lv1");
    await levels.nth(1).click();
    await card.locator(".score-option").first().click();
    await card.getByRole("region", { name: /결과와 해설/ }).waitFor();
    const dialog = page.getByRole("dialog");
    if (await dialog.count()) await dialog.getByRole("button", { name: "계속하기" }).click();
    await measure("result-lv2");
    metrics[width] = m;
    writeFileSync(`${OUT}/${TAG}-metrics-${width}.json`, JSON.stringify(m, null, 2));
    expect(true).toBe(true);
  });
}

for (const width of [320, 390, 430]) {
  test(`정답 팝업 화면 ${width}`, async ({ browser }) => {
    test.skip(TAG !== "after", "popup exists only after PR 2");
    test.setTimeout(150_000);
    mkdirSync(OUT!, { recursive: true });
    const session = await fakeLogin(worker.url, idp, `shot-popup-${width}`, ORIGIN);
    const ctx = await browser.newContext({ storageState: returningVisitorState(), ...devices["Pixel 7"], viewport: { width, height: 800 }, reducedMotion: "reduce" });
    await ctx.addInitScript((x) => localStorage.setItem("yachtlab.session.v1", x), session);
    contexts.push(ctx);
    const page = await ctx.newPage();
    await page.goto(`?online-server=${encodeURIComponent(worker.url)}#daily`);
    await page.getByRole("button", { name: "퍼즐 풀기" }).click();
    const card = page.locator(".daily-puzzle-card");
    await card.waitFor();
    let calls = 0;
    await page.route("**/api/daily/puzzles/answer", async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      calls += 1;
      if (calls === 1) body.reward = null; else if (calls === 2) body.reward = { coins: 10, allClear: 30 };
      await route.fulfill({ response: res, json: body });
    });
    await card.locator(".daily-choices button", { hasText: "8.3%" }).click();
    await page.getByRole("dialog").waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/popup-unconfirmed-${width}.png` });
    await page.getByRole("button", { name: "지급 다시 확인" }).click();
    await page.getByRole("dialog", { name: /전체 클리어/ }).waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/popup-allclear-${width}.png` });
  });
}
