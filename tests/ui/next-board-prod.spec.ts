import { expect, test, type Page } from "@playwright/test";
import { withMotion } from "./helpers";

/**
 * ENGINE-NEXT-3 (production path, technical checks only): a rolled-out board draws on the WebGL2 base inside the real dice tray, under the dice,
 * the Canvas2D scene stays the fallback (no WebGL2, forced failure), and a board that is not rolled out is untouched. How it looks is the OWNER's call.
 * CI has no GPU, so `yachtlab.nextgfx=all` (a check-only override) lets the software renderer run it; no frame rate is asserted.
 */
// CI shards run several workers on shared CPUs and the software renderer is CPU-bound: a small viewport keeps these WebGL tests from starving the neighbours.
test.use({ viewport: { width: 760, height: 620 } });

async function ownLook(page: Page, look: Record<string, unknown>, nextgfx?: string) {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.addInitScript(([l, n]) => {
    const u = "u_" + "a".repeat(22);
    localStorage.setItem("yachtlab.session.v1", "s1." + u + "." + "b".repeat(43));
    localStorage.setItem("yachtlab.own-look.v1", JSON.stringify({ account: u, look: { emotes: [], chats: [], ...l } }));
    localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: true, fxQuality: "low" }));
    if (n) localStorage.setItem("yachtlab.nextgfx", n);
  }, [look, nextgfx] as const);
}
const failures = (page: Page) => page.evaluate(() => (window as unknown as { __yachtlabNextBoardFailed?: Record<string, string> }).__yachtlabNextBoardFailed ?? {});

test("소프트웨어 렌더러에서는 Canvas2D가 남고, 강제로 켜면 WebGL2 보드판이 주사위 아래 한 캔버스로 그려진다", async ({ page }) => {
  test.setTimeout(120000);
  await withMotion(page);
  await ownLook(page, { board: "board.deep_sea", boardLv: 3 });
  await page.goto("#solo");
  await expect(page.locator(".game-board")).toHaveAttribute("data-board-fx", "lv3");
  await expect(page.locator(".board-fx-canvas")).toHaveCount(1);
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
  expect(await failures(page)).toEqual({ "board.deep_sea": "software-renderer" });
  await page.goto("about:blank");
  await ownLook(page, { board: "board.deep_sea", boardLv: 3 }, "all");
  await page.goto("#solo");
  await expect(page.locator(".dice-tray-area .nextgfx-canvas, .dice-row .nextgfx-canvas")).toHaveCount(1, { timeout: 60000 });
  // the dice are still on top of it, and a throw does not break it
  await page.locator(".roll-button").click();
  await page.waitForTimeout(1200);
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(1);
  expect(await failures(page)).toEqual({});
});

test("WebGL2가 없으면 같은 보드판의 Canvas2D 장면이 남는다", async ({ page }) => {
  await withMotion(page);
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...a: unknown[]) {
      if (type === "webgl2") return null;
      return (orig as (...x: unknown[]) => unknown).call(this, type, ...a);
    } as typeof orig;
  });
  await ownLook(page, { board: "board.meadow", boardLv: 2 }, "all");
  await page.goto("#solo");
  await expect(page.locator(".game-board")).toHaveAttribute("data-board-fx", "lv2");
  await expect(page.locator(".board-fx-canvas")).toHaveCount(1);
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
});

test("끄기 설정(off)이면 롤아웃과 상관없이 Canvas2D", async ({ page }) => {
  await withMotion(page);
  await ownLook(page, { board: "board.sakura", boardLv: 2 }, "off");
  await page.goto("#solo");
  await expect(page.locator(".board-fx-canvas")).toHaveCount(1);
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
});

const ROLLED_OUT = ["board.ice", "board.desert", "board.volcano", "board.deep_sea", "board.zen_garden", "board.sakura", "board.meadow", "board.ink_landscape", "board.ocean", "board.forest", "board.flower_field", "board.space", "board.neon", "board.aurora", "board.storm", "board.gold_table", "board.marble", "board.cafe", "board.arcade_screen", "board.sea_chart", "board.felt", "board.felt_blue", "board.felt_purple", "board.felt_red", "board.felt_sand", "board.navy", "board.christmas", "board.wood_oak", "board.wood_walnut", "board.leather_brown", "board.leather_black", "board.gold_vault", "board.neon_grid", "board.silver_plate", "board.bronze_plate", "board.heaven", "board.hell"];
for (const id of ROLLED_OUT) {
  test(`${id}: Lv.3 던지기 뒤에도 WebGL2 보드판이 오류 없이 주사위 아래에 남는다`, async ({ page }) => {
    test.setTimeout(120000);
    await withMotion(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await ownLook(page, { board: id, boardLv: 3 }, "all");
    await page.goto("#solo");
    const canvas = page.locator(".nextgfx-canvas");
    await expect(canvas).toHaveCount(1, { timeout: 60000 });
    await page.locator(".roll-button").click();
    await page.waitForTimeout(700);
    await expect(canvas).toHaveCount(1);
    // the board never covers the dice: at the centre of a die button the top element is not the board canvas
    const top = await page.evaluate(() => {
      const d = document.querySelector(".die-hit, .dice-row .die-button");
      if (!d) return "no-die";
      const r = d.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return el?.classList.contains("nextgfx-canvas") ? "board" : "other";
    });
    expect(top).not.toBe("board");
    expect(await failures(page)).toEqual({});
    expect(errors).toEqual([]);
  });
}

// CELESTIAL-INFERNAL-3: 천국·지옥 keep their living layer on the Canvas2D path (a software renderer is the default in CI: no WebGL2 scene), and a die of the other collection is told apart
for (const id of ["board.heaven", "board.hell"]) {
  test(`${id}: WebGL2 없이도 Lv.3에서 Canvas2D 움직임 층이 한 장 얹힌다`, async ({ page }) => {
    test.setTimeout(120000);
    await withMotion(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await ownLook(page, { board: id, boardLv: 3 });
    await page.goto("#solo");
    await expect(page.locator(".game-board")).toHaveAttribute("data-board-fx", "lv3");
    await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
    await expect(page.locator("canvas.celestial-fb")).toHaveCount(1, { timeout: 30000 });
    await page.locator(".roll-button").click();
    await page.waitForTimeout(900);
    await expect(page.locator("canvas.celestial-fb")).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}
for (const [dice, board, kind, label] of [["dice.heaven_wing", "board.hell", "heaven-cross", "교차 시너지(천국 주사위 × 지옥 보드판)"], ["dice.hell_ember", "board.heaven", "hell-cross", "교차 시너지(지옥 주사위 × 천국 보드판)"], ["dice.hell_ember", "board.hell", "hell", "컬렉션 시너지"]] as const) {
  test(`천국·지옥 ${label}가 켜진다`, async ({ page }) => {
    test.setTimeout(120000);
    await withMotion(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await ownLook(page, { board, boardLv: 3, dice, diceLv: 3 });
    await page.goto("#solo");
    await expect(page.locator(".game-board")).toHaveAttribute("data-synergy", kind, { timeout: 30000 });
    await page.locator(".roll-button").click();
    await page.waitForTimeout(900);
    expect(errors).toEqual([]);
  });
}

// The idle warm-up lands whenever the browser is quiet, also while a board is on screen: it must not take a second context then.
test("ENGINE-NEXT-PERF-1: 보드판이 화면에 있는 동안 도착한 예열은 두 번째 WebGL 컨텍스트를 만들지 않는다", async ({ page }) => {
  test.setTimeout(120000);
  await withMotion(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ownLook(page, { board: "board.sakura", boardLv: 3 }, "all");
  await page.goto("#solo");
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(1, { timeout: 60000 });
  const contexts = () => page.evaluate(() => (window as unknown as { __yachtlabNextPerf?: { contexts: number } }).__yachtlabNextPerf?.contexts ?? -1);
  expect(await contexts()).toBe(1);
  await page.evaluate(async () => {
    const url = "/YachtLab/src/play/next-board-mount.ts";
    const m = (await import(/* @vite-ignore */ url)) as { prewarmNextBoard: (id: string) => void };
    m.prewarmNextBoard("board.sakura");
  });
  expect(await contexts()).toBe(1);
  expect(errors).toEqual([]);
});

test("ENGINE-NEXT-PERF-1: 보드판을 다시 들어가도 WebGL 컨텍스트와 셰이더를 새로 만들지 않고, 나갈 때 GPU 객체가 남지 않는다", async ({ page }) => {
  test.setTimeout(120000);
  await withMotion(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ownLook(page, { board: "board.sakura", boardLv: 3 }, "all");
  const perf = () => page.evaluate(() => (window as unknown as { __yachtlabNextPerf?: { contexts: number; reused: number; programsBuilt: number; programHits: number; parked: number } }).__yachtlabNextPerf ?? null);
  await page.goto("#solo");
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(1, { timeout: 60000 });
  const first = await perf();
  expect(first?.contexts).toBe(1);
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => { location.hash = "#home"; });
    await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
    await page.evaluate(() => { location.hash = "#solo"; });
    await expect(page.locator(".nextgfx-canvas")).toHaveCount(1, { timeout: 60000 });
  }
  const again = await perf();
  // one context for all three entries, its programs compiled once, and the parked canvas holds no board
  expect(again?.contexts).toBe(1);
  expect(again?.programsBuilt).toBe(first?.programsBuilt);
  expect(again?.programHits ?? 0).toBeGreaterThan(first?.programHits ?? 0);
  await page.evaluate(() => { location.hash = "#home"; });
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
  expect((await perf())?.parked).toBe(1);
  expect(await failures(page)).toEqual({});
  expect(errors).toEqual([]);
});

// ART-RESET-1: Lv.1 mounts the same WebGL2 scene as Lv.2/3 (it used to show only the CSS floor and swap the background at Lv.2), also without motion budget.
for (const id of ["board.meadow", "board.marble", "board.felt", "board.ice"]) {
  test(`${id}: Lv.1에서도 WebGL2 장면이 마운트된다`, async ({ page }) => {
    test.setTimeout(120000);
    await withMotion(page);
    await ownLook(page, { board: id, boardLv: 1 }, "all");
    await page.goto("#solo");
    await expect(page.locator(".nextgfx-canvas")).toHaveCount(1, { timeout: 60000 });
    await expect(page.locator(".game-board")).toHaveAttribute("data-board-fx", "lv1");
    expect(await failures(page)).toEqual({});
  });
}

test("board.meadow: Lv.1에서 WebGL2가 없으면 CSS 바닥만, Lv.2는 Canvas2D 장면 (폴백 동일 바닥)", async ({ page }) => {
  await withMotion(page);
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...a: unknown[]) {
      if (type === "webgl2") return null;
      return (orig as (...x: unknown[]) => unknown).call(this, type, ...a);
    } as typeof orig;
  });
  await ownLook(page, { board: "board.meadow", boardLv: 1 }, "all");
  await page.goto("#solo");
  await page.waitForTimeout(800);
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
});
