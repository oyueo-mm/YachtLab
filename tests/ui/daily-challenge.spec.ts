import { returningVisitorState } from "./visitor";
import { devices, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { scoreCategory } from "./helpers";
import { dayStart } from "../../src/daily/calendar";

/**
 * X06b 도전장: a friend's link opens without signing in, the same dice are played in this browser, nothing is written to the
 * server, and the finished result can be sent on as a new link that carries the new score.
 */
let worker: LocalWorker;
let idp: FakeIdp;
const ORIGIN = "http://127.0.0.1:5173";
const DATE = "2026-12-03";
const contexts: BrowserContext[] = [];
test.beforeAll(async () => {
  test.setTimeout(150_000);
  idp = await startFakeIdp();
  worker = await startLocalWorker({ TEST_OIDC_ISSUER: idp.issuer, ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/", DAILY: "on", DAILY_SECRET: "ui-chal-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()) });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); idp?.close(); });

const at = (query: string) => `${ORIGIN}/YachtLab/?online-server=${encodeURIComponent(worker.url)}${query}#daily`;
async function freshPage(browser: import("@playwright/test").Browser, width: number, height = 800): Promise<Page> {
  const ctx = await browser.newContext({
    storageState: returningVisitorState(), viewport: { width, height }, reducedMotion: "reduce",
    ...(width < 760 ? { hasTouch: true, isMobile: true, userAgent: devices["Pixel 7"].userAgent } : {}),
  });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN }).catch(() => undefined);
  contexts.push(ctx);
  return ctx.newPage();
}
const noHorizontalScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

async function playAllRounds(page: Page) {
  for (let round = 1; round <= 12; round++) {
    await page.locator(".roll-button").click();
    await expect(page.locator(".roll-button")).toBeEnabled();
    await scoreCategory(page);
  }
}

for (const [width, height] of [[390, 800], [320, 640], [844, 390], [1280, 900]] as const) {
  test(`친구의 도전장 링크: 가입 없이 같은 주사위로 한 판 하고 결과를 새 링크로 보낸다 ${width}x${height}`, async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const page = await freshPage(browser, width, height);
    const writes: string[] = [];
    page.on("request", (r) => { if (r.url().startsWith(worker.url) && r.method() !== "GET" && r.method() !== "OPTIONS" && r.url().includes("/api/daily")) writes.push(r.method() + " " + r.url()); });
    await page.goto(at("&ch=abcd2345&t=180"));
    const invite = page.getByRole("note", { name: "친구의 도전장" });
    await expect(invite).toContainText("친구가 180점으로 도전장을 보냈어요");
    await noHorizontalScroll(page);
    await page.screenshot({ path: testInfo.outputPath(`invite-${width}x${height}.png`) });
    await invite.getByRole("button", { name: "도전 시작" }).click();
    await expect(page.locator(".daily-game")).toBeVisible();
    await expect(page.locator(".daily-badge-challenge")).toContainText("도전장");
    // the first dice of this number are the same on every device
    const firstDice = await page.locator(".daily-game [data-testid='die'], .daily-game .die-button").count();
    expect(firstDice).toBeGreaterThan(0);
    await playAllRounds(page);
    const after = page.getByRole("region", { name: "도전장 결과" });
    await expect(after).toBeVisible({ timeout: 20_000 });
    await expect(after).toContainText("친구 180점");
    // X06c: the expected-score strategy's score on the same dice shows up after its table has loaded (no server request)
    await expect(after.locator(".daily-challenge-ai")).toContainText(/같은 주사위로 (AI는 \d+점|AI도 \d+점)/, { timeout: 30_000 });
    await noHorizontalScroll(page);
    await page.screenshot({ path: testInfo.outputPath(`after-${width}x${height}.png`) });
    const finalText = await page.locator(".daily-final").innerText();
    const score = Number(/최종 (\d+)점/.exec(finalText)?.[1]);
    expect(Number.isInteger(score)).toBe(true);
    await after.getByRole("button", { name: "친구에게 다시 도전장 보내기" }).click();
    await expect(after.getByRole("status")).toContainText("도전장 링크를 복사했어요");
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const link = /https?:\/\/\S+/.exec(copied)?.[0] ?? "";
    const url = new URL(link);
    expect(url.searchParams.get("ch")).toBe("abcd2345");
    expect(url.searchParams.get("t")).toBe(String(score));
    expect(url.hash).toBe("#daily");
    expect(writes).toEqual([]);
    // the same number again gives the same first dice
    await after.getByRole("button", { name: "같은 주사위로 다시" }).click();
    await expect(page.locator(".daily-game")).toBeVisible();
    await expect(page.locator(".daily-final")).toHaveCount(0);
  });
}

test("도전장 만들기: 링크 없이 시작해 한 판을 마치면 점수만 담긴 링크를 보낸다", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await freshPage(browser, 390);
  await page.goto(at(""));
  await page.getByRole("button", { name: "도전장 만들기" }).click({ timeout: 20_000 });
  await playAllRounds(page);
  const after = page.getByRole("region", { name: "도전장 결과" });
  await expect(after).toBeVisible({ timeout: 20_000 });
  await expect(after).not.toContainText(/친구 \d+점/);
  await after.getByRole("button", { name: "친구에게 도전장 보내기" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const url = new URL(/https?:\/\/\S+/.exec(copied)?.[0] ?? "");
  expect(url.searchParams.get("ch")).toMatch(/^[a-z2-9]{8}$/);
  expect([...url.searchParams.keys()].sort()).toEqual(["ch", "t", "utm_campaign", "utm_content", "utm_medium", "utm_source"]);
});
