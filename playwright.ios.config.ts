import { defineConfig, devices } from "@playwright/test";
import { returningVisitorState } from "./tests/ui/visitor";

/**
 * IOS-COMPAT-1: iPhone compatibility checks in a real WebKit engine (what Safari and every iOS browser run on).
 * Emulation only: viewport, touch, user agent and the engine's own behaviour. It is NOT a real-device check —
 * the silent switch, call interruptions, iCloud Private Relay, content blockers, the home-screen app container and
 * an installed Google app only exist on a phone (docs/operations/IOS-COMPAT.md).
 *
 *   tests/ios/ios-audio.spec.ts  IOS-AUDIO-1 (sound)                projects audio-iphone, audio-iphone-se
 *   tests/ios/ios-login.spec.ts  IOS-AUTH-1 (Google sign-in flow)   projects login-iphone, login-iphone-se-landscape
 *
 *   npx playwright test -c playwright.ios.config.ts                       (needs: npx playwright install webkit)
 *   IOS_ENGINE=chromium npx playwright test -c playwright.ios.config.ts   (logic check on Chromium with the iPhone profiles; for sandboxes without WebKit)
 */
const chromium = process.env.IOS_ENGINE === "chromium";
const engine = chromium ? { defaultBrowserType: "chromium" as const } : {};
const BASE = "http://127.0.0.1:5181/YachtLab/";
export default defineConfig({
  timeout: 45000,
  expect: { timeout: 10000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["json", { outputFile: "test-results/ios-report.json" }]] : "list",
  webServer: { command: "npx vite --host 127.0.0.1 --port 5181 --strictPort", url: BASE, reuseExistingServer: true, timeout: 90000 },
  use: {
    baseURL: BASE,
    launchOptions: chromium && process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [
    { name: "audio-iphone", testDir: "./tests/ios", testMatch: /ios-audio\.spec\.ts/, use: { ...devices["iPhone 14"], ...engine } },
    { name: "audio-iphone-se", testDir: "./tests/ios", testMatch: /ios-audio\.spec\.ts/, use: { ...devices["iPhone SE"], ...engine } },
    // sign-in: returning visitor (no welcome dialog), no dice motion
    { name: "login-iphone", testDir: "./tests/ios", testMatch: /ios-login\.spec\.ts/, use: { ...devices["iPhone 15"], ...engine, storageState: returningVisitorState("http://127.0.0.1:5181"), contextOptions: { reducedMotion: "reduce" } } },
    { name: "login-iphone-se-landscape", testDir: "./tests/ios", testMatch: /ios-login\.spec\.ts/, use: { ...devices["iPhone SE landscape"], ...engine, storageState: returningVisitorState("http://127.0.0.1:5181"), contextOptions: { reducedMotion: "reduce" } } },
  ],
});
