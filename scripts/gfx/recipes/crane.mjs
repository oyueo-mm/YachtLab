/** 뽑기 기계 대기 화면 */
const tap = (l) => l.evaluate((e) => e.click());
export default {
  looks: ["current", "next"], shot: "[data-testid=crane-lab] canvas", times: [2], measure: 8000,
  ready: (p) => p.getByTestId("crane-lab").waitFor({ timeout: 60000 }),
  async open(p, look) { const lab = p.getByTestId("crane-lab"); await tap(lab.locator(`[data-look="${look}"]`)); await lab.locator("canvas").waitFor({ timeout: 60000 }); if (look === "next") await p.waitForFunction(() => !!window.__crane?.skin, null, { timeout: 60000 }); },
};
