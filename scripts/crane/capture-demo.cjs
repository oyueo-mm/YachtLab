/**
 * GACHA-CRANE capture: drives the lab with simulated time (fixed steps, no real-time dependence), saves one frame per step and the
 * sound log. Slow software rendering therefore still yields a smooth video. Then:
 *   npx tsx scripts/crane/render-audio.ts <out>/log.json <out>/audio.wav
 *   ffmpeg -framerate 24 -i <out>/f%04d.jpg -i <out>/audio.wav -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest demo.mp4
 * usage: node scripts/crane/capture-demo.cjs <outDir> <scenario: flow|tiers|ten> [w] [h]
 * Needs the dev server (npm run dev) and a Chromium (Playwright). Reports what it saw; it does not judge quality.
 */
const { chromium } = require(process.env.PW_PATH || "playwright");
const fs = require("fs");
const [, , outDir = "/tmp/crane-cap", scenario = "flow", W = "960", H = "640"] = process.argv;
const FPS = 24, DT = 1 / FPS;
fs.mkdirSync(outDir, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
  const page = await (await b.newContext({ viewport: { width: +W, height: +H + 360 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(String(e).slice(0, 300))); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 300)); });
  await page.addInitScript(() => { window.__craneManual = true; window.__craneSimT = 0; });
  await page.goto("http://127.0.0.1:5173/YachtLab/#cosmetics-lab");
  await page.waitForSelector("[data-testid=crane-lab] canvas", { timeout: 40000 });
  const lab = page.locator("[data-testid=crane-lab]"); await lab.scrollIntoViewIfNeeded();
  await page.addStyleTag({ content: "nav,header,.tabs{position:static !important}" });
  if (process.env.LOOK === "next") { await lab.locator("button[data-look=next]").click(); await page.waitForTimeout(2500); }
  const host = () => page.locator(".crane-host, [data-testid=ten-host]").first();
  let n = 0; let simT = 0;
  const tickFn = (dt) => page.evaluate((d) => { window.__craneSimT += d; (window.__ten?.stage ? window.__ten.tick : (x) => window.__crane.tick(x))(d); }, dt);
  const shot = async () => { await host().screenshot({ path: `${outDir}/f${String(n++).padStart(4, "0")}.jpg`, type: "jpeg", quality: 88 }); };
  const run = async (sec, each) => { for (let i = 0; i < Math.round(sec * FPS); i++) { if (each) await each(i); await tickFn(DT); simT += DT; await shot(); } };
  const phase = () => lab.getAttribute("data-phase"); const reveal = () => lab.getAttribute("data-reveal");
  const bb = async () => host().boundingBox();
  const setTier = async (label) => lab.locator("button[aria-pressed]", { hasText: new RegExp("^" + label + "$") }).first().click();
  await page.evaluate(() => document.querySelector(".crane-canvas")?.focus());

  if (scenario === "flow") {
    await setTier("전설"); await page.evaluate(() => document.querySelector(".crane-canvas").focus());
    await run(2.2);                                   // power-on, idle hint
    await page.keyboard.down("d"); await run(0.9); await page.keyboard.up("d");
    await page.keyboard.down("s"); await run(0.45); await page.keyboard.up("s");
    await run(0.9);
    await page.keyboard.down(" "); await run(0.18); await page.keyboard.up(" ");
    let guard = 0; while ((await phase()) !== "caught" && guard++ < 1500) await run(1 / FPS * 4);
    await run(1.2);                                   // the capsule lies in the tray
    await page.evaluate(() => window.__craneReveal());
    await run(1.6);                                   // sealed capsule, jiggle
    const r = await bb(); await page.mouse.move(r.x + r.width / 2, r.y + r.height * 0.45); await page.mouse.down(); await run(0.4); await page.mouse.up();
    await run(3.6);                                   // opening + arrival
    await page.mouse.move(r.x + r.width * 0.5, r.y + r.height * 0.4); await page.mouse.down();
    for (let i = 0; i < 14; i++) { await page.mouse.move(r.x + r.width * (0.5 + i * 0.012), r.y + r.height * 0.4 + i); await run(1 / FPS); }
    await page.mouse.up(); await run(2.2);
  } else if (scenario === "tiers") {
    for (const t of ["일반", "고급", "영웅", "전설", "신화"]) {
      await setTier(t); await page.evaluate(() => window.__craneReveal()); await run(0.9);
      const r = await bb(); await page.mouse.move(r.x + r.width / 2, r.y + r.height * 0.45); await page.mouse.down(); await run(0.25); await page.mouse.up(); await run(t === "신화" ? 5.0 : t === "전설" ? 4.2 : 3.2);
      await page.getByRole("button", { name: "다시 뽑기" }).click(); await run(0.3);
    }
  } else if (scenario === "ten") {
    await setTier("전설");
    for (const v of ["A", "B", "C"]) {
      await lab.locator("button[aria-pressed]", { hasText: new RegExp("^10연 " + v + "$") }).click(); await page.waitForSelector("[data-testid=ten-host] canvas");
      await run(1.0);
      const r = await bb();
      if (v === "A") { await page.mouse.click(r.x + r.width / 2, r.y + r.height * 0.42); await run(4.5); }
      if (v === "B") { await page.getByRole("button", { name: "뽑기 시작" }).click(); await run(6.5); await page.getByRole("button", { name: "모두 열기" }).click(); await run(4.5); }
      if (v === "C") { await page.mouse.click(r.x + r.width * 0.5, r.y + r.height * 0.55); await run(1.4); await page.getByRole("button", { name: "모두 열기" }).click(); await run(4.5); }
    }
  }
  const log = await page.evaluate(() => window.__craneAudio?.log ?? []);
  fs.writeFileSync(`${outDir}/log.json`, JSON.stringify(log));
  console.log(JSON.stringify({ frames: n, seconds: +(n / FPS).toFixed(1), events: log.length, errors: errs.filter((e) => !/GL Driver/.test(e)) }));
  await b.close();
})();
