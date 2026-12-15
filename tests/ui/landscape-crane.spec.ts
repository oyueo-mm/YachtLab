import { expect, test } from "@playwright/test";
import { withMotion } from "./helpers";
import { SERVER, drawAccount, drawServer } from "./draw-mock";

/**
 * MOBILE-LANDSCAPE-1: on a landscape phone the claw machine (canvas with its joystick and button) fits the screen
 * height, so playing it needs no page scroll. The machine is WebGL under software rendering, so this runs with
 * CRANE_FULL=1 like the other machine specs. Chromium emulation; real devices are checked separately.
 */
const url = `?online-server=${encodeURIComponent(SERVER)}#draw`;
for (const [w, h] of [[667, 375], [844, 390]]) {
  test(`가로 휴대폰 ${w}×${h}: 인형뽑기 기계가 화면 높이 안에 들어온다`, async ({ page }, ti) => {
    test.skip(ti.project.name !== "mobile" || process.env.CRANE_FULL !== "1", "CRANE_FULL=1 휴대폰 전용");
    test.setTimeout(170000);
    await withMotion(page, "3d");
    await page.addInitScript(() => localStorage.removeItem("yachtlab.draw.classic"));
    await page.setViewportSize({ width: w, height: h });
    await drawServer(page, drawAccount(1500), [{ hand: "full", itemId: "dice.ruby" }]);
    await page.goto(url);
    await page.locator(".draw-main").click();
    const shop = page.getByTestId("crane-shop");
    await expect(shop).toHaveAttribute("data-standby", "0", { timeout: 90000 });
    const box = await page.evaluate(() => { const r = document.querySelector("[data-testid=crane-shop-host]")!.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height, scrollW: document.documentElement.scrollWidth }; });
    expect(box.top, "기계 위쪽이 화면 안").toBeGreaterThanOrEqual(0);
    expect(box.bottom, "조이스틱·버튼이 있는 기계 아래쪽이 화면 안").toBeLessThanOrEqual(h);
    expect(box.h, "기계가 너무 작지 않음").toBeGreaterThanOrEqual(190);
    expect(box.scrollW).toBeLessThanOrEqual(w);
  });
}
