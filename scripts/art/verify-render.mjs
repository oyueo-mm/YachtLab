// ART-PIPELINE-1: opens the admin art pack lab in a real browser, loads a pack folder, shows it at Lv.1 | Lv.2 | Lv.3 and (optionally) beside the old
// board, and records what the engine says: errors, texture memory, draw calls, objects, creature schedule, plus screenshots for the OWNER's review.
// Technical facts only (VERIFY-SPLIT): how it looks is the OWNER's call. In CI / this sandbox the browser renders in software, so timing numbers do
// not describe a phone's GPU and are reported as such.
//
// Runs the same checks on a PC window, a phone (portrait) and a phone (landscape), and writes a summary the art center shows.
//
//   PW_CHROMIUM_PATH=... node scripts/art/verify-render.mjs --dir art-packs/deep_sea/r001-A1 --out /tmp/shots [--url http://127.0.0.1:5173/YachtLab/] [--theme 심해] [--viewports pc,phone,phone-landscape]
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
const VIEWPORTS = { pc: { width: 1280, height: 900 }, phone: { width: 390, height: 844 }, "phone-landscape": { width: 844, height: 390 } };
const wanted = arg("viewports", "pc,phone,phone-landscape").split(",").filter((v) => VIEWPORTS[v]);
const BUDGET = { textureMB: Number(arg("texture-budget", "48")), drawCalls: Number(arg("calls-budget", "40")) };


const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const tap = (loc) => loc.evaluate((el) => el.click());
const result = { pack: label, theme, viewports: {} };

for (const vp of wanted) {
  const size = VIEWPORTS[vp];
  const errors = [];
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, ...(vp.startsWith("phone") ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(() => { localStorage.setItem("yachtlab.visited.v1", "1"); localStorage.setItem("yachtlab.nextgfx", "all"); });
  const page = await ctx.newPage();
  await page.route(/workers\.dev|\/api\//, (r) => r.abort());
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const v = { name: vp, size, errors, levels: {}, info: "", packErrors: [], overflow: false, ok: false };
  try {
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
    await stage.screenshot({ path: join(out, `${label}-${vp}-levels.png`) });
    for (const l of [1, 2, 3]) {
      await tap(lab.getByRole("button", { name: "하나만 보기", exact: true }));
      await tap(lab.getByRole("button", { name: `Lv.${l}`, exact: true }));
      await page.waitForTimeout(1800);
      if (vp === "pc" || l === 3) await stage.screenshot({ path: join(out, `${label}-${vp}-lv${l}.png`) });
      v.levels[l] = await page.evaluate(() => window.__yachtlabArtPack?.stats?.() ?? null);
    }
    await tap(lab.getByRole("button", { name: "기존 보드판 | 아트 팩", exact: true }));
    await page.waitForTimeout(1500);
    await stage.screenshot({ path: join(out, `${label}-${vp}-vs-old.png`) });
    v.info = await page.getByTestId("apl-info").innerText();
    v.packErrors = await page.getByTestId("apl-error").allInnerTexts();
    v.overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    v.stageSize = await page.evaluate(() => { const c = document.querySelector(".ngx-stage canvas.nextgfx-canvas"); const r = c?.getBoundingClientRect(); return r ? [Math.round(r.width), Math.round(r.height)] : null; });
    v.ok = errors.length === 0 && v.packErrors.length === 0 && !v.overflow && !!v.stageSize && v.stageSize[0] > 50 && v.stageSize[1] > 50;
  } catch (e) { errors.push(`verify failed: ${String(e).slice(0, 300)}`); }
  result.viewports[vp] = v;
  await ctx.close();
}
await browser.close();

// the summary the art center shows: technical facts only; the timing numbers of a software renderer say nothing about a phone's GPU
const l3 = Object.values(result.viewports).map((v) => v.levels[3]).filter(Boolean);
const first = l3[0];
result.summary = {
  at: new Date().toISOString(),
  ok: wanted.length > 0 && Object.values(result.viewports).every((v) => v.ok) && (!first || (first.textureMB ?? 0) <= BUDGET.textureMB && (first.drawCalls ?? 0) <= BUDGET.drawCalls),
  software: Object.values(result.viewports).some((v) => /소프트웨어/.test(v.info)),
  errors: Object.values(result.viewports).reduce((n, v) => n + v.errors.length + v.packErrors.length, 0),
  textureMB: first?.textureMB ?? null,
  drawCalls: first?.drawCalls ?? null,
  viewports: Object.values(result.viewports).map((v) => ({ name: v.name, ok: v.ok, overflow: v.overflow, errors: v.errors.length + v.packErrors.length })),
};
writeFileSync(join(out, `${label}-render.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pack: label, ...result.summary }));
if (!result.summary.ok) process.exitCode = 1;
