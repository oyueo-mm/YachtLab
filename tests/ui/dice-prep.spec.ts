import { expect, test } from "@playwright/test";
import { scoreCategory, withMotion } from "./helpers";
import { returningVisitorState } from "./visitor";

/**
 * ENGINE-NEXT-2A: the physics of a throw is prepared in the worker before the tap. Every throw below waits only
 * until the worker has nothing left to compute (an event, not a delay), then taps at once; none may fall back to
 * simulating in the tap handler. Covers a plain re-roll (prepared while the previous throw flew), a re-roll after
 * holding a die (the held die's slide must not delay the preparation) and the first throw of the next turn (its
 * starting place is always the same). Headless Chromium + SwiftShader, not a real device.
 */
type W = { __yachtlabDice?: { history: { prep?: string; simMs?: number }[]; prep?: () => { ready: number; pending: number; scheduled: boolean } } };

test("굴리기 전에 물리가 준비되어 있다: 다시 굴리기·고정 뒤·새 턴 첫 던지기", async ({ browser }, info) => {
  test.skip(info.project.name === "mobile", "PC 프로젝트에서 폰 크기로 확인");
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, baseURL: "http://127.0.0.1:5173/YachtLab/", storageState: returningVisitorState() });
  const page = await ctx.newPage();
  try {
    await withMotion(page, "3d");
    await page.goto("#play");
    await expect(page.locator(".physical-dice[data-ready=true]")).toBeVisible({ timeout: 20_000 });
    const roll = page.getByRole("button", { name: /주사위 굴리기|다시 굴리기/ });
    const settled = () => expect.poll(() => page.evaluate(() => { const p = (window as unknown as W).__yachtlabDice?.prep?.(); return p ? p.pending + (p.scheduled ? 1 : 0) : 1; }), { timeout: 20_000 }).toBe(0);
    const taps: string[] = [];
    for (let turn = 0; turn < 3; turn++) {
      for (let k = 0; k < 3; k++) {
        await expect(roll).toBeEnabled({ timeout: 20_000 });
        // The first throw of a turn is tapped at once, without waiting for the worker: it was prepared during the
        // previous turn (the first throw of the game is the worker's cold start and is not asserted).
        if (k > 0 || turn === 0) await settled();
        if (k > 0 && turn % 2 === 1) await page.locator('[data-die-id][aria-label*="고정 안 됨"]').first().click();
        if (k > 0 && turn % 2 === 1) await settled();
        const before = await page.evaluate(() => (window as unknown as W).__yachtlabDice?.history.length ?? 0);
        await roll.click();
        await expect.poll(() => page.evaluate(() => (window as unknown as W).__yachtlabDice?.history.length ?? 0), { timeout: 20_000 }).toBeGreaterThan(before);
        const last = await page.evaluate(() => (window as unknown as W).__yachtlabDice!.history.at(-1)!);
        if (turn > 0 || k > 0) taps.push(`t${turn}r${k}:${last.prep}`);
        // wait for the end of this throw (the roll button is disabled while the dice move; the last roll disables it for good)
        if (k < 2) await expect(roll).toBeEnabled({ timeout: 20_000 });
      }
      await settled();
      // the next turn's first throw (both directions) is ready before the turn is scored
      expect((await page.evaluate(() => (window as unknown as W).__yachtlabDice?.prep?.().ready ?? 0)), "새 턴 첫 던지기 선계산").toBeGreaterThanOrEqual(2);
      await scoreCategory(page);
      await expect(roll).toBeEnabled({ timeout: 40_000 });
    }
    expect(taps.filter((t) => !t.endsWith(":hit")), `준비 없이 굴린 던지기: ${taps.join(" ")}`).toEqual([]);
  } finally {
    await ctx.close();
  }
});
