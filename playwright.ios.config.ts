import { defineConfig, devices } from "@playwright/test";
/**
 * IOS-COMPAT-1: WebKit(Safari 엔진) 에뮬레이션 회귀 시험. 실제 iPhone 확인을 대신하지 않는다
 * (무음 스위치·통화 중단·잠금 화면은 에뮬레이션으로 재현되지 않는다).
 */
export default defineConfig({
  testDir: "./tests/ui-ios",
  timeout: 45000,
  expect: { timeout: 10000 },
  workers: 1,
  reporter: "list",
  webServer: { command: "npx vite --host 127.0.0.1 --port 5181 --strictPort", url: "http://127.0.0.1:5181/YachtLab/", reuseExistingServer: true, timeout: 90000 },
  use: { baseURL: "http://127.0.0.1:5181/YachtLab/" },
  projects: [
    { name: "iphone", use: { ...devices["iPhone 14"] } },
    { name: "iphone-se", use: { ...devices["iPhone SE"] } },
  ],
});
