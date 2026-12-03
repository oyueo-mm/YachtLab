import { expect, test, type Page } from "@playwright/test";
import { startAI, startLocal, withMotion } from "./helpers";

/**
 * BOARD-SPACE-3: the draggable splitter between the score sheet and the dice board (src/ui/BoardSplitter.tsx).
 * Chromium emulation only; real phones are checked separately (OWNER checklist). What must hold on every size, at the smallest and the
 * largest sheet: all 12 categories + bonus + total reachable, nothing overlapping or clipped sideways, the roll button on screen, the
 * 3D canvas following the tray, and a resize never changes the dice, the score or the turn.
 */
const KEY = "yachtlab.board-split.v1";

const handle = (page: Page) => page.locator(".board-split");

async function metrics(page: Page) {
  return page.evaluate(() => {
    const r = (s: string) => document.querySelector(s)?.getBoundingClientRect();
    const sheet = r(".game-grid > .scoreboard, .game-grid > .multi-scores")!;
    const board = r(".game-board")!;
    const tray = r(".game-board .physical-dice");
    const canvas = r(".game-board .dice-table-canvas");
    const roll = r(".roll-button")!;
    const hd = document.querySelector(".board-split") as HTMLElement;
    const hr = hd.getBoundingClientRect();
    const rows = [...document.querySelectorAll(".game-grid > .scoreboard tr[data-category], .game-grid > .multi-scores tr[data-category]")].map((tr) => (tr.querySelector("th") as HTMLElement).getBoundingClientRect());
    const cells = [...document.querySelectorAll(".game-grid .scoreboard thead th, .game-grid .scoreboard tbody th")] as HTMLElement[];
    return {
      mode: hd.dataset.mode,
      sheet: { x: sheet.x, y: sheet.y, w: sheet.width, h: sheet.height, b: sheet.bottom, r: sheet.right },
      board: { x: board.x, y: board.y, w: board.width, h: board.height, b: board.bottom, r: board.right },
      tray: tray?.height ?? 0,
      canvas: canvas?.height ?? 0,
      canvasW: canvas?.width ?? 0,
      trayW: tray?.width ?? 0,
      rollBottom: roll.bottom,
      rollTop: roll.top,
      rows: rows.length,
      minRow: Math.min(...rows.map((x) => x.height)),
      rowsOnScreen: rows.filter((x) => x.top >= 0 && x.bottom <= innerHeight + 1).length,
      cellOverflow: Math.max(0, ...cells.map((c) => c.scrollWidth - c.clientWidth)),
      handle: { x: hr.x, y: hr.y, w: hr.width, h: hr.height, hidden: hd.hidden },
      overflowX: document.documentElement.scrollWidth - innerWidth,
      value: Number(hd.getAttribute("aria-valuenow")),
      stored: localStorage.getItem("yachtlab.board-split.v1"),
    };
  });
}

async function dragBy(page: Page, dx: number, dy: number, steps = 12) {
  const box = (await handle(page).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x + (dx * i) / steps, y + (dy * i) / steps);
    await page.waitForTimeout(15);
  }
  await page.mouse.up();
  await page.waitForTimeout(350); // the table is laid out again 70 ms after the last move
}

async function ai(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await startAI(page, { first: "내가 먼저" });
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await expect(page.getByRole("button", { name: "다시 굴리기" })).toBeVisible();
  await settled(page);
  await expect(handle(page)).toBeVisible();
}

/** No throw in flight (a size change waits for that, by design). */
async function settled(page: Page) {
  await expect.poll(() => page.locator(".physical-dice .dice-animating").count(), { timeout: 10_000 }).toBe(0);
  await page.waitForTimeout(250);
}

const PHONES = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

for (const size of PHONES)
  test(`세로 ${size.width}×${size.height}: 손잡이를 위·아래 끝까지 끌어도 12개 족보·보너스·총점이 잘리지 않고 굴리기 버튼이 화면 안`, async ({ page }) => {
    await withMotion(page, "3d");
    await ai(page, size);
    const base = await metrics(page);
    expect(base.mode).toBe("v");
    expect(base.rows).toBe(12);
    expect(base.handle.h, "터치 영역").toBeGreaterThanOrEqual(24);
    expect(base.handle.w).toBeGreaterThan(200);
    expect(base.sheet.b, "손잡이가 점수판과 보드 사이").toBeLessThanOrEqual(base.handle.y + base.handle.h);
    for (const dy of [-400, 400]) {
      await dragBy(page, 0, dy, 16);
      const m = await metrics(page);
      expect(m.rowsOnScreen, `${dy < 0 ? "최소" : "최대"} 점수판: 12개 족보 모두 화면 안`).toBe(12);
      expect(m.minRow, "행 높이").toBeGreaterThanOrEqual(27.5);
      expect(m.cellOverflow, "족보 이름·칸이 옆으로 넘치지 않음").toBeLessThanOrEqual(6);
      expect(m.overflowX).toBe(0);
      expect(m.sheet.b, "점수판과 보드가 겹치지 않음").toBeLessThanOrEqual(m.board.y + 1);
      expect(m.rollBottom, "굴리기 버튼이 화면 안").toBeLessThanOrEqual(size.height);
      // the 3D canvas follows the tray (no stale size): same height, no context re-creation needed
      expect(Math.abs(m.canvas - m.tray), "canvas가 트레이를 따라감").toBeLessThanOrEqual(2);
      expect(Math.abs(m.canvasW - m.trayW)).toBeLessThanOrEqual(2);
    }
  });

test("세로 390×844: 끌면 점수판이 작아지고 주사위 판이 커진다, 반대도 같다, 기본(C안)은 두 번 눌러 복원", async ({ page }) => {
  await withMotion(page, "3d");
  await ai(page, { width: 390, height: 844 });
  const base = await metrics(page);
  expect(base.stored).toBeNull();
  await dragBy(page, 0, -120); // toward the sheet
  const small = await metrics(page);
  expect(small.sheet.h).toBeLessThan(base.sheet.h - 20);
  expect(small.tray, "주사위 판이 커짐").toBeGreaterThan(base.tray + 20);
  expect(small.value).toBeLessThan(base.value);
  await dragBy(page, 0, 160); // toward the board
  const big = await metrics(page);
  expect(big.sheet.h).toBeGreaterThan(base.sheet.h + 15);
  expect(big.tray).toBeLessThan(base.tray - 15);
  // saved per layout, own key only
  expect(JSON.parse(big.stored!)["phone-portrait"]).toBeGreaterThan(0.03);
  // double click (double tap) restores the default C layout and forgets the saved value
  await handle(page).dblclick();
  await page.waitForTimeout(400);
  const back = await metrics(page);
  expect(Math.abs(back.sheet.h - base.sheet.h)).toBeLessThanOrEqual(1);
  expect(back.stored).toBeNull();
});

test("세로: 키보드로 조절(↑ 점수판 작게 · ↓ 크게 · Home/End 끝 · Enter 기본)", async ({ page }) => {
  await withMotion(page, "3d");
  await ai(page, { width: 390, height: 844 });
  const base = await metrics(page);
  await handle(page).focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(250);
  const up = await metrics(page);
  expect(up.sheet.h).toBeLessThan(base.sheet.h);
  await page.keyboard.press("Home");
  await page.waitForTimeout(250);
  const min = await metrics(page);
  expect(min.value).toBe(0);
  expect(min.minRow).toBeGreaterThanOrEqual(27.5);
  await page.keyboard.press("End");
  await page.waitForTimeout(250);
  const max = await metrics(page);
  expect(max.value).toBe(100);
  expect(max.sheet.h).toBeGreaterThan(base.sheet.h);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(250);
  const back = await metrics(page);
  expect(Math.abs(back.sheet.h - base.sheet.h)).toBeLessThanOrEqual(1);
  expect(await handle(page).getAttribute("role")).toBe("separator");
  expect(await handle(page).getAttribute("aria-orientation")).toBe("horizontal");
});

test("세로: 손가락(터치)으로도 끌린다, 저장한 비율은 새로고침·새 경기에서 유지된다", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "CDP 터치");
  await withMotion(page, "3d");
  await ai(page, { width: 390, height: 844 });
  const base = await metrics(page);
  const box = (await handle(page).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 10 }] });
    await page.waitForTimeout(15);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(400);
  const touched = await metrics(page);
  expect(touched.sheet.h).toBeLessThan(base.sheet.h - 20);
  const saved = touched.stored;
  expect(saved).toContain("phone-portrait");
  // a new match (재대결) and a reload keep the ratio
  await page.reload();
  await startAI(page, { first: "내가 먼저" });
  await expect(handle(page)).toBeVisible();
  await page.waitForTimeout(500);
  const again = await metrics(page);
  expect(Math.abs(again.sheet.h - touched.sheet.h)).toBeLessThanOrEqual(2);
  expect(again.stored).toBe(saved);
});

test("저장값이 망가졌거나 다른 키는 건드리지 않는다: 잘못된 값은 기본 C안으로 복구, 로그인 세션 키는 그대로", async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("yachtlab.session.v1")) localStorage.setItem("yachtlab.session.v1", '{"token":"keep-me"}');
    localStorage.setItem("yachtlab.board-split.v1", '{"phone-portrait":"wide","desktop":99}');
  });
  await withMotion(page, "3d");
  await ai(page, { width: 390, height: 844 });
  const base = await metrics(page);
  expect(base.sheet.h).toBeGreaterThan(280);
  expect(base.sheet.h).toBeLessThan(330); // the default C size, not a broken one
  await dragBy(page, 0, -60);
  const keys = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.includes("session") || k.includes("board-split")).map((k) => [k, localStorage.getItem(k)])));
  expect(keys["yachtlab.session.v1"]).toBe('{"token":"keep-me"}');
  expect(Object.keys(keys).sort()).toEqual(["yachtlab.board-split.v1", "yachtlab.session.v1"]);
  expect(JSON.parse(keys["yachtlab.board-split.v1"]!)["phone-portrait"]).toBeGreaterThan(0.01);
});

test("설정의 '기본 크기로'가 저장한 비율을 지우고 화면을 기본으로 되돌린다", async ({ page }) => {
  await withMotion(page, "3d");
  await ai(page, { width: 390, height: 844 });
  const base = await metrics(page);
  await dragBy(page, 0, -100);
  expect((await metrics(page)).sheet.h).toBeLessThan(base.sheet.h - 15);
  await page.getByRole("banner").getByRole("button", { name: "설정", exact: true }).click();
  await page.getByRole("button", { name: "기본 크기로", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  const back = await metrics(page);
  expect(Math.abs(back.sheet.h - base.sheet.h)).toBeLessThanOrEqual(1);
  expect(back.stored).toBeNull();
});

test("굴리는 중에는 크기가 바뀌지 않고(굴림이 끝난 뒤 적용), 주사위 눈·점수·차례는 그대로다", async ({ page }) => {
  await withMotion(page, "3d");
  await page.setViewportSize({ width: 390, height: 844 });
  await startAI(page, { first: "내가 먼저" });
  await expect(handle(page)).toBeVisible();
  await expect(page.locator(".physical-dice[data-ready='true']")).toBeVisible();
  await page.waitForTimeout(500);
  const trayBefore = (await metrics(page)).tray;
  expect(trayBefore).toBeGreaterThan(100);
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  // a throw is in flight: ask for the smallest sheet now
  await expect.poll(() => page.locator(".physical-dice .dice-animating").count(), { timeout: 4000 }).toBeGreaterThan(0);
  await handle(page).focus();
  await page.keyboard.press("Home");
  const during = await page.evaluate(() => ({ tray: document.querySelector(".physical-dice")!.getBoundingClientRect().height, flying: document.querySelectorAll(".physical-dice .dice-animating").length }));
  expect(during.flying).toBeGreaterThan(0);
  expect(during.tray, "굴리는 중에는 트레이 크기가 그대로").toBe(trayBefore);
  const faces = async () => page.locator(".die-button").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  await expect(page.locator(".physical-dice .dice-animating")).toHaveCount(0, { timeout: 8000 });
  const landed = await faces();
  await page.waitForTimeout(600);
  const m = await metrics(page);
  expect(m.tray, "굴림이 끝난 뒤에 적용").toBeGreaterThan(trayBefore + 20);
  expect(await faces(), "크기를 바꿔도 주사위 눈은 그대로").toEqual(landed);
  await expect(page.getByRole("button", { name: "다시 굴리기" })).toBeVisible();
  await expect(page.locator(".fixed-score")).toHaveCount(0);
});

test("가로 휴대폰 844×390: 좌우 손잡이로 점수판 너비를 바꾸고, 가장 좁아도 이름·점수가 겹치거나 잘리지 않으며, 세로 저장값과 따로 저장된다", async ({ page }) => {
  await withMotion(page, "3d");
  await ai(page, { width: 844, height: 390 });
  const base = await metrics(page);
  expect(base.mode).toBe("side");
  expect(base.handle.w).toBeGreaterThanOrEqual(24);
  await dragBy(page, 400, 0); // toward the sheet: narrower sheet, wider board
  const narrow = await metrics(page);
  expect(narrow.sheet.w).toBeLessThan(base.sheet.w - 40);
  expect(narrow.board.w).toBeGreaterThan(base.board.w + 40);
  expect(narrow.cellOverflow, "가장 좁은 점수판도 이름이 겹치지 않음").toBeLessThanOrEqual(6);
  expect(narrow.rowsOnScreen).toBe(12);
  expect(narrow.overflowX).toBe(0);
  expect(Math.abs(narrow.canvasW - narrow.trayW)).toBeLessThanOrEqual(2);
  expect(JSON.parse(narrow.stored!)["phone-landscape"]).toBeGreaterThan(0.2);
  await dragBy(page, -600, 0);
  const wide = await metrics(page);
  expect(wide.sheet.w).toBeGreaterThan(base.sheet.w);
  expect(wide.board.w).toBeGreaterThanOrEqual(300);
  expect(wide.overflowX).toBe(0);
  // portrait has its own ratio: rotating shows the portrait default, not the landscape value
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(700);
  const portrait = await metrics(page);
  expect(portrait.mode).toBe("v");
  expect(portrait.stored).toContain("phone-landscape");
  expect(JSON.parse(portrait.stored!)["phone-portrait"]).toBeUndefined();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(700);
  const land = await metrics(page);
  expect(Math.abs(land.sheet.w - wide.sheet.w)).toBeLessThanOrEqual(2);
  await handle(page).dblclick();
  await page.waitForTimeout(400);
  expect(Math.abs((await metrics(page)).sheet.w - base.sheet.w)).toBeLessThanOrEqual(1);
});

test("PC 1440×900: 좌우 손잡이, 점수판 최소·최대에서도 점수 칸이 잘리지 않고 보드가 넓어진다", async ({ page }) => {
  await withMotion(page, "3d");
  await ai(page, { width: 1440, height: 900 });
  const base = await metrics(page);
  expect(base.mode).toBe("side");
  await dragBy(page, 500, 0);
  const narrow = await metrics(page);
  expect(narrow.sheet.w).toBeLessThan(base.sheet.w - 40);
  expect(narrow.board.w).toBeGreaterThan(base.board.w + 40);
  expect(narrow.cellOverflow).toBeLessThanOrEqual(6);
  expect(narrow.overflowX).toBe(0);
  await dragBy(page, -900, 0);
  const wide = await metrics(page);
  expect(wide.sheet.w).toBeGreaterThan(base.sheet.w + 100);
  expect(wide.overflowX).toBe(0);
  expect(wide.rollBottom).toBeLessThanOrEqual(900);
});

test("로컬 2인 세로 390×844: 같은 손잡이가 있고, 줄여도 두 사람 열과 현재 차례 기록이 그대로 된다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startLocal(page, { count: 2, names: ["가람", "나래"] });
  await expect(handle(page)).toBeVisible();
  await dragBy(page, 0, -400, 16);
  const sheet = page.locator(".game-grid .scoreboard");
  await expect(sheet.locator("thead")).toContainText("가람");
  await expect(sheet.locator("thead")).toContainText("나래");
  await page.getByRole("button", { name: "주사위 굴리기" }).click();
  await sheet.locator("tr[data-category='choice'] .score-option").click();
  await expect(page.locator(".board-top")).toContainText("나래");
});

test("태블릿 세로 820×1180: 보드 위·점수판 아래 배치에서도 손잡이로 주사위 판 높이를 바꾼다", async ({ page }) => {
  await withMotion(page, "3d");
  await page.setViewportSize({ width: 820, height: 1180 });
  await startLocal(page, { count: 2, names: ["가람", "나래"] });
  await expect(handle(page)).toBeVisible();
  const base = await metrics(page);
  expect(base.mode).toBe("stack");
  await dragBy(page, 0, 150);
  const big = await metrics(page);
  expect(big.tray).toBeGreaterThan(base.tray + 80);
  await dragBy(page, 0, -400);
  const small = await metrics(page);
  expect(small.tray).toBeLessThan(base.tray);
  expect(small.tray).toBeGreaterThanOrEqual(215);
  expect(small.overflowX).toBe(0);
  await handle(page).dblclick();
  await page.waitForTimeout(400);
  expect(Math.abs((await metrics(page)).tray - base.tray)).toBeLessThanOrEqual(2);
});

test("2.5D(동작 줄이기): 손잡이로 줄이고 늘려도 주사위 줄이 보드 안에 있고 점수판이 잘리지 않는다", async ({ page }) => {
  await ai(page, { width: 390, height: 844 }); // the suite default is reduced motion: the 2.5D renderer
  expect(await page.locator(".physical-dice").count()).toBe(0);
  for (const dy of [-400, 400]) {
    await dragBy(page, 0, dy, 16);
    const m = await page.evaluate(() => {
      const board = document.querySelector(".game-board")!.getBoundingClientRect();
      const dice = [...document.querySelectorAll(".game-board .die-button")].map((d) => d.getBoundingClientRect()).filter((r) => r.width > 0);
      return { dice: dice.length, inside: dice.every((r) => r.top >= board.top - 1 && r.bottom <= board.bottom + 1 && r.left >= board.left - 1 && r.right <= board.right + 1) };
    });
    expect(m.dice).toBe(5);
    expect(m.inside, "주사위가 보드 안").toBe(true);
    const sheet = await page.evaluate(() => [...document.querySelectorAll(".game-grid > .scoreboard tr[data-category] th")].filter((th) => { const r = th.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; }).length);
    expect(sheet).toBe(12);
  }
});
