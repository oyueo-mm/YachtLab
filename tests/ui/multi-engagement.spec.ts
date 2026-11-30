import { returningVisitorState } from "./visitor";
import { nick } from "./helpers";
import { expect, test, devices, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startLocalWorker, type LocalWorker } from "../helpers/wrangler";

/**
 * MULTI-ENGAGEMENT: a 3-player room shows the personal goal chip (reachable goals only) and the resign
 * confirmation names the progress; cancelling keeps the player in the match. Signed-out guests get no reward lines.
 */
let worker: LocalWorker;
const contexts: BrowserContext[] = [];
test.beforeAll(async ({}, testInfo) => {
  if (testInfo.project.name === "mobile") return;
  test.setTimeout(120_000);
  worker = await startLocalWorker({ ALLOWED_ORIGINS: "http://127.0.0.1:5173", TURN_TIMEOUT_MS: "120000", CREATE_PER_MINUTE: "500", JOIN_PER_MINUTE: "500" });
});
test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => undefined)));
});
test.afterAll(async () => {
  await worker?.stop();
});
const entry = (room?: string) => `?online-server=${encodeURIComponent(worker.url)}${room ? `&room=${room}` : ""}#online`;
async function device(browser: Browser, phone: boolean) {
  const ctx = await browser.newContext({ storageState: returningVisitorState(), ...(phone ? devices["Pixel 7"] : { viewport: { width: 1366, height: 900 } }), baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
  contexts.push(ctx);
  return ctx.newPage();
}

test("3인 방: 개인 목표 칩과 기권 확인창(진행률, 취소하면 계속)", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "여러 기기를 한 테스트에서 직접 만든다");
  test.setTimeout(120_000);
  const host = await device(browser, false);
  await host.goto(entry());
  await host.getByRole("tab", { name: "친구 대전" }).click();
  await nick(host, "방장");
  await host.getByLabel("최대 인원").selectOption("3");
  await host.getByRole("button", { name: "방 만들기" }).click();
  await expect(host.getByRole("heading", { name: "대기실" })).toBeVisible();
  const code = (await host.getByLabel("초대 코드").textContent())!.trim();
  const guests: Page[] = [];
  for (const [i, name] of ["둘째", "셋째"].entries()) {
    const g = await device(browser, i > 0);
    await g.goto(entry(code));
    await expect(g.getByText(/\d\/3명/)).toBeVisible();
    await nick(g, name);
    await g.getByRole("button", { name: "입장하기" }).click();
    await g.getByRole("button", { name: "준비 완료" }).click();
    guests.push(g);
  }
  await expect(host.locator(".online-tag.ready.on")).toHaveCount(2);
  await host.getByRole("button", { name: /게임 시작/ }).click();
  const goal = guests[0].locator("[data-goal-chip]");
  await expect(guests[0].locator(".game-board .multi-seat")).toHaveCount(3);
  // nothing recorded yet: the upper bonus is reachable, so the chip exists and opens a short list
  await expect(goal).toBeVisible();
  // a single goal is the chip's own text; the list opens only when there are several
  await expect(goal.getByRole("button")).toContainText("상단 보너스");
  await expect(goal.getByRole("list")).toHaveCount(0);
  await guests[0].screenshot({ path: testInfo.outputPath("goal-chip.png") });
  // resign: progress is shown, no reward line for a signed-out guest, cancelling keeps the match
  await guests[0].getByRole("button", { name: "기권" }).click();
  const dialog = guests[0].locator("dialog.confirm-dialog[open]");
  await expect(dialog).toContainText("0/12 라운드 진행");
  await expect(dialog).toContainText("남은 12라운드");
  await expect(dialog).not.toContainText("보상 약");
  await guests[0].screenshot({ path: testInfo.outputPath("resign.png") });
  await dialog.getByRole("button", { name: "계속 플레이" }).click();
  await expect(guests[0].locator("dialog.confirm-dialog[open]")).toHaveCount(0);
  await expect(goal).toBeVisible();
});

test("폰 세로: 목표 칩은 오버레이라 굴리기 버튼 위치를 바꾸지 않는다", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "여러 기기를 한 테스트에서 직접 만든다");
  test.setTimeout(90_000);
  const host = await device(browser, false);
  await host.goto(entry());
  await host.getByRole("tab", { name: "친구 대전" }).click();
  await nick(host, "방장");
  await host.getByLabel("최대 인원").selectOption("3");
  await host.getByRole("button", { name: "방 만들기" }).click();
  await expect(host.getByRole("heading", { name: "대기실" })).toBeVisible();
  const code = (await host.getByLabel("초대 코드").textContent())!.trim();
  const phone = await browser.newContext({ storageState: returningVisitorState(), viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, baseURL: "http://127.0.0.1:5173/YachtLab/", reducedMotion: "reduce" });
  contexts.push(phone);
  const g = await phone.newPage();
  const others: Page[] = [g];
  await g.goto(entry(code));
  await expect(g.getByText(/\d\/3명/)).toBeVisible();
  await nick(g, "폰");
  await g.getByRole("button", { name: "입장하기" }).click();
  await g.getByRole("button", { name: "준비 완료" }).click();
  const third = await device(browser, false);
  await third.goto(entry(code));
  await expect(third.getByText(/\d\/3명/)).toBeVisible();
  await nick(third, "셋째");
  await third.getByRole("button", { name: "입장하기" }).click();
  await third.getByRole("button", { name: "준비 완료" }).click();
  await expect(host.locator(".online-tag.ready.on")).toHaveCount(2);
  await host.getByRole("button", { name: /게임 시작/ }).click();
  const roll = g.locator(".roll-button");
  await expect(roll).toBeVisible();
  const chip = g.locator("[data-goal-chip]");
  await expect(chip).toBeVisible();
  const withChip = await roll.boundingBox();
  await g.screenshot({ path: testInfo.outputPath("phone-chip.png") });
  await chip.getByRole("button").click();
  expect((await roll.boundingBox())!.y).toBe(withChip!.y);
  await g.screenshot({ path: testInfo.outputPath("phone-chip-open.png") });
  expect(others.length).toBe(1);
});
