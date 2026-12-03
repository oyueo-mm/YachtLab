import { expect, type Page, type TestInfo } from "@playwright/test";

/**
 * VISUAL-QA-1: screenshot comparison that informs and never decides.
 *
 * A pixel difference is not a defect by itself (an intended redesign changes pixels). So a difference only adds a `visual-diff`
 * annotation for the report and the reviewer; the layout *metrics* (rules.ts) decide pass or fail. The comparison runs only when a
 * baseline directory is given (`VQA_BASELINE_DIR`, restored from the last main run by the matrix workflow); without one nothing is compared.
 * The 3D dice canvas is masked (its faces are random) and animations are off, so what is compared is the chrome around the dice.
 *
 *   VQA_BASELINE_DIR=/path   playwright test … --update-snapshots   → (re)writes the baseline (main's nightly run)
 *   VQA_BASELINE_DIR=/path   playwright test …                      → compares and annotates
 */
export const visualEnabled = () => Boolean(process.env.VQA_BASELINE_DIR);

export function visualCompare(testInfo: TestInfo) {
  return async (page: Page, name: string) => {
    if (!visualEnabled()) return;
    try {
      await expect(page).toHaveScreenshot(`${name}.png`, {
        maxDiffPixelRatio: 0.03,
        animations: "disabled",
        mask: [page.locator("canvas")],
        timeout: 5000,
      });
    } catch (error) {
      const message = String((error as Error).message ?? error);
      if (/snapshot .*(doesn't|does not) exist/i.test(message)) return; // no baseline for this screen yet: nothing to compare
      const first = message.split("\n").find((l) => /pixels|ratio|snapshot/i.test(l)) ?? "differs from the baseline";
      testInfo.annotations.push({ type: "visual-diff", description: `${name}: ${first.trim().slice(0, 200)}` });
    }
  };
}
