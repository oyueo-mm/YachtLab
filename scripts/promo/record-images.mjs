// 실제 게임 화면 스크린샷·썸네일 (GROWTH-EXECUTION-1 §5). record-clips.mjs와 같은 장착·시드 규칙.
//   node scripts/promo/record-images.mjs --out /mnt/project-files/promo-1
import fs from "node:fs";
import { OUT, BASE, PORTRAIT, only, session, launch } from "./lib.mjs";

fs.mkdirSync(`${OUT}/images`, { recursive: true });

async function take(name, fmt, opts, hash, act) {
  if (only.length && !only.some((o) => name.includes(o))) return;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const browser = await launch();
    const { ctx, page } = await session(browser, fmt, opts);
    try {
      await page.goto(`${BASE}${hash}`);
      await page.waitForTimeout(2500);
      if (opts.look) await page.locator(".nextgfx-canvas, .board-fx-canvas").first().waitFor({ state: "attached", timeout: 12000 }).catch(() => {});
      if (act) await act(page);
      await page.screenshot({ path: `${OUT}/images/${name}.png` });
      console.log("ok", name);
      return;
    } catch (e) { console.error(name, "시도", attempt, String(e.message).split("\n")[0]); } finally { await ctx.close(); await browser.close(); }
  }
}
