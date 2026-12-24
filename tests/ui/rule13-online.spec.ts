import { returningVisitorState } from "./visitor";
import { nick } from "./helpers";
import { expect, test, devices, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";

/**
 * 온라인 13칸 친구 방(로컬 Worker, RULE13_ONLINE=on): 방장만 규칙을 고르고, 13칸 점수표로 끝까지 한 경기를 한 뒤
 * 결과·이 기기의 13칸 전적(12칸과 분리)을 본다. 플래그가 없는 화면에는 규칙 선택이 없다. 에뮬레이션만 본다.
 */
let worker: LocalWorker;
const contexts: BrowserContext[] = [];
test.beforeAll(async ({}, testInfo) => {
  if (testInfo.project.name === "mobile") return;
  test.setTimeout(120_000);
  worker = await startLocalWorker({ ALLOWED_ORIGINS: "http://127.0.0.1:5173", RULE13_ONLINE: "on", TURN_TIMEOUT_MS: "120000", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500" });
});
test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined)));
});
test.afterAll(async () => {
  await worker?.stop();
});
const entry = (flag: boolean, room?: string) => `?online-server=${encodeURIComponent(worker.url)}${flag ? "&rule13=1" : ""}${room ? `&room=${room}` : ""}#online`;
async function device(browser: Browser, phone: boolean) {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), ...(phone ? devices["Pixel 7"] : { viewport: { width: 1366, height: 900 } }), baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
  contexts.push(ctx);
  return ctx.newPage();
}
const rolls = (p: Page) => p.locator(".board-top b");
const noSideScroll = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

/** My turn: roll once, then record the first selectable row (desktop sheet, or the phone's score sheet). */
async function playTurn(p: Page, phone: boolean) {
  const roll = p.locator(".roll-button");
  await expect(roll).toBeEnabled({ timeout: 15_000 });
  await roll.click();
  await expect(rolls(p)).toHaveText("1");
  await expect(async () => {
    if (phone) await p.getByRole("button", { name: "점수판 열기" }).click();
    await p.locator(".g13-pick:not([disabled])").first().click({ timeout: 2000 });
    await expect(roll).toBeDisabled({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
}

test("13칸 친구 방: 규칙 선택 → 13칸 점수표로 한 경기 → 결과와 13칸 전적", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "여러 기기를 한 테스트에서 직접 만든다");
  test.setTimeout(240_000);
  const host = await device(browser, false);
  await host.goto(entry(true));
  await host.getByRole("tab", { name: "친구 대전" }).click();
  await nick(host, "방장");
  await host.getByRole("button", { name: "방 만들기" }).click();
  await expect(host.getByRole("heading", { name: "대기실" })).toBeVisible();
  const code = (await host.getByLabel("초대 코드").textContent())!.trim();
  // the guest has no flag: it cannot choose, but sees what the host chose
  const guest = await device(browser, true);
  await guest.goto(entry(false, code));
  await nick(guest, "둘째");
  await guest.getByRole("button", { name: "입장하기" }).click();
  await expect(guest.getByRole("heading", { name: "대기실" })).toBeVisible();
  await expect(guest.getByRole("radiogroup", { name: "점수 규칙" })).toHaveCount(0);
  const rules = host.getByRole("radiogroup", { name: "점수 규칙" });
  await rules.getByText("13칸 규칙").click();
  await expect(rules.locator("label.on")).toHaveText("13칸 규칙");
  await expect(guest.getByRole("radiogroup", { name: "점수 규칙" }).locator("label.on")).toHaveText("13칸 규칙");
  await expect(host.getByRole("radio", { name: "동시 진행" })).toBeDisabled();
  // another setting keeps the rule set
  await host.getByLabel("제한 시간").selectOption("120000");
  await expect(guest.getByLabel("제한 시간")).toHaveValue("120000");
  await expect(rules.locator("label.on")).toHaveText("13칸 규칙");
  expect(await noSideScroll(guest)).toBe(true);
  await host.getByRole("button", { name: "게임 시작" }).click();
  await expect(host.locator(".multi-scores .g13-table")).toBeVisible({ timeout: 15_000 });
  await expect(host.locator(".board-top")).toContainText("1/13");
  await expect(guest.locator(".roll-button")).toBeVisible();
  expect(await noSideScroll(guest)).toBe(true);
  for (let round = 1; round <= 13; round++) {
    await playTurn(host, false);
    await playTurn(guest, true);
  }
  for (const p of [host, guest]) {
    await expect(p.locator(".g13-result .team-result")).toBeVisible({ timeout: 15_000 });
    expect(await noSideScroll(p)).toBe(true);
  }
  expect(await host.evaluate(() => JSON.parse(localStorage.getItem("yachtlab.records13.v1") ?? "[]").length)).toBe(1);
  await host.goto(`?online-server=${encodeURIComponent(worker.url)}#records`);
  await expect(host.getByRole("region", { name: "13칸 온라인 전적" })).toBeVisible();
});
