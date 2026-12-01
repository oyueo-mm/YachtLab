import { defineConfig, devices } from "@playwright/test";
/** DOMAIN-2: LIVE_SITE_URL points the same checks at the official domain (default: the GitHub Pages address). */
const SITE = /^https:\/\/[a-z0-9.-]+\/(?:[A-Za-z0-9._~-]+\/)*$/i.test(process.env.LIVE_SITE_URL ?? "") ? (process.env.LIVE_SITE_URL as string) : "https://oyueo-mm.github.io/YachtLab/";
/** Live check of the public site (manual workflow only; not part of `npm run test:ui`). */
export default defineConfig({
  testDir: "./tests/live",
  timeout: 240_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], baseURL: SITE, screenshot: "only-on-failure", trace: "retain-on-failure" },
});
