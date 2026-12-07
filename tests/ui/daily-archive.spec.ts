import { returningVisitorState } from "./visitor";
import { devices, expect, test, type BrowserContext } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { dayStart } from "../../src/daily/calendar";

/** DAILY-UX-5 PR4: 지난 도전 is its own screen; a past day replays and its puzzles open. */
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
    TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", RETENTION: "on", DAILY: "on", DAILY_SECRET: "ui-arch-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()),
  });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); idp?.close(); });

test("지난 도전 화면: 날짜별 다시 플레이·지난 퍼즐 진입, 나가기 복귀", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  const session = await fakeLogin(worker.url, idp, `archive-${testInfo.project.name}`, ORIGIN);
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 390, height: 800 } });
  await ctx.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session);
  contexts.push(ctx);
  const page = await ctx.newPage();
  await page.goto(`${ORIGIN}/YachtLab/?online-server=${encodeURIComponent(worker.url)}#daily`);
  await page.getByRole("button", { name: "지난 도전" }).click({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "지난 도전" })).toBeVisible();
  const rows = page.locator(".daily-archive li");
  expect(await rows.count()).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await rows.first().getByRole("button", { name: "퍼즐" }).click();
  await expect(page.locator(".daily-puzzle-card")).toBeVisible();
  await page.getByRole("button", { name: /돌아가기|뒤로|나가기|오늘의 요트로/ }).first().click();
  await page.getByRole("button", { name: "지난 도전" }).click();
  await rows.first().getByRole("button", { name: "다시 플레이" }).click();
  await expect(page.locator(".solo-summary")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "나가기" }).click();
});
