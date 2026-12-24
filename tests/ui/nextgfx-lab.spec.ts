import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";

/** Press through the DOM: another lab panel's content can sit over a control on a phone and block a real pointer click. */
const tap = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

/**
 * ENGINE-NEXT-2B (admin lab): technical checks only — the panel starts on request, the WebGL2 canvas sits in the tray of the real dice table, every board
 * draws at every level without a shader or context error, the dice events reach it, a missing WebGL2 falls back to the Canvas2D board, and nothing
 * calls the economy. How it looks and feels is the OWNER's call (VERIFY-SPLIT). CI renders in software, so the frames are few: no frame rate is asserted.
 */
const BOARDS = ["심해", "가산수 정원", "벚꽃길", "초원", "수묵 산수", "얼음", "사막", "화산", "바다", "숲", "꽃밭", "우주", "네온", "오로라", "폭풍", "황금", "대리석", "디저트 카페 식탁보", "디저트 카페 (1차 시안)", "아케이드", "해도", "황금 보물창고", "네온 시티", "실버 플레이트", "브론즈 플레이트", "초록 펠트", "파랑 펠트", "보라 펠트", "빨강 펠트", "모래 펠트", "네이비 벨벳", "크리스마스", "오크 나무", "월넛 나무", "갈색 가죽", "검정 가죽"];

test.beforeEach(async ({ page }) => {
  test.setTimeout(150000);
  const calls: string[] = [];
  await page.route(/workers\.dev|\/api\//, (route) => { calls.push(route.request().url()); return route.abort(); });
  (page as unknown as { calls: string[] }).calls = calls;
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
});

const noEconomyCalls = (page: Page) => expect((page as unknown as { calls: string[] }).calls.filter((u) => /economy|draw|wallet|shop/.test(u))).toEqual([]);
/** Opens the board lab at its cheapest drawing. */
async function openLab(page: Page) {
  await page.goto("?lab=1#cosmetics-lab");
  await expect(page.getByTestId("ngx-lab-idle")).toBeVisible({ timeout: 40000 });
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await expect(lab).toBeVisible();
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  return lab;
}
/** Every board in parts: one software-rendered pass over all of them does not fit one test's time. */
const parts = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, k) => list.slice(k * size, (k + 1) * size));

for (const [k, boards] of parts(BOARDS, 12).entries()) test(`모든 보드판이 Lv.1과 Lv.3에서 오류 없이 그려진다 (${k + 1}, ${boards[0]}부터)`, async ({ page }) => {
  const lab = await openLab(page);
  await tap(lab.getByRole("button", { name: "Lv.1", exact: true }));
  for (const board of boards) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("ngx-error")).toHaveCount(0);
  }
  // Lv.3 with synthetic dice events: the layer takes them (it must not throw) and stays up
  await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
  for (const board of boards) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await page.evaluate(() => {
      const tray = document.querySelector(".ngx-stage .dice-tray-area, .ngx-stage .dice-row") ?? document.querySelector(".ngx-stage section")!;
      const r = tray.getBoundingClientRect();
      const emit = (window as unknown as { __yachtlabNextGfx: { emitFx: (e: unknown) => void } }).__yachtlabNextGfx.emitFx;
      for (const [type, fx, fy] of [["roll", 0.5, 0.5], ["trail", 0.4, 0.5], ["trail", 0.45, 0.5], ["impact", 0.5, 0.4], ["land", 0.6, 0.5], ["yacht", 0.5, 0.5]] as const) emit({ type, x: r.left + fx * r.width, y: r.top + fy * r.height, strength: 12, id: 1 });
    });
    await page.waitForTimeout(400);
    await expect(page.getByTestId("ngx-error")).toHaveCount(0);
  }
  noEconomyCalls(page);
});

test("연구실은 켜기 전에는 아무것도 그리지 않고, 켜면 측정값과 나란히 비교를 보여 준다", async ({ page }) => {
  const lab = await openLab(page);
  await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
  // the measurements are shown here (lab only) and the comparison view has its divider
  await expect(page.getByTestId("ngx-metrics")).toBeVisible();
  await expect(page.getByTestId("ngx-renderer")).not.toHaveText("");
  // the comparison draws the board in use and the candidate, each on its own canvas and its own side of the divider
  await tap(lab.getByRole("button", { name: "네온 시티", exact: true }));
  await tap(lab.getByRole("button", { name: "나란히 비교" }));
  await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toHaveCount(2, { timeout: 60000 });
  await expect(page.locator('.ngx-stage canvas.nextgfx-canvas[data-side="now"]')).toHaveCount(1);
  await expect(page.getByTestId("ngx-wipe")).toContainText("현재");
  await expect(page.getByTestId("ngx-wipe")).toContainText("새 후보");
  await expect(page.locator("[data-testid=ngx-wipe] [role=slider]")).toBeVisible();
  // the divider follows the pointer: dragging the grip to a quarter of the stage puts the line there
  const grip = page.locator("[data-testid=ngx-wipe] [role=slider]");
  await grip.scrollIntoViewIfNeeded();
  const gb = (await grip.boundingBox())!, sb = (await page.getByTestId("ngx-stage").boundingBox())!;
  await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
  await page.mouse.down();
  await page.mouse.move(sb.x + sb.width * 0.25, gb.y + gb.height / 2, { steps: 6 });
  await page.mouse.up();
  expect(Number(await grip.getAttribute("aria-valuenow"))).toBeGreaterThan(22);
  expect(Number(await grip.getAttribute("aria-valuenow"))).toBeLessThan(28);
  await tap(lab.getByRole("button", { name: "기존 Canvas2D" }));
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
  noEconomyCalls(page);
});

test("생물 3차 시안은 자연 보드 5종에서 오류 없이 살아 움직이고, 2차로 되돌아간다", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "viewport-independent");
  // the suite runs with reduced motion, which keeps only a few calm bodies on purpose; this checks the full set
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (/webgl|shader|program|INVALID_/i.test(m.text()) && m.type() === "error") problems.push(m.text()); });
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
  const visible = () => page.evaluate(() => (window as unknown as { __yachtlabCreatures?: { visibleNow: number } }).__yachtlabCreatures?.visibleNow ?? 0);
  // the boards of the game bring their own bodies (the third set); the choice is for the scenes they replaced
  await tap(lab.getByRole("button", { name: "바다", exact: true }));
  await expect(lab.getByRole("button", { name: "생물 3차 시안" })).toHaveCount(0);
  await expect.poll(visible, { timeout: 20000 }).toBeGreaterThan(5);
  await tap(lab.getByRole("button", { name: "바다 (이전 그림)", exact: true }));
  await tap(lab.getByRole("button", { name: "생물 3차 시안" }));
  for (const board of ["바다 (이전 그림)", "심해 (이전 그림)", "숲 (이전 그림)", "초원 (이전 그림)", "꽃밭 (이전 그림)"]) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await expect.poll(visible, { timeout: 20000 }).toBeGreaterThan(5);
    await expect(page.getByTestId("ngx-error")).toHaveCount(0);
  }
  await tap(lab.getByRole("button", { name: "생물 2차 시안" }));
  await expect.poll(visible, { timeout: 20000 }).toBeGreaterThan(0);
  await expect(page.getByTestId("ngx-error")).toHaveCount(0);
  expect(problems).toEqual([]);
});

const WORLDS = ["심해", "숲", "초원", "꽃밭", "바다", "화산", "얼음", "사막", "벚꽃길", "오로라", "우주", "수묵 산수", "황금 보물창고", "디저트 카페 식탁보", "크리스마스", "폭풍", "초록 펠트", "파랑 펠트", "보라 펠트", "빨강 펠트", "모래 펠트", "네이비 벨벳", "오크 나무", "월넛 나무", "갈색 가죽", "검정 가죽", "대리석", "황금", "실버 플레이트", "브론즈 플레이트", "해도", "네온", "네온 시티", "아케이드", "가산수 정원"];
for (const [k, boards] of parts(WORLDS, 18).entries()) test(`게임의 3D 배경과 후보 7종은 가벼운 방식에서 오류가 없다 (${k + 1}, ${boards[0]}부터)`, async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "viewport-independent");
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (/webgl|shader|program|INVALID_/i.test(m.text()) && m.type() === "error") problems.push(m.text()); });
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
  for (const board of boards) {
    await tap(lab.getByRole("button", { name: board, exact: true }));
    if (["네온 시티", "브론즈 플레이트", "우주", "오로라", "아케이드", "화산", "황금"].includes(board)) await tap(page.getByTestId("ngx-world-new"));
    else await expect(page.getByTestId("ngx-world")).toHaveCount(0); // the board in use is the 3D place itself
    await expect(page.getByTestId("ngx-world-stats")).toContainText("가벼움", { timeout: 60000 });
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("ngx-error")).toHaveCount(0);
  }
  expect(problems).toEqual([]);
});

test("3D 배경은 고품질 방식에서도 오류가 없고, 이전 그림과 나란히 볼 수 있다", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "viewport-independent");
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (/webgl|shader|program|INVALID_/i.test(m.text()) && m.type() === "error") problems.push(m.text()); });
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  await tap(lab.getByRole("button", { name: "품질 낮음" }));
  await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
  await tap(lab.getByRole("button", { name: "심해", exact: true }));
  await tap(page.getByTestId("ngx-tier-full"));
  await expect(page.getByTestId("ngx-world-stats")).toContainText("고품질", { timeout: 60000 });
  await tap(page.getByTestId("ngx-world-yacht"));
  await tap(page.getByTestId("ngx-roll"));
  await tap(page.getByTestId("ngx-tier-auto"));
  await tap(lab.getByRole("button", { name: "심해 (이전 그림)", exact: true }));
  await expect(page.getByTestId("ngx-world-stats")).toHaveCount(0);
  await tap(page.getByTestId("ngx-world-split"));
  await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toHaveCount(2, { timeout: 60000 });
  await tap(page.getByTestId("ngx-world-now"));
  await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
  await expect(page.getByTestId("ngx-error")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("WebGL2를 쓸 수 없으면 기존 Canvas2D 보드판으로 남고 안내가 보인다", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // only the next-generation probe and layer ask for webgl2 + float targets; refusing webgl2 everywhere also sends the dice table to its 2.5D fallback
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...a: unknown[]) {
      if (type === "webgl2") return null;
      return (orig as (...x: unknown[]) => unknown).call(this, type, ...a);
    } as typeof orig;
  });
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  await expect(page.getByTestId("ngx-fallback")).toBeVisible({ timeout: 40000 });
  await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
  await expect(page.getByTestId("ngx-lab").getByRole("button", { name: "차세대 WebGL2" })).toBeDisabled();
});

/**
 * ART-NEXT-2 level rule: Lv.1 is a still world, Lv.2 is the same world moving, Lv.3 the same world reacting. Technical form: at Lv.1 the frame does not
 * change over time, and the Lv.2 frame keeps the Lv.1 composition (compared coarsely, so only the large-scale picture counts, not the motion in the detail).
 */
// DEVOPS-8: one test per board. A single test looped over every board, so its one fixed budget had to grow with each board added to the lab (36 boards ran
// 160 s alone locally and hit the 240 s cap on loaded CI runners, #637 and #643). Each board now has its own budget, so cost per test stays constant, a
// failure names its board, and the budget is not a function of the board count.
// The lab page is opened once and shared (serial), so the per-board cost is the board's own, not a page load and a lab start each.
test.describe("레벨 규칙(보드별)", () => {
  test.describe.configure({ mode: "serial" });
  let page: Page, ctx: BrowserContext;
  test.beforeAll(async ({ browser }, info) => {
    if (info.project.name !== "desktop") return; // the level rule does not depend on the viewport: one project is enough, and software GL frames are expensive
    ctx = await browser.newContext({ baseURL: info.project.use.baseURL });
    page = await ctx.newPage();
    await page.route(/workers\.dev|\/api\//, (route) => route.abort());
    await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
    await page.goto("?lab=1#cosmetics-lab");
    await tap(page.getByTestId("ngx-start"));
    const lab = page.getByTestId("ngx-lab");
    await expect(lab).toBeVisible();
    await tap(lab.getByRole("button", { name: "품질 낮음" }));
    await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
  });
  test.afterAll(async () => { await ctx?.close(); });
for (const board of BOARDS) {
  test(`Lv.1은 멈춘 화면이고 Lv.2·Lv.3은 같은 배경을 유지한다 — ${board}`, async ({}, info) => {
    test.skip(info.project.name !== "desktop", "viewport-independent");
    test.setTimeout(90000);
    const sharp = (await import("sharp")).default;
    const coarse = async () => {
      const buf = await page.locator(".ngx-stage canvas.nextgfx-canvas").first().screenshot();
      return sharp(buf).resize(16, 16, { fit: "fill", kernel: "cubic" }).removeAlpha().raw().toBuffer();
    };
    const diff = (a: Buffer, b: Buffer) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
    const lab = page.getByTestId("ngx-lab");
    await tap(lab.getByRole("button", { name: board, exact: true }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await tap(lab.getByRole("button", { name: "Lv.1", exact: true }));
    await page.waitForTimeout(500);
    let a = await coarse(), calm = 0;
    for (let k = 0; k < 60 && calm < 4; k++) { await page.waitForTimeout(400); const n = await coarse(); calm = diff(a, n) < 1 ? calm + 1 : 0; a = n; }
    expect(calm, `${board} never settled`).toBeGreaterThanOrEqual(4);
    const still = diff(a, await coarse());
    await tap(lab.getByRole("button", { name: "Lv.2", exact: true }));
    await page.waitForTimeout(300);
    // a second frame only when the first differs: a lightning flash or a light sweep is motion, not a different background
    let lv2 = diff(a, await coarse());
    if (lv2 >= 12) lv2 = Math.min(lv2, diff(a, await page.waitForTimeout(500).then(coarse)));
    await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
    await page.waitForTimeout(300);
    let lv3 = diff(a, await coarse());
    if (lv3 >= 12) lv3 = Math.min(lv3, diff(a, await page.waitForTimeout(500).then(coarse)));
    console.log(`${board}: still ${still.toFixed(1)}, lv2 ${lv2.toFixed(1)}, lv3 ${lv3.toFixed(1)}`);
    expect(still, `${board} Lv.1 must not move (${still})`).toBeLessThan(1);
    expect(lv2, `${board} Lv.2 must keep the Lv.1 composition (${lv2})`).toBeLessThan(12);
    expect(lv3, `${board} Lv.3 must keep the Lv.1 composition (${lv3})`).toBeLessThan(12);
  });
}
});

/* ART-RESET-1 art pack lab: kept in this file because it drives WebGL2 on the CI software renderer, so it must run in the alone-phase (DEVOPS-8, GFX_SPECS) of the shard that already runs this file. */
test.describe("아트 팩 연구실", () => {

  /** A solid or patterned PNG made in the test (no image library needed): `px(x, y)` returns r, g, b, a. */
  function png(w: number, h: number, px: (x: number, y: number) => [number, number, number, number]): Buffer {
    const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (type: string, data: Buffer) => { const t = Buffer.concat([Buffer.from(type), data]); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([len, t, c]); };
    const raw = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1); raw[o] = 0; raw.set(px(x, y), o + 1 + x * 4); }
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  }

  /**
   * ART-RESET-1 (admin art pack lab): technical checks only. The lab starts on request, the test packs draw in all three themes and every comparison mode
   * without a shader, pack or context error, the dice events reach the layer, files picked in the lab become a pack (with and without a manifest) and a bad
   * pack is reported rather than crashing. How anything looks is the OWNER's call (VERIFY-SPLIT); CI renders in software, so no frame rate is asserted.
   */
  test("아트 팩 연구실은 켜기 전에는 그리지 않고, 세 테마와 비교 방식이 모두 오류 없이 그려진다", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "viewport-independent");
    await page.goto("?lab=1&labitem=artpack#cosmetics-lab");
    await expect(page.getByTestId("apl-lab-idle")).toBeVisible({ timeout: 40000 });
    await expect(page.locator(".nextgfx-canvas")).toHaveCount(0);
    await tap(page.getByTestId("apl-start"));
    const lab = page.getByTestId("apl-lab");
    await expect(lab).toBeVisible();
    // ART-PIPELINE-1: the art production center is part of the lab. 심해 has a recorded run (run 1, candidates discarded) in art-packs/deep_sea/runs.json;
    // a theme with no run says how to ask for candidates.
    await expect(page.getByTestId("apc")).toBeVisible();
    await expect(page.getByTestId("apc-dirs")).toBeVisible();
    await tap(lab.getByRole("button", { name: "품질 낮음" }));
    await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
    for (const theme of ["심해", "벚꽃", "대리석"]) {
      await tap(lab.getByRole("button", { name: theme, exact: true }));
      if (theme === "벚꽃") await expect(page.getByTestId("apc-empty")).toContainText("아트 후보 만들어 줘");
      for (const mode of ["하나만 보기", "팩 비교(왼쪽 | 오른쪽)", "Lv.1 | Lv.2 | Lv.3"]) {
        await tap(lab.getByRole("button", { name: mode, exact: true }));
        await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
        await page.waitForTimeout(250);
        await expect(page.getByTestId("apl-error")).toHaveCount(0);
      }
    }
    // the test chart reports its parts: 3 sprites, 3 emitters, 2 overlays; the estimate and the call count are shown
    await tap(lab.getByRole("button", { name: "하나만 보기", exact: true }));
    await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
    await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabArtPack: { stats: () => { sprites: number; emitters: number; overlays: number } | null } }).__yachtlabArtPack.stats()?.sprites), { timeout: 20000 }).toBe(3);
    const st = await page.evaluate(() => (window as unknown as { __yachtlabArtPack: { stats: () => { emitters: number; overlays: number; drawCalls: number } } }).__yachtlabArtPack.stats());
    expect(st.emitters).toBe(3);
    expect(st.overlays).toBe(2);
    expect(st.drawCalls).toBeGreaterThan(8);
    await expect(page.getByTestId("apl-mb")).toContainText("MB");
    // dice events at Lv.3 are taken without error
    await page.evaluate(() => {
      const tray = document.querySelector(".ngx-stage .dice-tray-area, .ngx-stage .dice-row") ?? document.querySelector(".ngx-stage section")!;
      const r = tray.getBoundingClientRect();
      const emit = (window as unknown as { __yachtlabArtPack: { emitFx: (e: unknown) => void } }).__yachtlabArtPack.emitFx;
      for (const [type, fx, fy] of [["roll", 0.5, 0.5], ["trail", 0.4, 0.5], ["trail", 0.45, 0.52], ["impact", 0.5, 0.5], ["land", 0.55, 0.5], ["yacht", 0.5, 0.5]] as const) emit({ type, x: r.left + fx * r.width, y: r.top + fy * r.height, strength: 12, id: 1 });
    });
    await page.waitForTimeout(500);
    await expect(page.getByTestId("apl-error")).toHaveCount(0);
    expect((page as unknown as { calls: string[] }).calls.filter((u) => /economy|draw|wallet|shop/.test(u))).toEqual([]);
  });

  /**
   * ART-NEXT-GENERATION-1: creatures, special moments, old-vs-new comparison and board sizes work without a shader, pack or context error (technical checks only).
   */
  test("생물·주요 연출·기존 보드판 비교·보드 크기가 오류 없이 동작한다", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "viewport-independent");
    await page.goto("?lab=1&labitem=artpack#cosmetics-lab");
    await tap(page.getByTestId("apl-start"));
    const lab = page.getByTestId("apl-lab");
    await tap(lab.getByRole("button", { name: "품질 낮음" }));
    await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await tap(lab.getByRole("button", { name: "하나만 보기", exact: true }));
    await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
    type Handle = { stats: () => { actorDefs: number; actorStats: { seconds: number } | null; moments: number } | null; views: () => { id: string; level: number }[]; emitFx: (e: unknown) => void };
    const stats = () => page.evaluate(() => (window as unknown as { __yachtlabArtPack: Handle }).__yachtlabArtPack.stats());
    await expect.poll(async () => (await stats())?.actorDefs, { timeout: 30000 }).toBe(2);
    await expect.poll(async () => (await stats())?.actorStats?.seconds ?? 0, { timeout: 20000 }).toBeGreaterThan(0);
    await expect(page.getByTestId("apl-actors")).toContainText("관측");
    // a special moment reaches the pack (the game's own yacht event) and the buttons are only usable at Lv.3
    await page.evaluate(() => (window as unknown as { __yachtlabArtPack: Handle }).__yachtlabArtPack.emitFx({ type: "yacht", x: 0, y: 0, strength: 1, id: 1 }));
    await expect.poll(async () => (await stats())?.moments ?? 0, { timeout: 20000 }).toBeGreaterThan(0);
    await expect(page.getByTestId("apl-moment-yacht")).toBeEnabled();
    const before = (await stats())?.moments ?? 0;
    await tap(page.getByTestId("apl-moment-keep"));
    await expect.poll(async () => (await stats())?.moments ?? 0, { timeout: 20000 }).toBeGreaterThan(before);
    await tap(lab.getByRole("button", { name: "Lv.1", exact: true }));
    await expect(page.getByTestId("apl-moment-yacht")).toBeDisabled();
    await expect.poll(async () => (await stats())?.actorStats ?? null, { timeout: 20000 }).toBeNull();
    // the board's existing scene beside the pack
    await tap(lab.getByRole("button", { name: "Lv.2", exact: true }));
    await tap(lab.getByRole("button", { name: "기존 보드판 | 아트 팩", exact: true }));
    await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabArtPack: Handle }).__yachtlabArtPack.views().map((v) => v.id).join(",")), { timeout: 20000 }).toBe("legacy,deep_sea.diag-a");
    await page.waitForTimeout(600);
    await expect(page.getByTestId("apl-error")).toHaveCount(0);
    // three candidates side by side, and another dice from the catalog on the same board
    await tap(lab.getByRole("button", { name: "시안 3개 비교", exact: true }));
    await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabArtPack: Handle }).__yachtlabArtPack.views().length), { timeout: 20000 }).toBe(3);
    const diceOptions = await page.getByTestId("apl-dice").locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
    expect(diceOptions.length).toBeGreaterThan(3);
    await page.getByTestId("apl-dice").selectOption(diceOptions[1]);
    await page.getByTestId("apl-dice-level").selectOption("3");
    await page.waitForTimeout(500);
    await expect(page.getByTestId("apl-error")).toHaveCount(0);
    // board sizes
    await tap(lab.getByRole("button", { name: "폰 세로(약 360×300)" }));
    const box = await page.getByTestId("apl-stage").boundingBox();
    expect(box!.width).toBeLessThanOrEqual(361);
    await page.waitForTimeout(400);
    await expect(page.getByTestId("apl-error")).toHaveCount(0);
  });

  test("고른 파일은 팩이 된다: manifest 없이 이름 규칙으로, 기반 그림이 없으면 오류로 알려 준다", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "viewport-independent");
    await page.goto("?lab=1&labitem=artpack#cosmetics-lab");
    await tap(page.getByTestId("apl-start"));
    const lab = page.getByTestId("apl-lab");
    await tap(lab.getByRole("button", { name: "품질 낮음" }));
    await tap(lab.getByRole("button", { name: "해상도 ×0.5" }));
    await tap(lab.getByRole("button", { name: "대리석", exact: true }));
    await expect(page.locator(".ngx-stage canvas.nextgfx-canvas")).toBeVisible({ timeout: 60000 });
    await tap(lab.getByRole("button", { name: "하나만 보기", exact: true }));
    await tap(lab.getByRole("button", { name: "Lv.3", exact: true }));
    const grey = (v: number) => (): [number, number, number, number] => [v, v, v, 255];
    await page.getByTestId("apl-files").setInputFiles([
      { name: "base.png", mimeType: "image/png", buffer: png(160, 100, (x, y) => [60 + x, 90 + y, 140, 255]) },
      { name: "depth.png", mimeType: "image/png", buffer: png(80, 50, (x) => [x * 3, x * 3, x * 3, 255]) },
      { name: "interact.png", mimeType: "image/png", buffer: png(80, 50, grey(255)) },
      { name: "sprite-a.png", mimeType: "image/png", buffer: png(32, 64, (x, y) => (Math.hypot(x - 16, y - 20) < 14 ? [220, 200, 120, 255] : [0, 0, 0, 0])) },
      { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a picture") },
    ]);
    await expect(page.getByTestId("apl-pack").filter({ hasText: "내 파일" })).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId("apl-info")).toContainText("manifest.json");
    await expect(page.getByTestId("apl-info")).toContainText("notes.txt");
    await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabArtPack: { views: () => { id: string }[] } }).__yachtlabArtPack.views()[0]?.id)).toBe("marble.files");
    await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabArtPack: { stats: () => { sprites: number } | null } }).__yachtlabArtPack.stats()?.sprites)).toBe(1);
    await expect(page.getByTestId("apl-error")).toHaveCount(0);

    // a folder of files without a base picture is reported, not drawn
    await page.getByTestId("apl-files").setInputFiles([{ name: "depth.png", mimeType: "image/png", buffer: png(8, 8, grey(100)) }]);
    await expect(page.getByTestId("apl-pack").filter({ hasText: "base.png" }).first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId("apl-info")).toContainText("오류");
  });

});

test("보드판은 분류와 검색으로 고르고, 기술 설정은 접혀 있다", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "a phone has one picker instead");
  await page.goto("?lab=1#cosmetics-lab");
  await tap(page.getByTestId("ngx-start"));
  const lab = page.getByTestId("ngx-lab");
  const boards = lab.getByRole("group", { name: "보드판", exact: true });
  // the first group is nature; the older drafts sit in their own group and are not shown until it is picked
  const seen = (name: string) => boards.getByRole("button", { name, exact: true }).evaluate((el) => el.getBoundingClientRect().width > 4);
  expect(await seen("심해")).toBe(true);
  expect(await seen("가산수 정원 (1차 시안)")).toBe(false);
  await tap(lab.getByRole("button", { name: /^지난 시안/ }));
  expect(await seen("가산수 정원 (1차 시안)")).toBe(true);
  expect(await seen("심해")).toBe(false);
  // search spans every group
  await lab.getByRole("searchbox", { name: "보드판 검색" }).fill("천국");
  expect(await seen("천국")).toBe(true);
  expect(await seen("심해")).toBe(false);
  // technical settings are folded until opened
  const fold = page.getByTestId("ngx-fold-advanced");
  await expect(fold).toHaveAttribute("data-open", "false");
  await tap(fold.getByRole("button", { name: /그래픽 설정·성능/ }));
  await expect(fold).toHaveAttribute("data-open", "true");
});

test("연구실은 고른 화면 하나만 보여 주고, 새 후보와 지난 자료를 메뉴에서 나눈다", async ({ page }, info) => {
  await page.goto("?lab=1#cosmetics-lab");
  await expect(page.getByTestId("ngx-lab-idle")).toBeVisible({ timeout: 40000 });
  await expect(page.getByTestId("crane-lab")).toHaveCount(0);
  await expect(page.getByTestId("chat-stage")).toHaveCount(0);
  const nav = page.getByRole("navigation", { name: "꾸미기 미리보기 메뉴" });
  const pick = (id: string) => (info.project.name === "mobile" ? page.getByTestId("lab-item-select").selectOption(id) : nav.locator(`[data-item="${id}"]`).click());
  await pick("chat");
  await expect(page.getByTestId("chat-stage")).toBeVisible();
  await expect(page.getByTestId("ngx-lab-idle")).toHaveCount(0);
  // the pick is in the address, so a reload comes back to it
  await page.reload();
  await expect(page.getByTestId("chat-stage")).toBeVisible();
  // the older drafts have their own entry and open on the older drafts
  await pick("board-past");
  const lab = page.getByTestId("ngx-lab");
  await expect(lab.getByRole("group", { name: "보드판", exact: true }).locator('[aria-pressed="true"]')).toHaveText(/1차 시안|이전 그림/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
