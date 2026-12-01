import { expect, test, type Page } from "@playwright/test";
import { scoreCategory, withMotion } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * DICE-STABILITY-2: once a throw has come to rest, no die may move, hop or turn until a new valid event
 * (a roll, a hold/release tap, a score). Dice that stop 0.5–0.65 from a wall used to hop to the 0.65 margin
 * right after stopping. Headless Chromium + SwiftShader, not a real device.
 */
type Die = { id: number; x?: number; y?: number; z?: number; top?: number; flying?: boolean; hidden?: boolean };
type W = { __yachtlabDice?: { table?: () => Die[] } };

// Samples the table every animation frame; returns the changes seen from the first frame after the throw stopped.
const watch = (page: Page, ms: number) =>
  page.evaluate(async (dur) => {
    const w = window as unknown as W;
    const frames: { t: number; dice: Die[] }[] = [];
    const t0 = performance.now();
    while (performance.now() - t0 < dur) {
      frames.push({ t: performance.now(), dice: w.__yachtlabDice?.table?.() ?? [] });
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    let landed = frames.findIndex((f, i) => i > 0 && !f.dice.some((d) => d.flying) && frames[i - 1].dice.some((d) => d.flying));
    if (landed < 0) landed = frames.length;
    const moves: string[] = [];
    for (let i = landed + 1; i < frames.length; i++)
      for (const d of frames[i].dice) {
        const p = frames[i - 1].dice.find((x) => x.id === d.id);
        if (!p || d.hidden || p.hidden) continue;
        const dd = Math.hypot((d.x ?? 0) - (p.x ?? 0), (d.z ?? 0) - (p.z ?? 0));
        if (dd > 1e-4 || Math.abs((d.y ?? 0) - (p.y ?? 0)) > 1e-4 || d.top !== p.top) moves.push(`die${d.id} +${Math.round(frames[i].t - frames[landed].t)}ms d=${dd.toFixed(3)} y ${p.y?.toFixed(3)}->${d.y?.toFixed(3)} top ${p.top}->${d.top}`);
      }
    return { landed: landed < frames.length, moves };
  }, ms);

for (const [name, vp] of [
  ["폰 390×800", { width: 390, height: 800 }],
  ["작은 폰 320×568", { width: 320, height: 568 }],
] as const)
  test(`${name}: 굴림이 멈춘 뒤 새 이벤트 없이는 주사위가 움직이지 않는다`, async ({ browser }, info) => {
    test.skip(info.project.name === "mobile", "PC 프로젝트에서 폰 크기로 확인");
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 2, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
    const page = await ctx.newPage();
    try {
      await withMotion(page, "3d");
      await page.goto("#play");
      await expect(page.locator(".physical-dice[data-ready=true]")).toBeVisible({ timeout: 20_000 });
      const roll = page.getByRole("button", { name: /주사위 굴리기|다시 굴리기/ });
      for (let k = 0; k < 6; k++) {
        await expect(roll).toBeEnabled({ timeout: 10_000 });
        const seen = watch(page, 3500);
        await roll.click();
        const r = await seen;
        expect(r.landed, `굴림 ${k + 1}이 끝나야 한다`).toBe(true);
        expect(r.moves, `굴림 ${k + 1} 뒤 움직임`).toEqual([]);
        if (k % 2 === 1) await scoreCategory(page);
      }
    } finally {
      await ctx.close();
    }
  });
