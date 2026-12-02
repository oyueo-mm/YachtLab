import { expect, test, type Page } from "@playwright/test";
import { scoreCategory, withMotion, dicePortrait } from "./helpers";

/** ONBOARDING-2: a new browser answers "처음이에요" on its first screen; the lesson's third page is the guided turn. */
async function startFirstLesson(page: Page) {
  await page.goto("#play-setup");
  const dialog = page.locator("dialog.onboarding-dialog");
  await dialog.getByRole("button", { name: /처음이에요/ }).click();
  await dialog.getByRole("button", { name: "다음", exact: true }).click();
  await dialog.getByRole("button", { name: "다음", exact: true }).click();
  return { dialog, guide: dialog.getByRole("region", { name: "조작 연습" }) };
}

test.describe("최초 방문과 첫 오프라인 게임", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("앱 코드가 늦어도 정적 첫 화면의 여백은 페이지 전체를 밀지 않는다", async ({ page }) => {
    await page.route(/\/(?:assets\/index-[^/]+\.js|src\/main\.tsx)$/, (route) => route.abort());
    await page.goto("");
    const shell = page.locator(".initial-shell");
    await expect(shell.getByRole("heading", { name: "요트다이스랩" })).toBeVisible();
    expect(await page.locator("body").evaluate((body) => body.getBoundingClientRect().top)).toBe(0);
    const logoTop = await shell.locator("img").evaluate((logo) => logo.getBoundingClientRect().top / innerHeight);
    expect(logoTop).toBeCloseTo(0.12, 1);
  });

  test("강조된 조작만 허용하고 고정 시나리오를 기록한다", async ({ page }) => {
    const { dialog, guide } = await startFirstLesson(page);
    await expect(guide).toBeVisible();
    const dice = guide.locator(".die-button");
    const roll = guide.locator(".roll-button");
    await roll.click();
    await expect(dice.nth(2)).toBeDisabled();
    await expect(roll).toBeDisabled();
    await dice.nth(0).click();
    await expect(dice.nth(0)).toBeDisabled();
    await dice.nth(1).click();
    await dice.nth(1).click();
    await expect(dice.nth(1)).toHaveAttribute("aria-pressed", "false");
    await dice.nth(1).click();
    await roll.click();
    await expect(guide.locator('[data-die-id="2"] .die-button')).toBeEnabled();
    await guide.locator('[data-die-id="2"] .die-button').click();
    await roll.click();
    await expect(roll).toBeDisabled();
    await guide.getByRole("button", { name: /헥사.*24점 기록/ }).click();
    await expect(guide.getByText("헥사 24점 기록 완료")).toBeVisible();
    await guide.getByRole("button", { name: "다음", exact: true }).click();
    // The 12 categories page opens both lists (with the 63-point example).
    await expect(dialog.getByText("63점 · 보너스 +35점").first()).toBeVisible();
    await expect(dialog.locator(".tutorial-rules li")).toHaveCount(12);
    await expect(dialog.locator(".tutorial-example-score").last()).toHaveText("50점");
    await dialog.getByRole("button", { name: "건너뛰기" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/#play-setup$/);
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect(page).toHaveURL(/#play$/);
    await expect(page.getByRole("region", { name: "게임 보드" })).toBeVisible();
    await expect(page.getByRole("region", { name: "튜토리얼" })).toHaveCount(0);
    await page.reload();
    await expect(dialog).toHaveCount(0);
    await page.goto("#tutorial");
    await expect(page.getByRole("region", { name: "튜토리얼" })).toHaveCount(0);
    // The offline menu no longer has a practice button (2026-11-27); the rules page links to #practice and #learn.
    await page.goto("#offline"); // an old link opens home (D-316)
    await expect(page.getByRole("button", { name: "한 차례 연습하기" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /1인 플레이/ })).toBeVisible();
    await page.goto("#practice");
    await expect(page.getByRole("region", { name: "한 차례 연습하기" })).toBeVisible();
  });

  test("첫 표시에서는 WebGL을 만들지 않고 첫 굴림부터 같은 크기의 실제 3D 보드를 사용한다", async ({ page }) => {
    // The default motion is 3D. A persisted quality setting is a returning-visitor marker.
    await withMotion(page);
    await page.addInitScript(() => {
      const context = HTMLCanvasElement.prototype.getContext;
      const diagnostics = window as unknown as { webglCalls: number };
      diagnostics.webglCalls = 0;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
        if (type.startsWith("webgl")) diagnostics.webglCalls++;
        return Reflect.apply(context, this, [type, options]);
      } as typeof context;
    });
    const { guide } = await startFirstLesson(page);
    const board = guide.locator(".guided-dice");
    const roll = guide.getByRole("button", { name: "주사위 굴리기" });
    await expect(roll).toBeEnabled();
    await expect(board.locator("canvas")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { webglCalls: number }).webglCalls)).toBe(0);
    const height = (await board.boundingBox())!.height;
    await roll.click();
    await expect(board.locator("canvas")).toBeVisible();
    await expect(board.locator(".die-hit").first()).toBeEnabled();
    expect((await board.boundingBox())!.height).toBe(height);
    const result = await page.evaluate(() => (window as unknown as { __yachtlabDice: { last: { mode: string } } }).__yachtlabDice.last.mode);
    expect(result).toBe("3d");
  });

  test("TUTORIAL-DICE-FIX: 눌러야 할 주사위는 장면 안의 실제 주사위에 강조되고 별도 좌표 상자는 그리지 않는다", async ({ page }) => {
    await withMotion(page, "3d");
    // the stored quality setting would mark a returning visitor, so mark this browser as new explicitly
    await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "new"));
    const { guide } = await startFirstLesson(page);
    const board = guide.locator(".guided-dice");
    const focused = () => page.evaluate(() => (window as unknown as { __yachtlabDice: { focused?: () => number | null } }).__yachtlabDice?.focused?.() ?? null);
    await guide.getByRole("button", { name: "주사위 굴리기" }).click();
    const target = board.locator(".die-hit:not(:disabled)");
    await expect(target).toHaveCount(1);
    await expect.poll(focused).toBe(0);
    // no DOM outline on the hit box: it would be a second, separately positioned marker
    expect(await target.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
    expect(await target.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
    await target.click();
    await expect.poll(focused).toBe(1); // follows the next die in the sequence, held or not
    await expect(board.locator('.die-hit[data-die-id="1"]')).toBeEnabled();
    await board.locator('.die-hit[data-die-id="1"]').click();
    await expect(board.locator('.die-hit[data-die-id="1"]')).toBeEnabled(); // release step (held die on the shelf)
    await expect.poll(focused).toBe(1);
  });

  test("초대 URL을 유지한 채 환영을 보여 주고, 답한 뒤에는 첫 게임 튜토리얼을 다시 띄우지 않는다", async ({ page }) => {
    await page.goto("?room=ABCDEF&utm_source=release-test#online");
    const dialog = page.locator("dialog.onboarding-dialog");
    await expect(dialog.getByText("초대받은 방 ABCDEF")).toBeVisible();
    await expect(page).toHaveURL(/room=ABCDEF#online$/);
    await dialog.getByRole("button", { name: /규칙을 알아요/ }).click();
    await expect(page).toHaveURL(/room=ABCDEF#online$/);
    await page.goto("./?utm_source=release-test#home");
    await expect(page.getByRole("heading", { name: "요트다이스랩" })).toBeVisible();
    await page.reload();
    await expect(dialog).toHaveCount(0);
    await page.goto("#pvp-setup");
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect(page).toHaveURL(/#pvp$/);
    await expect(page.getByRole("region", { name: "사람 vs 사람 게임 보드" })).toBeVisible();
    await expect(page.getByRole("region", { name: "튜토리얼" })).toHaveCount(0);
  });

  test("레거시 방문은 환영도 자동 튜토리얼도 보여 주지 않는다", async ({ page }) => {
    await page.goto("#home");
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem("yachtlab.online.name", "기존사용자");
    });
    await page.reload();
    await expect(page.locator("dialog.onboarding-dialog")).toHaveCount(0);
    await page.goto("#play-setup");
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect(page.getByRole("region", { name: "게임 보드" })).toBeVisible();
    await expect(page.getByRole("region", { name: "튜토리얼" })).toHaveCount(0);
  });
});

test("첫 실제 경기에는 자동 안내가 없고 점수를 기록하면 기록된 점수가 남는다", async ({ page }) => {
  await page.goto("#play");
  await expect(page.locator(".first-turn-guide")).toHaveCount(0);
  const rollBefore = await page.locator(".roll-button").boundingBox();
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await expect(page.getByText(/주사위를 눌러 킵할 수 있어요/)).toHaveCount(0);
  expect(await page.locator(".roll-button").boundingBox()).toEqual(rollBefore);
  await scoreCategory(page, "choice");
  await expect(page.getByText(/주사위를 눌러 킵할 수 있어요/)).toHaveCount(0);
  await expect(page.locator('.game-grid .scoreboard [data-category="choice"] .fixed-score')).toHaveCount(1);
  await expect(page.locator(".game-feedback")).toHaveCount(0);
  // phone "주사위 크게" layout: the sheet opens from its button; elsewhere (and in the default phone layout, MOBILE-3) it is on screen
  if (await page.getByRole("button", { name: "점수판 열기" }).isVisible()) {
    await page.getByRole("button", { name: "점수판 열기" }).click();
    const dialog = page.getByRole("dialog", { name: "점수판" });
    await dialog.getByRole("button", { name: "나", exact: true }).click();
    const recorded = dialog.locator('[data-category="choice"]');
    await expect(recorded.locator(".fixed-score")).toHaveText(/^\d+점$/);
    await expect(recorded.locator(".score-recorded-label")).toHaveText("기록됨");
    await expect(dialog.locator('[data-category="choice"] .score-option')).toHaveCount(0);
  } else {
    await expect(page.locator('.scoreboard [data-category="choice"] [aria-label$="점 기록됨"]').first()).toBeVisible();
    await expect(page.locator('.scoreboard [data-category="choice"] .score-option')).toHaveCount(0);
  }
});

test("휴대폰 점수표는 기본 한 열과 터치 영역을 유지하는 두 열을 비교할 수 있다", async ({ page }) => {
  await dicePortrait(page); // MOBILE-3: checks the 주사위 크게 layout
  test.skip((page.viewportSize()?.width ?? 1024) > 760, "모바일 점수 시트 비교");
  await page.goto("#play");
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await page.getByRole("button", { name: "점수판 열기" }).click();
  const dialog = page.getByRole("dialog", { name: "점수판" });
  const groups = dialog.locator(".mobile-quick-groups");
  const listHeight = (await groups.boundingBox())!.height;
  const compact = dialog.getByRole("button", { name: "두 열 보기" });
  await expect(compact).toHaveAttribute("aria-pressed", "false");
  await compact.click();
  await expect(compact).toHaveAttribute("aria-pressed", "true");
  expect((await groups.boundingBox())!.height).toBeLessThan(listHeight * 0.7);
  const row = dialog.locator('[data-category="large"] .mobile-quick-row-live');
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(dialog.getByRole("button", { name: "라지 스트레이트 설명" })).toBeVisible();
  await expect(row.getByText("라지 스트레이트", { exact: true })).toBeVisible();
  expect(await dialog.locator(".mobile-score-scroll").evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await dialog.locator('[data-category="choice"] .score-option').click();
  await expect(dialog).toHaveCount(0);
});

test("한 차례 연습과 튜토리얼은 3D 테이블의 충돌·착지·킵과 해제를 사용한다", async ({ page }) => {
  await withMotion(page, "3d");
  await page.setViewportSize({ width: 320, height: 690 });
  await page.goto("#practice");
  const guide = page.getByRole("region", { name: "한 차례 연습하기" });
  const tray = guide.locator(".physical-dice");
  const shelf = tray.locator(".dice-hold-area");
  await expect(shelf).toHaveAttribute("aria-hidden", "true");
  await expect(shelf).not.toHaveAttribute("aria-label", /.+/);
  await expect(tray.locator("canvas")).toBeVisible();
  const roll = guide.getByRole("button", { name: "주사위 굴리기" });
  await roll.click();
  const dice = tray.locator(".die-hit");
  await expect(dice.nth(0)).toBeEnabled();
  await expect(dice.nth(2)).toBeDisabled();
  const status = await page.evaluate(() => {
    const w = window as unknown as { __yachtlabDice: { last: { mode: string; finals: unknown } }; __yachtlabSound: { log: { name: string }[] } };
    return { roll: w.__yachtlabDice.last, sounds: w.__yachtlabSound.log.map(({ name }) => name) };
  });
  expect(status.roll.mode).toBe("3d");
  expect(Object.values(status.roll.finals as Record<string, number>)).toEqual([6, 6, 3, 2, 1]);
  expect(status.sounds.indexOf("impact")).toBeGreaterThan(status.sounds.indexOf("throw"));
  expect(status.sounds.indexOf("settle")).toBeGreaterThan(status.sounds.indexOf("impact"));
  const trayBox = (await tray.boundingBox())!;
  for (const die of await dice.all()) {
    const box = (await die.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(trayBox.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(trayBox.x + trayBox.width + 1);
  }
  await dice.nth(0).click();
  await expect(dice.nth(0)).toHaveAttribute("data-zone", "hold");
  await expect(tray.getByRole("button", { name: "주사위 1, 6, 고정됨", exact: true })).toHaveAttribute("aria-pressed", "true");
  await dice.nth(1).click();
  await expect(dice.nth(1)).toHaveAttribute("data-zone", "hold");
  await dice.nth(1).click();
  await expect(dice.nth(1)).toHaveAttribute("data-zone", "tray");
});
