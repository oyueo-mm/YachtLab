import { expect, test, type Page } from "@playwright/test";
import { withMotion } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * OWNER-FEEDBACK-1216 §2: in a product preview on a phone turned sideways the dice flew outside the board and, once they stopped, slid back inside it
 * or lay on top of one another. A throw is simulated for the tray it starts in; when the tray changes size in die edges while the dice are in the air
 * (a turn of the phone, a bar sliding away) the rest of the throw has to be planned again for the new tray. Headless Chromium + SwiftShader.
 */
// die edges per second a die can honestly travel (tests/dice-reflow-continuity.test.ts pins the tracks: fixed frame rate, first frame at the drawn pose, no step above 36/s)
const MAX_SPEED = 36;
const WINDOW_MS = 60;
const SAMPLE_SLACK_MS = 17; // the sampler may show the pose of the frame before its own
type Frame = { t: number; d: [number, number, number, number, number, number][]; pd: number[] | null; tray: number[] | null; b: { W: number; trayH: number } | null };

async function openDie(page: Page) {
  await page.route(/workers\.dev|\/api\//, (route) => route.abort());
  await page.goto("#shop");
  await page.getByRole("tab", { name: /^주사위/ }).first().click();
  await page.getByRole("button", { name: /자세히$/ }).nth(2).click();
  const dialog = page.getByRole("dialog", { name: /상세$/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".physical-dice[data-ready=true]")).toBeVisible({ timeout: 20_000 });
  return dialog;
}

for (const [from, to] of [
  [{ width: 915, height: 412 }, { width: 640, height: 412 }],
  [{ width: 915, height: 300 }, { width: 915, height: 412 }],
] as const)
  test(`가로 폰 상품 미리보기: 던지는 중 판이 ${from.width}×${from.height}→${to.width}×${to.height}로 바뀌어도 주사위는 판 안에서 날고 멈춘다`, async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "PC 프로젝트에서 폰 가로 크기로 확인");
    test.setTimeout(90_000);
    const ctx = await browser.newContext({ viewport: from, isMobile: true, hasTouch: true, deviceScaleFactor: 1, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
    const page = await ctx.newPage();
    try {
      await withMotion(page, "3d");
      const dialog = await openDie(page);
      // wait for the entrance throw to land, then record every frame of the next one
      await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabDice?: { table?: () => { flying?: boolean }[] } }).__yachtlabDice?.table?.().some((d) => d.flying) ?? true), { timeout: 20_000 }).toBe(false);
      await page.evaluate(() => {
        const w = window as unknown as { __frames: Frame[]; __yachtlabDice: { table: () => { id: number; x: number; z: number; y: number; flying?: boolean; hidden?: boolean }[]; bounds: () => { W: number; trayH: number } | null } };
        w.__frames = [];
        const rect = (el: Element | null) => (el ? [el.getBoundingClientRect().left, el.getBoundingClientRect().top, el.getBoundingClientRect().right, el.getBoundingClientRect().bottom] : null);
        const tick = () => {
          w.__frames.push({ t: performance.now(), d: w.__yachtlabDice.table().map((d) => [d.id, d.x, d.z, d.y, d.flying ? 1 : 0, d.hidden ? 1 : 0]), pd: rect(document.querySelector("dialog[open] .physical-dice")), tray: rect(document.querySelector("dialog[open] .dice-tray-area")), b: w.__yachtlabDice.bounds() });
          requestAnimationFrame(tick);
        };
        tick();
      });
      await dialog.getByRole("button", { name: /굴려 보기/ }).click();
      await page.waitForTimeout(250);
      await page.evaluate(() => ((window as unknown as { __resizeAt: number }).__resizeAt = performance.now()));
      await page.setViewportSize(to);
      await expect.poll(() => page.evaluate(() => (window as unknown as { __yachtlabDice: { table: () => { flying?: boolean }[] } }).__yachtlabDice.table().some((d) => d.flying)), { timeout: 20_000 }).toBe(false);
      await page.waitForTimeout(900); // a die moved back inside would still be sliding
      const frames = await page.evaluate(() => (window as unknown as { __frames: Frame[] }).__frames);
      const resizeAt = await page.evaluate(() => (window as unknown as { __resizeAt: number }).__resizeAt);
      // The page takes the new size in its own time (a loaded runner can be a few hundred ms late): the glide-in is counted from the frame that shows the
      // table with the new tray size, not from the call that resized the window.
      const first = frames.find((f) => f.b)?.b;
      const changedAt = frames.find((f) => f.b && first && (Math.abs(f.b.W - first.W) > 0.02 || Math.abs(f.b.trayH - first.trayH) > 0.02))?.t ?? Infinity;
      expect(changedAt, "판 크기가 바뀐 것이 주사위 표에 반영되지 않았다").toBeLessThan(Infinity);
      let outside = 0;
      for (const f of frames) {
        if (!f.pd || !f.tray || !f.b) continue;
        const size = (f.pd[2] - f.pd[0]) / f.b.W;
        for (const d of f.d) {
          if (d[5]) continue;
          const px = f.pd[0] + d[1] * size;
          const py = f.pd[1] + d[2] * size;
          // a die that was past the new edge glides in during the first frames of the new toss: the tray is checked from 400 ms after the table took the new size
          if (f.t > changedAt + 400) outside = Math.max(outside, f.tray[0] - px, px - f.tray[2], f.tray[1] - py, py - f.tray[3]);
        }
      }
      // A die moves at most MAX_SPEED die edges per second (a toss is ~25-30), so between two samples WINDOW_MS apart it can only have gone MAX_SPEED*time. The sampler runs in its own animation callback, so one sample can show the pose of the frame before it: a single step is
      // not a speed (it was 0 or twice the real one); a window of several frames is. More than that budget inside a window is a jump; the fine continuity of the new toss is pinned on the tracks themselves.
      let jump = 0;
      const byDie = new Map<number, { t: number; x: number; z: number }[]>();
      for (const f of frames) for (const d of f.d) if (!d[5]) byDie.set(d[0], [...(byDie.get(d[0]) ?? []), { t: f.t, x: d[1], z: d[2] }]);
      for (const s of byDie.values())
        for (let i = 0, j = 1; i < s.length; i++) {
          j = Math.max(j, i + 1);
          while (j < s.length - 1 && s[j].t - s[i].t < WINDOW_MS) j++;
          if (j < s.length && s[j].t - s[i].t >= WINDOW_MS) jump = Math.max(jump, Math.hypot(s[j].x - s[i].x, s[j].z - s[i].z) - (MAX_SPEED * (s[j].t - s[i].t + SAMPLE_SLACK_MS)) / 1000);
        }
      expect(frames.length).toBeGreaterThan(20);
      // a die centre never leaves the tray (no tolerance: 0.5 die edge is the physics' own wall margin), and no die jumps between two frames
      expect(outside, "주사위 중심이 판 밖으로 나갔다(px)").toBeLessThanOrEqual(1);
      expect(jump, "프레임 간격으로 설명되지 않는 주사위 순간이동(주사위 변 단위)").toBeLessThan(0.3);
    } finally {
      await ctx.close();
    }
  });
