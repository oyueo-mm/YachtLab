import { defineConfig, devices } from "@playwright/test";
import { returningVisitorState } from "./tests/ui/visitor";

/**
 * IOS-COMPAT-1 (D-1002): iPhone compatibility checks in a real WebKit engine (what Safari and every iOS browser
 * run on). Emulation only: it proves the page and the sign-in redirect flow work in WebKit with an iPhone's
 * viewport, touch and user agent. It is NOT a real-device check — iCloud Private Relay, content blockers,
 * the home-screen app container and an installed Google app only exist on a phone (docs/operations/IOS-COMPAT.md).
 *
 *   npx playwright test -c playwright.ios.config.ts                 (needs: npx playwright install webkit)
 *   IOS_ENGINE=chromium npx playwright test -c playwright.ios.config.ts   (logic check on Chromium with the iPhone profile)
 */
const chromium = process.env.IOS_ENGINE === "chromium";
export default defineConfig({
  testDir: "./tests/ios",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["json", { outputFile: "test-results/ios-report.json" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:5173/YachtLab/",
    storageState: returningVisitorState(),
    screenshot: "only-on-failure",
    trace: "off",
    contextOptions: { reducedMotion: "reduce" },
    launchOptions: chromium && process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [
    { name: "iphone-safari", use: { ...devices["iPhone 15"], ...(chromium ? { defaultBrowserType: "chromium" as const } : {}) } },
    { name: "iphone-se-landscape", use: { ...devices["iPhone SE landscape"], ...(chromium ? { defaultBrowserType: "chromium" as const } : {}) } },
  ],
});
