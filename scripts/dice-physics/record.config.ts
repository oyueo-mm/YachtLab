import { defineConfig } from "@playwright/test";
import { returningVisitorState } from "../../tests/ui/visitor";
export default defineConfig({
  testDir: ".",
  testMatch: "record-compare.spec.ts",
  outputDir: "/tmp/claude-0/dice-physics-videos",
  workers: 1,
  reporter: "list",
  use: { storageState: returningVisitorState(), launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {} },
});
