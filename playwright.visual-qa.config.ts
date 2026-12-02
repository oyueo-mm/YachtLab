import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";

/**
 * VISUAL-QA-1 full matrix (docs/operations/UI-QUALITY-POLICY.md §4): every viewport × mode of tests/ui/layout/scenarios.ts.
 * Not part of `npm run test:ui` and not of the per-PR browser shards — it runs in .github/workflows/visual-qa-matrix.yml
 * (nightly, on request, and for pull requests that touch layout code, with the slice scripts/ci/visual-qa-plan.mjs picks).
 *
 *   VQA_MODES=online-1v1,spectate  VQA_VIEWPORTS=phone-320x568,s21-360x800  npx playwright test -c playwright.visual-qa.config.ts
 *
 * Every scenario creates its own browser contexts (viewport, touch, scale), so there is one project.
 */
export default defineConfig({
  testDir: "./tests/visual-qa",
  timeout: 180_000,
  expect: { timeout: 10_000 },
  fullyParallel: true, // every scenario owns its contexts (and, online, its room server): lets --shard split the matrix by test, not by the one spec file
  updateSnapshots: "none", // a missing baseline is "nothing to compare" (visual.ts), never a failure; the nightly run passes --update-snapshots
  workers: Number(process.env.VQA_WORKERS ?? 2),
  reporter: process.env.CI ? [["list"], ["json", { outputFile: "test-results/visual-qa-report.json" }]] : "list",
  // baseline screenshots (only when VQA_BASELINE_DIR is set, see tests/ui/layout/visual.ts)
  snapshotPathTemplate: `${resolve(process.env.VQA_BASELINE_DIR ?? "test-results/visual-qa-baseline")}/{arg}{ext}`,
  use: {
    baseURL: "http://127.0.0.1:5173/YachtLab/",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [{ name: "desktop", use: { browserName: "chromium" } }],
});
