// ART-PIPELINE-1: opens the admin art pack lab in a real browser, loads a pack folder, shows it at Lv.1 | Lv.2 | Lv.3 and (optionally) beside the old
// board, and records what the engine says: errors, texture memory, draw calls, objects, creature schedule, plus screenshots for the OWNER's review.
// Technical facts only (VERIFY-SPLIT): how it looks is the OWNER's call. In CI / this sandbox the browser renders in software, so timing numbers do
// not describe a phone's GPU and are reported as such.
//
//   PW_CHROMIUM_PATH=... node scripts/art/verify-render.mjs --dir art-packs/deep_sea/r001-A1 --out /tmp/shots [--url http://127.0.0.1:5173/YachtLab/] [--theme 심해]
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const dir = resolve(arg("dir", ""));
const out = resolve(arg("out", "art-verify"));
const url = arg("url", "http://127.0.0.1:5173/YachtLab/") + "?lab=1#cosmetics-lab";
const theme = arg("theme", "심해");
const MIME = { ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".json": "application/json" };
mkdirSync(out, { recursive: true });
const files = readdirSync(dir).filter((f) => MIME[extname(f)]).map((f) => ({ name: f, mimeType: MIME[extname(f)], buffer: readFileSync(join(dir, f)) }));
const label = basename(dir);

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => { localStorage.setItem("yachtlab.visited.v1", "1"); localStorage.setItem("yachtlab.nextgfx", "all"); });
const page = await ctx.newPage();
await page.route(/workers\.dev|\/api\//, (r) => r.abort());
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const tap = (loc) => loc.evaluate((el) => el.click());
const result = { pack: label, theme, errors, levels: {}, info: null };

await page.goto(url);
await page.getByTestId("apl-lab-idle").waitFor({ timeout: 60000 });
await tap(page.getByTestId("apl-start"));
const lab = page.getByTestId("apl-lab");
await lab.waitFor();
await tap(lab.getByRole("button", { name: theme, exact: true }));
await tap(lab.getByRole("button", { name: "하나만 보기", exact: true })); // a loaded pack goes to the left slot in every mode but "pack vs pack"
await page.getByTestId("apl-files").setInputFiles(files);
await page.getByTestId("apl-pack").filter({ hasText: label }).first().waitFor({ timeout: 60000 });
await tap(lab.getByRole("button", { name: "Lv.1 | Lv.2 | Lv.3", exact: true }));
await page.locator(".ngx-stage canvas.nextgfx-canvas").waitFor({ timeout: 60000 });
await page.waitForTimeout(2500);
const stage = page.getByTestId("apl-stage");
await stage.screenshot({ path: join(out, `${label}-levels.png`) });
for (const l of [1, 2, 3]) {
  await tap(lab.getByRole("button", { name: "하나만 보기", exact: true }));
  await tap(lab.getByRole("button", { name: `Lv.${l}`, exact: true }));
  await page.waitForTimeout(1800);
  await stage.screenshot({ path: join(out, `${label}-lv${l}.png`) });
  result.levels[l] = await page.evaluate(() => window.__yachtlabArtPack?.stats?.() ?? null);
}
await tap(lab.getByRole("button", { name: "기존 보드판 | 아트 팩", exact: true }));
await page.waitForTimeout(1500);
await stage.screenshot({ path: join(out, `${label}-vs-old.png`) });
result.info = await page.getByTestId("apl-info").innerText();
result.packErrors = await page.getByTestId("apl-error").allInnerTexts();
result.softwareRender = /소프트웨어/.test(result.info);
await browser.close();
writeFileSync(join(out, `${label}-render.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pack: label, errors: errors.length, packErrors: result.packErrors, lv3: result.levels[3], softwareRender: result.softwareRender }, null, 2));
if (errors.length || result.packErrors.length) process.exitCode = 1;
