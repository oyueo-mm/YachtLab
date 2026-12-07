import { returningVisitorState } from "./visitor";
import { expect, test, type BrowserContext } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { dayStart } from "../../src/daily/calendar";

/** DAILY-UX-5 PR2: the profile shows 오늘의 요트 stats (best score by default, details behind 자세히); the daily main screen no longer needs them. */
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
    TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", RETENTION: "on", DAILY: "on", DAILY_SECRET: "ui-profile-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()),
  });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); idp?.close(); });

test("프로필: 오늘의 요트 기록 — 기본은 개인 최고, 자세히에서 나머지", async ({ browser }) => {
  test.setTimeout(90_000);
  const session = await fakeLogin(worker.url, idp, "profile-daily", ORIGIN);
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 390, height: 800 } });
  await ctx.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session);
  contexts.push(ctx);
  const page = await ctx.newPage();
  await page.goto(`${ORIGIN}/YachtLab/?online-server=${encodeURIComponent(worker.url)}#profile`);
  const section = page.getByRole("region", { name: "오늘의 요트" });
  await expect(section).toBeVisible({ timeout: 20_000 });
  await expect(section.getByText("개인 최고")).toBeVisible();
  await expect(section.getByText("연속 참여")).toHaveCount(0);
  await section.getByRole("button", { name: /자세히/ }).click();
  for (const label of ["참여", "평균", "연속 참여", "퍼즐"]) await expect(section.getByText(label, { exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
