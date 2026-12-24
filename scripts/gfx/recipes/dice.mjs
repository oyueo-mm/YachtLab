/** 주사위: dice:<이름>[-close|-play|-land], 예: dice:frost-play */
const tap = (l) => l.evaluate((e) => e.click());
export default {
  looks: ["current", "next"], shot: ".gfxm-dice", times: [0.6, 1.0, 1.4], measure: 6000,
  ready: (p) => p.getByTestId("gfxm-lab").waitFor({ timeout: 60000 }),
  async open(p, look, which = "gold-play") {
    const [id, view = "play"] = which.split("-"); const lab = p.getByTestId("gfxm-lab"); await tap(lab.locator('[data-gfxm="dice"]'));
    await lab.locator("[data-ready]").waitFor({ timeout: 60000 }); await lab.locator("[data-pick]").selectOption(id); await tap(lab.locator(`[data-side="${look}"]`)); await lab.locator("[data-ready]").waitFor({ timeout: 60000 }); await tap(lab.locator(`[data-dview="${view}"]`));
  },
};
