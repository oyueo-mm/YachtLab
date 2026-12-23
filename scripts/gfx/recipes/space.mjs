/** 입체 공간: space[:<1|2|3>[-<auto|high|mid|low>]], 예: space:3-high */
const tap = (l) => l.evaluate((e) => e.click());
export default {
  looks: ["current", "next"], shot: '[data-testid="space-stage"]', times: [0.6, 1.4], measure: 6000,
  ready: (p) => p.getByTestId("gfxm-lab").waitFor({ timeout: 60000 }),
  async open(p, look, which = "2-high") {
    const [level, tier = "high"] = which.split("-"); const lab = p.getByTestId("gfxm-lab"); await tap(lab.locator('[data-gfxm="space"]'));
    const s = p.getByTestId("space-lab"); await s.waitFor({ timeout: 60000 }); await tap(s.locator(`[data-look="${look}"]`)); await tap(s.locator(`[data-level="${level}"]`)); if (look === "next") await tap(s.locator(`[data-tier="${tier}"]`));
    await s.locator(".nextgfx-canvas").waitFor({ timeout: 60000 }); await p.waitForTimeout(4000);
  },
};
