import { returningVisitorState } from "./visitor";
import { expect, test, type Browser, type BrowserContext } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";
import { fakeLogin, startFakeIdp, type FakeIdp } from "../helpers/fake-idp";
import { categories } from "../../src/engine";
import { dayStart } from "../../src/daily/calendar";

/**
 * PUZZLE-AD-RETRY UI (headless Chromium emulation, not a real device): after a wrong answer the player may, by choice, watch a TEST ad
 * and answer the same puzzle once more. Needs a web build made with VITE_ADS_MODE=mock (the retry button never exists in a normal build)
 * and a Worker with DAILY_PUZZLE_RETRY=mock. Without the mock build the spec is skipped.
 */
test.skip(process.env.VITE_ADS_MODE !== "mock", "needs a web server started with VITE_ADS_MODE=mock");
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
    TEST_OIDC_ISSUER: idp.issuer, ECONOMY: "on", RETENTION: "on", DAILY: "on", DAILY_PUZZLE_RETRY: "mock", DAILY_SECRET: "ui-retry-secret-".padEnd(40, "q"), DAILY_TEST_OFFSET_MS: String(dayStart(DATE) + 3600_000 - Date.now()),
  });
});
test.afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined))); });
test.afterAll(async () => { await worker?.stop(); idp?.close(); });
const at = (hash: string) => `?online-server=${encodeURIComponent(worker.url)}#${hash}`;
const api = async (session: string | null, path: string, body?: unknown) => {
  const r = await fetch(worker.url + path, { method: body === undefined ? "GET" : "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...(session ? { authorization: "Bearer " + session } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return (await r.json()) as Record<string, any>;
};
const anyAnswer = (q: any) => (q.objective === "probability" ? "o:" + q.choices[0].id : q.position.rollsLeft > 0 ? "k:" : "s:" + categories.find((c) => q.position.card[c] === undefined));
async function visitor(browser: Browser, session: string) {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((s) => localStorage.setItem("yachtlab.session.v1", s), session);
  contexts.push(ctx);
  return ctx.newPage();
}

test("오답 → 광고 보고 다시 도전 → 한 번 더 답하면 끝", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "the browser context is made here");
  test.setTimeout(120_000);
  const session = await fakeLogin(worker.url, idp, "retry-ui", ORIGIN);
  const probe = await fakeLogin(worker.url, idp, "retry-ui-probe", ORIGIN);
  const list = await api(session, `/api/daily/puzzles?date=${DATE}`);
  const q = list.puzzles[0].question;
  const first = await api(probe, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: anyAnswer(q) });
  const key = first.key ?? (await api(probe, "/api/daily/puzzles/retry/forfeit", { date: DATE, puzzleId: q.id })).key;
  // a wrong first answer (made before the screen opens, as after a reload)
  await api(session, "/api/daily/puzzles/answer", { date: DATE, puzzleId: q.id, answer: key.values.find((v: any) => !key.best.includes(v.key)).key });
  const page = await visitor(browser, session);
  await page.goto(at("daily"));
  await page.getByRole("button", { name: /퍼즐 풀기|이어서 풀기/ }).click();
  await expect(page.getByRole("tab", { name: /쉬움/ })).toContainText("오답");
  const retryButton = page.getByRole("button", { name: "광고 보고 다시 도전" });
  await expect(retryButton).toBeVisible();
  await expect(page.locator(".daily-retry-row")).toContainText("선택 사항");
  await retryButton.click();
  const ad = page.getByRole("dialog", { name: "테스트 광고" });
  await expect(ad).toBeVisible();
  await expect(ad).toContainText("실제 광고 아님");
  // closing early costs nothing and no retry is granted
  await ad.getByRole("button", { name: "닫기" }).click();
  await expect(ad).toHaveCount(0);
  await expect(page.getByText("한 번만 더 답할 수 있어요")).toHaveCount(0);
  await retryButton.click();
  await expect(ad).toBeVisible();
  await expect(page.getByText("한 번만 더 답할 수 있어요")).toBeVisible({ timeout: 15_000 });
  await expect(ad).toHaveCount(0);
  // the retry: one more answer
  const card = page.locator(".daily-puzzle-card");
  const choice = card.locator(".daily-choices button").first();
  if (await choice.count()) await choice.click();
  else if (q.position.rollsLeft > 0) await card.locator(".roll-button").click();
  else await card.locator(".score-option").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").getByRole("button").last().click();
  await expect(page.getByRole("button", { name: "광고 보고 다시 도전" })).toHaveCount(0);
  const after = await api(session, `/api/daily/puzzles?date=${DATE}`);
  expect(after.puzzles[0].retry).toBe("used");
});
