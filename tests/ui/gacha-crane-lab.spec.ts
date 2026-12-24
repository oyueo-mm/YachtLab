import { expect, test, type Locator } from "@playwright/test";

/** Press through the DOM: on a phone another lab panel's overflowing content can sit over the controls and block a real pointer click. */
const tap = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

/**
 * GACHA-CRANE (admin lab prototype): technical checks only — the stage draws, the input works and lets go, the capsule is never opened by
 * itself, no request goes to the economy, nothing overflows. How it looks, sounds and feels is the OWNER's call (VERIFY-SPLIT).
 */
type Crane = { state: { phase: string; gx: number; gz: number; vx: number; vz: number; frames: number; touched: boolean; stick: { x: number; y: number } }; stage: { state: string; progress: number } | null };
const st = (page: import("@playwright/test").Page) => page.evaluate(() => { const c = (window as unknown as { __crane: Crane }).__crane; return { ...c.state, reveal: c.stage?.state ?? null }; });

/** The long interaction tests need a real GPU or a lot of patience (software rendering runs the sim in slow motion): run them with CRANE_FULL=1. CI runs the smoke tests. */
const FULL = !!process.env.CRANE_FULL;
/**
 * A test that only runs with CRANE_FULL is declared skipped up front: `test.skip()` inside the body runs after beforeEach,
 * so on CI each of them still opened the whole lab (20-50 s under software rendering, 40 s timeout) before skipping, and one
 * of them timed out there. Nothing that CI asserted changes (they were all skipped on CI).
 */
const fullOnly = FULL ? test : test.skip;

/** Tests that only run with CRANE_FULL=1 (and the desktop-only ones on a phone) are skipped here, BEFORE the lab is opened: a skip inside the test body runs after this hook, so on CI each of them still paid for opening the whole lab (20-50 s under software rendering against a 40 s limit) and the last one in a shard timed out (browser (4), "10연 C: 캡슐을 하나 눌러 열면"). */
const FULL_ONLY = /키보드로 집게가|조이스틱을 끌면|스크린 리더용|^10연 [ABC]: 열면|^10연 C: 캡슐을 하나/;
const DESKTOP_ONLY = /키보드로 집게가|조이스틱을 끌면|스크린 리더용|^10연 [AB]: 열면/;
test.beforeEach(async ({ page, isMobile }) => {
  const title = test.info().title;
  test.skip(!FULL && FULL_ONLY.test(title), "CRANE_FULL=1 일 때만");
  test.skip(isMobile && DESKTOP_ONLY.test(title), "데스크톱만");
  test.setTimeout(170000); // the hook counts toward the test timeout
  const calls: string[] = [];
  await page.route(/workers\.dev|\/api\//, (route) => { calls.push(route.request().url()); return route.abort(); });
  (page as unknown as { calls: string[] }).calls = calls;
  await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1"));
  await page.goto("?lab=1&labitem=crane#cosmetics-lab");
  await expect(page.getByTestId("crane-lab")).toBeVisible({ timeout: 40000 });
  // the machine only starts on a press, so opening the lab doesn't load the other lab panels' pages
  await expect(page.locator("[data-testid=crane-lab] canvas")).toHaveCount(0);
  // software rendering on CI is several times slower than a GPU: the small low-quality stage keeps the smoke tests inside the shard budget
  await tap(page.getByRole("button", { name: "낮음" }));
  await tap(page.getByRole("button", { name: "폰 가로" }));
  await page.addStyleTag({ content: ".lab-nav{position:static !important}" }); // the sticky lab menu can cover the button
  // another lab panel's effect stage overlaps this button on a phone, so press it through the DOM
  await page.getByTestId("crane-start").evaluate((el) => (el as HTMLElement).click());
  await expect(page.locator("[data-testid=crane-lab] canvas")).toBeVisible({ timeout: 90000 });
});

fullOnly("기계가 그려지고 키보드로 집게가 움직이며 손을 떼면 멈춘다", async ({ page, isMobile }) => {
  test.skip(isMobile || !FULL, "상세 조작 시험: CRANE_FULL=1 일 때만(CI의 소프트웨어 렌더링은 너무 느리다, 로직은 vitest가 본다)");
  test.setTimeout(120000);
  const lab = page.getByTestId("crane-lab");
  await expect(lab).toHaveAttribute("data-phase", "idle", { timeout: 30000 });
  const a = await st(page); expect(a.frames).toBeGreaterThan(2);
  await page.evaluate(() => (document.querySelector(".crane-canvas") as HTMLElement).focus());
  // software rendering runs the simulation in slow motion, so wait for the movement instead of a fixed time
  await page.keyboard.down("d");
  const waitFor = async (ok: (s: Awaited<ReturnType<typeof st>>) => boolean, tries = 14) => { let s = await st(page); for (let i = 0; i < tries && !ok(s); i++) { await page.waitForTimeout(1500); s = await st(page); } return s; };
  const moving = await waitFor((s) => s.gx > a.gx + 0.08);
  expect(moving.gx).toBeGreaterThan(a.gx + 0.08); expect(moving.vx).toBeGreaterThan(0.1);
  await page.keyboard.up("d");
  expect(Math.abs((await waitFor((s) => Math.abs(s.vx) < 0.02)).vx)).toBeLessThan(0.02);
  // leaving the window while a key is down must not leave the claw running
  await page.keyboard.down("a"); expect((await waitFor((s) => s.vx < -0.1)).vx).toBeLessThan(-0.1); await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  expect(Math.abs((await waitFor((s) => Math.abs(s.vx) < 0.02)).vx)).toBeLessThan(0.02); await page.keyboard.up("a");
  // the WebGL back buffer is cleared after presenting, so judge the pixels the page actually showed
  const png = (await page.locator("[data-testid=crane-lab] canvas").screenshot()).toString("base64");
  const px = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const t = document.createElement("canvas"); t.width = 64; t.height = 48; const g = t.getContext("2d")!; g.drawImage(img, 0, 0, 64, 48); const d = g.getImageData(0, 0, 64, 48).data;
    let s = 0, s2 = 0; for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; s += v; s2 += v * v; } const n = d.length / 4; return { sd: Math.sqrt(s2 / n - (s / n) ** 2) };
  }, png);
  expect(px.sd).toBeGreaterThan(8); // not a blank or flat canvas
});

fullOnly("조이스틱을 끌면 집게가 움직이고, 손을 떼거나 취소하면 입력이 남지 않는다", async ({ page, isMobile }) => {
  test.skip(isMobile || !FULL, "상세 조작 시험: CRANE_FULL=1 일 때만(CI의 소프트웨어 렌더링은 너무 느리다, 로직은 vitest가 본다)");
  test.setTimeout(120000);
  const lab = page.getByTestId("crane-lab");
  await expect(lab).toHaveAttribute("data-phase", "idle", { timeout: 40000 });
  await page.getByTestId("crane-host").scrollIntoViewIfNeeded();
  const a = await st(page);
  const at = () => page.evaluate(() => { const c = (window as unknown as { __crane: { project: (v: unknown) => { x: number; y: number; r: DOMRect }; controls: { stickWorld: () => unknown } } }).__crane; const s = c.project(c.controls.stickWorld()); return { x: s.r.left + s.x, y: s.r.top + s.y }; });
  const waitFor = async (ok: (s: Awaited<ReturnType<typeof st>>) => boolean, tries = 16) => { let s = await st(page); for (let i = 0; i < tries && !ok(s); i++) { await page.waitForTimeout(1500); s = await st(page); } return s; };
  const p = await at();
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 70, p.y, { steps: 6 });
  const moving = await waitFor((s) => s.gx > a.gx + 0.08);
  expect(moving.gx).toBeGreaterThan(a.gx + 0.08); expect(moving.stick.x).toBeGreaterThan(0.5);
  await page.mouse.up();
  const rest = await waitFor((s) => Math.abs(s.vx) < 0.02 && Math.abs(s.stick.x) < 0.01);
  expect(Math.abs(rest.vx)).toBeLessThan(0.02); expect(Math.abs(rest.stick.x)).toBeLessThan(0.01);
  // a cancelled pointer (a touch taken over by the system) must not keep the stick pushed
  const q = await at(); await page.mouse.move(q.x, q.y); await page.mouse.down(); await page.mouse.move(q.x - 70, q.y, { steps: 4 });
  await waitFor((s) => s.stick.x < -0.3);
  await page.evaluate(() => { const c = document.querySelector(".crane-canvas")!; c.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, bubbles: true })); });
  const after = await waitFor((s) => Math.abs(s.stick.x) < 0.01);
  expect(Math.abs(after.stick.x)).toBeLessThan(0.01); await page.mouse.up();
});

test("캡슐은 저절로 열리지 않고, 눌러야 열려 상품과 희귀도·새 상품 표시가 나온다", async ({ page }) => {
  test.setTimeout(170000);
  const lab = page.getByTestId("crane-lab");
  await tap(lab.getByRole("group", { name: "희귀도" }).getByRole("button", { name: "전설" }));
  await tap(page.getByRole("button", { name: "캡슐 화면으로 바로" }));
  await expect(lab).toHaveAttribute("data-reveal", "sealed", { timeout: 90000 });
  await page.waitForTimeout(2500);
  await expect(lab).toHaveAttribute("data-reveal", "sealed"); // no auto-open
  await expect(page.locator(".crane-result")).toHaveCount(0);
  if (FULL) { // pressing the capsule itself
    await page.getByTestId("crane-host").scrollIntoViewIfNeeded();
    const box = (await page.getByTestId("crane-host").boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.45);
  } else { const sr = page.getByRole("button", { name: "캡슐 열기" }); await sr.focus(); await sr.press("Enter"); }
  await expect(lab).toHaveAttribute("data-reveal", "shown", { timeout: 90000 });
  const card = page.locator(".crane-result");
  await expect(card).toBeVisible(); await expect(card).toContainText("전설"); await expect(card).toContainText("NEW");
  expect(await page.locator(".crane-result button").count()).toBe(2);
  await expect(card.getByRole("button", { name: /돌아가기/ })).toBeVisible(); await expect(card.getByRole("button", { name: /한 번 더/ })).toBeVisible();
  if (FULL) { await card.getByRole("button", { name: /돌아가기/ }).click(); await expect(lab).toHaveAttribute("data-phase", "idle", { timeout: 60000 }); }
});

fullOnly("스크린 리더용 버튼과 중복 표시", async ({ page, isMobile }) => {
  test.skip(isMobile || !FULL, "상세 조작 시험: CRANE_FULL=1 일 때만(CI의 소프트웨어 렌더링은 너무 느리다, 로직은 vitest가 본다)");
  const lab = page.getByTestId("crane-lab");
  await lab.getByLabel(/이미 가진/).check();
  await lab.getByRole("group", { name: "희귀도" }).getByRole("button", { name: "일반" }).click();
  await tap(page.getByRole("button", { name: "캡슐 화면으로 바로" }));
  // a screen-reader / keyboard user opens the capsule from the (visually hidden) button
  const sr = page.getByRole("button", { name: "캡슐 열기" }); await sr.focus(); await sr.press("Enter");
  await expect(lab).toHaveAttribute("data-reveal", "shown", { timeout: 20000 });
  await expect(page.locator(".crane-refund")).toContainText("+25");
});

for (const v of ["A", "B", "C"] as const) {
  test(`10연 ${v}: 열면 열 개가 결과 칸에 모이고 서버 요청은 없다`, async ({ page, isMobile }) => {
    test.skip(!FULL || (isMobile && v !== "C"), "10연 전체 흐름: CRANE_FULL=1 일 때만");
    test.setTimeout(150000);
    const lab = page.getByTestId("crane-lab");
    await tap(lab.getByRole("button", { name: "낮음" })); // software rendering: the low tier keeps CI inside its time budget
    await tap(lab.getByRole("button", { name: `10연 ${v}`, exact: true }));
    const host = page.getByTestId("ten-host"); await expect(host).toBeVisible({ timeout: 30000 });
    await host.scrollIntoViewIfNeeded();
    const box = (await host.boundingBox())!;
    if (v === "A") await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.42);
    if (v === "B") { await page.getByRole("button", { name: "뽑기 시작" }).click(); await page.getByRole("button", { name: "건너뛰기" }).click(); await page.getByRole("button", { name: "모두 열기" }).click(); }
    if (v === "C") await page.getByRole("button", { name: "모두 열기" }).click();
    await expect(host).toHaveAttribute("data-opened", "10", { timeout: 90000 });
    await expect(page.locator("[data-testid=ten-grid] .crane-tile:not(.empty)")).toHaveCount(10);
    // a tile opens the item for a closer look
    await page.locator("[data-testid=ten-grid] .crane-tile").first().click();
    await expect(page.locator(".crane-result")).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: /돌아가기/ }).click(); await expect(page.locator(".crane-result")).toHaveCount(0);
    expect((page as unknown as { calls: string[] }).calls.filter((u) => /draw|economy|wallet/.test(u))).toEqual([]);
  });
}

test("가로 넘침 없음", async ({ page }) => {
  test.setTimeout(120000);
  await tap(page.getByRole("button", { name: "폰 세로" }));
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

fullOnly("10연 C: 캡슐을 하나 눌러 열면 그 상품만 단독 공개되고 돌아오면 트레이에 나머지가 남는다", async ({ page }) => {
  test.skip(!FULL, "10연 전체 흐름: CRANE_FULL=1 일 때만");
  test.setTimeout(150000);
  const lab = page.getByTestId("crane-lab");
  await tap(lab.getByRole("button", { name: "낮음" }));
  await tap(lab.getByRole("button", { name: "10연 C", exact: true }));
  const host = page.getByTestId("ten-host"); await expect(host).toBeVisible({ timeout: 30000 });
  await expect(host).toHaveAttribute("data-opened", "0");
  { const b = page.getByRole("button", { name: "캡슐 3 열기" }); await b.focus(); await b.press("Enter"); }
  await expect(page.locator(".crane-result")).toBeVisible({ timeout: 60000 });
  await expect(host).toHaveAttribute("data-opened", "1");
  await page.getByRole("button", { name: /돌아가기/ }).click();
  await expect(page.locator(".crane-result")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "캡슐 3 열기" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "캡슐 4 열기" })).toHaveCount(1);
  await page.getByRole("button", { name: "모두 열기" }).click();
  await expect(host).toHaveAttribute("data-opened", "10", { timeout: 90000 });
  await expect(page.locator(".crane-sum")).toContainText("NEW");
});

test("새 그래픽 비교: 종류마다 현재·후보가 나란히 뜨고 넘치지 않는다", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL/i.test(m.text())) errors.push(m.text()); });
  await page.goto("?lab=1&labitem=graphics#cosmetics-lab");
  const lab = page.getByTestId("gfxm-lab");
  await expect(lab.locator("canvas")).toHaveCount(0); // nothing loads before a press
  await tap(lab.getByRole("button", { name: "주사위" }));
  await expect(lab.locator("[data-ready]")).toBeVisible({ timeout: 90000 });
  await lab.locator("[data-pick]").selectOption("aurora"); // another die at its top level: its shader compiles and the stage comes back
  await tap(lab.locator('[data-dlevel="3"]'));
  await expect(lab.locator('[data-dlevel="3"]')).toHaveAttribute("aria-pressed", "true");
  await expect(lab.locator("[data-ready]")).toBeVisible({ timeout: 90000 });
  await expect(lab.locator('[data-dview="land"]')).toBeDisabled(); // aurora has no landing effect of its own
  await lab.locator("[data-pick]").selectOption("thunder"); await expect(lab.locator("[data-ready]")).toBeVisible({ timeout: 90000 });
  await tap(lab.locator('[data-dview="land"]')); await expect(lab.getByTestId("gfxm-dice")).toHaveAttribute("data-view", "land");
  expect(errors).toEqual([]);
  await expect(lab.getByRole("button", { name: "이모티콘" })).toHaveCount(0); // emotes keep their hand-drawn style (OWNER, 2026-12-23)
  await tap(lab.getByRole("button", { name: "프로필 장식" }));
  await expect(lab.getByTestId("gfxm-medals").locator("figure")).toHaveCount(27);
  await lab.locator('[data-gfxm="bubble"]').evaluate((e: HTMLElement) => e.click());
  const bubbles = lab.getByTestId("gfxm-bubbles"); await expect(bubbles.locator("figure")).toHaveCount(15);
  await expect(bubbles.locator(".bubnext")).toHaveCount(45);
  // the text stays inside its bubble, and the pale neon text keeps its dark surface under the special lines
  expect(await bubbles.locator(".feed-msg").evaluateAll((all) => all.filter((m) => { const a = m.getBoundingClientRect(), b = m.querySelector(".feed-text")!.getBoundingClientRect(); return b.left < a.left - 1 || b.right > a.right + 1 || b.bottom > a.bottom + 1; }).length)).toBe(0);
  expect(await bubbles.locator(".bubble-neon").evaluateAll((all) => [...new Set(all.map((m) => getComputedStyle(m).backgroundColor))])).toEqual(["rgb(16, 19, 31)"]);
  await lab.locator('[data-gfxm="name"]').evaluate((e: HTMLElement) => e.click());
  await expect(lab.getByTestId("gfxm-names").locator("figure")).toHaveCount(14);
  // the letters are cut out of a picture or a gradient: with neither ("none") the name would be invisible
  expect(await lab.locator(".namenext b").evaluateAll((all) => all.filter((b) => !/url\(|gradient\(/.test(getComputedStyle(b).backgroundImage)).length)).toBe(0);
  // plates and emblems stay inside the page, and every plate holds its text
  const titles = lab.getByTestId("gfxm-titles"); await expect(titles.locator("figure")).toHaveCount(36);
  expect(await titles.locator(".titlenext").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 6 || e.getBoundingClientRect().right > innerWidth).length)).toBe(0);
  await lab.locator('[data-gfxm="fx"]').evaluate((e: HTMLElement) => e.click());
  const fx = lab.getByTestId("gfxm-fx"); await expect(fx.locator("canvas[data-ready]")).toHaveCount(1);
  for (const id of ["galaxy", "coins"]) { await lab.locator(`[data-fx="${id}"]`).evaluate((e: HTMLElement) => e.click()); await expect(fx.locator("canvas[data-ready]")).toHaveCount(1); }
  await expect.poll(() => fx.locator("canvas").evaluate((c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect((page as unknown as { calls: string[] }).calls.filter((u) => /economy|draw|shop/.test(u))).toEqual([]);
});

test("입체 공간: 실제 주사위 아래에 그려지고 품질·단계·현재 보드판을 오가도 오류가 없다", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  // leave the running machine through the lab's own menu (a page load would stop it by itself), keeping a hold of its engine to see that it stopped
  await page.evaluate(() => { const w = window as unknown as { __crane: unknown; __left: unknown }; w.__left = w.__crane; });
  await page.locator('[data-item="graphics"]').evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("crane-lab")).toHaveCount(0);
  const lab = page.getByTestId("gfxm-lab"), state = () => page.evaluate(() => { const s = (window as unknown as { __yachtlabSpace?: { state: { frames: number; calls: number; loadMs: number; step: number } } }).__yachtlabSpace?.state; return s ? { ...s } : null; });
  await tap(lab.getByRole("button", { name: "입체 공간" }));
  await expect(lab.getByTestId("space-stage").locator(".nextgfx-canvas")).toBeVisible({ timeout: 60000 });
  // one live 3D stage at a time: the machine is gone with its screen and draws nothing behind this one
  const machine = () => page.evaluate(() => (window as unknown as { __left: { state: { frames: number } } }).__left.state.frames);
  const held = await machine();
  await tap(lab.locator('[data-tier="low"]')); // software rendering: the cheapest step is enough to prove the path
  await expect.poll(async () => { const s = await state(); return s?.step === 4 ? s.calls : 0; }, { timeout: 60000 }).toBeGreaterThan(5); // the low step's own frames
  await tap(lab.locator('[data-level="1"]'));
  await page.waitForTimeout(600);
  const a = (await state())!.frames; await page.waitForTimeout(700);
  expect((await state())!.frames).toBe(a); // Lv.1 is a still space: no frame is drawn
  await tap(lab.locator('[data-level="3"]'));
  await expect.poll(async () => (await state())!.frames, { timeout: 20000 }).toBeGreaterThan(a);
  await tap(lab.locator('[data-roll]'));
  await tap(lab.locator('[data-testid="space-lab"] [data-look="current"]'));
  await tap(lab.locator('[data-testid="space-lab"] [data-look="next"]'));
  await expect(lab.getByTestId("space-stage").locator(".nextgfx-canvas")).toBeVisible({ timeout: 60000 });
  expect(await machine()).toBe(held);
  await tap(lab.getByRole("button", { name: "주사위", exact: true }));
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
