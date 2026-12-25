import { expect, test, type Page } from "@playwright/test";
import { withMotion } from "./helpers";

/** COSMETIC-PERF-1 (2026-12-01): a combined equip shares ONE tray canvas and ONE frame clock, and cleans up after itself. */
async function ownLook(page: Page, look: Record<string, unknown>) {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript((l) => {
    const u = "u_" + "a".repeat(22);
    localStorage.setItem("yachtlab.session.v1", "s1." + u + "." + "b".repeat(43));
    localStorage.setItem("yachtlab.own-look.v1", JSON.stringify({ account: u, look: { emotes: [], chats: [], ...l } }));
    localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true }));
  }, look);
}
type Probe = { layers: number; canvases: number; subs: number; tier: string | undefined };
const probe = (page: Page) =>
  page.evaluate<Probe>(() => {
    const w = window as unknown as { __yachtlabBoardFx?: { layers: number; canvases: number }; __yachtlabFxClock?: { subs: number } };
    return { layers: w.__yachtlabBoardFx?.layers ?? 0, canvases: w.__yachtlabBoardFx?.canvases ?? 0, subs: w.__yachtlabFxClock?.subs ?? 0, tier: document.documentElement.dataset.fxTier };
  });

test("화산 Lv.3 + 용암 주사위 Lv.3: 장식 레이어는 캔버스 하나·프레임 시계 하나를 나눠 쓴다", async ({ page }) => {
  await withMotion(page, "3d");
  await ownLook(page, { dice: "dice.lava", diceLv: 3, board: "board.volcano", boardLv: 3 });
  await page.goto("#solo");
  await expect(page.locator(".game-board")).toHaveAttribute("data-synergy", "lava");
  await expect(page.locator(".board-fx-canvas")).toHaveCount(1);
  await expect(page.locator(".board-fx-canvas")).toHaveClass(/board-fx-ambient/);
  await expect(page.locator(".board-fx-canvas")).toHaveClass(/board-synergy-canvas/);
  await expect.poll(() => probe(page).then((p) => p.layers)).toBe(2); // board scene + synergy painter
  await page.locator(".roll-button").click();
  await expect(page.locator(".roll-button")).toBeEnabled({ timeout: 15000 });
  const p = await probe(page);
  expect(p.canvases).toBe(1);
  // the board/synergy host and the 3D table's glow are the only clock subscribers
  expect(p.subs).toBeLessThanOrEqual(2);
});

test("게임을 나가면 장식 캔버스·프레임 시계 구독·층 수가 모두 0으로 돌아오고, 다시 들어가도 쌓이지 않는다", async ({ page }) => {
  await withMotion(page, "3d");
  await ownLook(page, { dice: "dice.lava", diceLv: 3, board: "board.volcano", boardLv: 3 });
  await page.goto("");
  for (let round = 0; round < 3; round++) {
    await page.getByRole("navigation", { name: "게임 모드" }).getByRole("button", { name: /1인 플레이/ }).click();
    await expect(page.locator(".game-board")).toHaveAttribute("data-synergy", "lava");
    await expect.poll(() => probe(page).then((p) => p.layers)).toBe(2);
    await page.locator(".roll-button").click();
    await expect(page.locator(".roll-button")).toBeEnabled({ timeout: 15000 });
    await page.goBack();
    await page.getByRole("button", { name: "나가기" }).click(); // 진행 중인 경기를 나갈지 묻는 확인
    await expect(page.locator(".home-screen")).toBeVisible();
    await expect(page.locator(".game-board")).toHaveCount(0);
    await expect.poll(() => probe(page), { timeout: 5000 }).toMatchObject({ layers: 0, canvases: 0, subs: 0 });
    // RESUME-1: 나갔다 오면 같은 경기가 이어져 굴림이 쌓이므로, 회차마다 새 경기로 잰다
    await page.evaluate(() => localStorage.removeItem("yachtlab.resume.v1.solo"));
  }
});

test("복합 장착은 보통 사양 기기(터치)에서 한 단계 낮은 품질로 시작하고, 높음 설정은 그대로 둔다", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "touch emulation decides a modest device");
  await withMotion(page, "3d");
  await ownLook(page, { dice: "dice.lava", diceLv: 3, board: "board.volcano", boardLv: 3 });
  await page.goto("#solo");
  await expect(page.locator(".game-board")).toHaveAttribute("data-synergy", "lava");
  await expect.poll(() => probe(page).then((p) => Number(p.tier))).toBeGreaterThanOrEqual(1);
  // 화산 Lv.3 하나만으로는 낮추지 않는다
  // 게임 화면을 떠난 뒤 비운다: 떠 있는 동안 비우면 복합 장착이 곧 다음 단계를 다시 저장해 새 화면으로 넘어온다
  await page.goto("about:blank");
  await page.addInitScript(() => sessionStorage.clear());
  await ownLook(page, { board: "board.volcano", boardLv: 3 });
  await page.goto("#solo");
  await expect(page.locator(".game-board")).toHaveAttribute("data-board-fx", "lv3");
  expect((await probe(page)).tier).toBe("0");
});
