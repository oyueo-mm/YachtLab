import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { fixSeed, startAI, withMotion } from "../../tests/ui/helpers";

/**
 * DICE-PHYSICS-2: record the same scripted turns (fixed game seed → same values and physics seeds) on
 * a "before" and an "after" build, as videos plus the per-throw diagnostics. Emulation only
 * (headless Chromium + SwiftShader), not a real device. Run:
 *   BEFORE=http://127.0.0.1:5301 AFTER=http://127.0.0.1:5302 npx playwright test -c scripts/dice-physics/record.config.ts
 */
const builds = { before: process.env.BEFORE ?? "http://127.0.0.1:5301", after: process.env.AFTER ?? "http://127.0.0.1:5302" };
const views = [
  { name: "pc", viewport: { width: 1440, height: 1000 }, mobile: false },
  { name: "phone", viewport: { width: 390, height: 844 }, mobile: true },
];
for (const seed of [11, 29])
  for (const v of views)
    for (const [build, origin] of Object.entries(builds))
      test(`${v.name} seed ${seed} ${build}`, async ({ browser }, info) => {
        test.setTimeout(90_000);
        const ctx = await browser.newContext({ viewport: v.viewport, isMobile: v.mobile, hasTouch: v.mobile, baseURL: origin + "/YachtLab/"});
        const page = await ctx.newPage();
        // CDP screencast (frames with timestamps) → mp4 with ffmpeg afterwards
        const dir = `${process.env.VIDEO_DIR ?? "/tmp/dice-physics-videos"}/${v.name}-seed${seed}-${build}`;
        fs.mkdirSync(dir, { recursive: true });
        const cdp = await ctx.newCDPSession(page);
        const shots: { file: string; t: number }[] = [];
        cdp.on("Page.screencastFrame", (f: { data: string; sessionId: number; metadata: { timestamp: number } }) => {
          const file = `${dir}/${String(shots.length).padStart(5, "0")}.jpg`;
          fs.writeFileSync(file, Buffer.from(f.data, "base64"));
          shots.push({ file, t: f.metadata.timestamp });
          void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => undefined);
        });
        await fixSeed(page, seed * 2654435761);
        await withMotion(page, "3d");
        await startAI(page, { first: "내가 먼저" });
        const roll = page.locator(".roll-button");
        await page.waitForTimeout(1500);
        await cdp.send("Page.startScreencast", { format: "jpeg", quality: 70, everyNthFrame: 1 });
        for (let k = 0; k < 3; k++) {
          await expect(roll).toBeEnabled({ timeout: 15_000 });
          await roll.click();
          await page.waitForTimeout(2600);
          if (k === 0) for (const n of [1, 2]) await page.locator(".die-hit").nth(n).click();
          if (k === 1) await page.locator(".die-hit").nth(3).click();
          await page.waitForTimeout(500);
        }
        const history = await page.evaluate(() => (window as unknown as { __yachtlabDice?: { history: unknown[] } }).__yachtlabDice?.history ?? []);
        console.log("HIST", JSON.stringify({ view: v.name, seed, build, history: history.map((h) => { const x = h as Record<string, unknown>; return { frames: x.frames, simMs: x.simMs, attempts: x.attempts, prep: x.prep, startedAfterMs: x.startedAfterMs, frameMs: x.frameMs, ok: x.ok, match: JSON.stringify(x.targets) === JSON.stringify(Object.fromEntries(Object.entries(x.finals as object).filter(([id]) => id in (x.targets as object)))) }; }) }));
        await cdp.send("Page.stopScreencast");
        await ctx.close();
        // ffconcat list with each frame's real duration
        const lines = ["ffconcat version 1.0"];
        shots.forEach((s, i) => lines.push(`file '${s.file}'`, `duration ${((shots[i + 1]?.t ?? s.t + 0.05) - s.t).toFixed(4)}`));
        fs.writeFileSync(`${dir}/list.txt`, lines.join("\n"));
      });
