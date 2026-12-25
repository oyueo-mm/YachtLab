import { expect, test, type Page } from "@playwright/test";

/**
 * RESUME-1: an AI game, a one-device game (12 and 13 boxes) and a solo game go on after a reload or a later visit, with the same
 * dice (a reload never re-rolls), and a finished or replaced game cannot be continued.
 */
const roll = (page: Page) => page.locator(".roll-button");
const dice = (page: Page) => page.locator(".die-button").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? "").sort());
const saved = (page: Page, slot: "ai" | "pvp" | "solo") => page.evaluate((s) => JSON.parse(localStorage.getItem("yachtlab.resume.v1." + s) ?? "null"), slot);
const rolled = async (page: Page) => {
  await roll(page).click();
  await expect(roll(page)).toContainText("2회 남음");
  await expect(roll(page)).toBeEnabled();
};

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true })));
});

async function start(page: Page, setup: "play-setup" | "pvp-setup") {
  await page.goto("#" + setup);
  await page.getByRole("button", { name: "게임 시작" }).click();
  await expect(roll(page)).toBeEnabled();
}

test("AI 대전: 새로고침·홈에 다녀와도 같은 주사위로 이어지고, 새 경기는 물어본 뒤 시작한다", async ({ page }) => {
  await start(page, "play-setup");
  await rolled(page);
  const before = await dice(page);
  await page.reload();
  await expect(roll(page)).toContainText("2회 남음");
  expect(await dice(page)).toEqual(before);

  await page.goto("#play-setup");
  await page.getByRole("dialog", { name: "게임을 나갈까요?" }).getByRole("button", { name: "나가기" }).click();
  await expect(page.getByText("하던 경기가 있어요.")).toBeVisible();
  await page.getByRole("button", { name: "이어하기" }).click();
  await expect(roll(page)).toContainText("2회 남음");
  expect(await dice(page)).toEqual(before);

  await page.goto("#home");
  await page.getByRole("dialog", { name: "게임을 나갈까요?" }).getByRole("button", { name: "나가기" }).click();
  await page.goto("#play-setup");
  await page.getByRole("button", { name: "게임 시작" }).click();
  await page.getByRole("dialog", { name: "새 경기를 시작할까요?" }).getByRole("button", { name: "새로 시작" }).click();
  await expect(roll(page)).toContainText("주사위 굴리기");
  expect(await saved(page, "ai")).toBeNull();
});

test("한 기기 12칸: 점수·차례·주사위가 그대로 이어지고 재대결하면 지워진다", async ({ page }) => {
  await start(page, "pvp-setup");
  await rolled(page);
  const before = await dice(page);
  await page.reload();
  await expect(roll(page)).toContainText("2회 남음");
  expect(await dice(page)).toEqual(before);
  expect((await saved(page, "pvp")).data.actions).toHaveLength(1);
  await page.getByRole("button", { name: "재대결", exact: true }).click();
  await page.getByRole("dialog", { name: "새 경기를 시작할까요?" }).getByRole("button", { name: "재대결" }).click();
  await expect(roll(page)).toContainText("주사위 굴리기");
  expect(await saved(page, "pvp")).toBeNull();
});

test("한 기기 13칸: 새로고침해도 이어진다", async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("yachtlab.setup.local.v1")) localStorage.setItem("yachtlab.setup.local.v1", JSON.stringify({ rule13: true, count: 2 }));
  });
  await page.goto("?rule13=1#pvp");
  await expect(roll(page)).toBeEnabled();
  await expect(page.locator(".g13")).toBeVisible();
  await rolled(page);
  const before = await dice(page);
  await page.reload();
  await expect(roll(page)).toContainText("2회 남음");
  expect(await dice(page)).toEqual(before);
});

test("다른 창에서 이어받으면 먼저 열어 둔 창은 더 진행할 수 없다", async ({ page, context }) => {
  await start(page, "pvp-setup");
  await rolled(page);
  const second = await context.newPage();
  await second.goto("#pvp");
  await expect(roll(second)).toContainText("2회 남음");
  await roll(page).click();
  await expect(page.getByText("다른 창에서 이어 하고 있어요")).toBeVisible();
  expect((await saved(page, "pvp")).data.actions).toHaveLength(1);
});

test("1인 플레이: 새로고침·홈에 다녀와도 같은 주사위로 이어지고, 다시 시작하면 지워진다", async ({ page }) => {
  await page.goto("#solo");
  await expect(roll(page)).toBeEnabled();
  await rolled(page);
  const before = await dice(page);
  await page.reload();
  await expect(roll(page)).toContainText("2회 남음");
  expect(await dice(page)).toEqual(before);

  await page.goto("#home");
  const leave = page.getByRole("dialog", { name: "게임을 나갈까요?" });
  await expect(leave).toContainText("하던 경기는 저장돼요");
  await leave.getByRole("button", { name: "나가기" }).click();
  await page.locator(".hn-mode", { hasText: "1인" }).click();
  await expect(roll(page)).toContainText("2회 남음");
  expect(await dice(page)).toEqual(before);

  await page.getByRole("button", { name: "다시 시작" }).click();
  await page.getByRole("dialog", { name: "처음부터 다시 할까요?" }).getByRole("button", { name: "다시 시작" }).click();
  await expect(roll(page)).toContainText("주사위 굴리기");
  expect(await saved(page, "solo")).toBeNull();
});
