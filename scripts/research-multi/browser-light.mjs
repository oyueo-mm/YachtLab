// AI-MULTI-1: time the light rank-aware turn plan in headless Chromium, with CDP CPU throttling as a phone proxy.
// usage: node scripts/research-multi/browser-light.mjs <dp-var.f32> [throttle=1,4,6]
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { chromium } from "playwright";
const manifest = JSON.parse(readFileSync("src/dp-manifest.json", "utf8"));
const kernel = readFileSync("src/dp-kernel.json", "utf8");
const V = gunzipSync(readFileSync(`public/ai/${manifest.asset}`)).toString("base64");
const VAR = readFileSync(process.argv[2]).toString("base64");
const source = readFileSync("scripts/research-multi/rank-dp-light.mjs", "utf8").replace("export function", "function");
const rates = (process.argv[3] ?? "1,4,6").split(",").map(Number);
const browser = await chromium.launch();
const out = [];
for (const rate of rates) {
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  const r = await page.evaluate(({ source, kernel, V, VAR }) => {
    const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
    const createRankLight = new Function(source + "; return createRankLight;")();
    const t0 = performance.now();
    const light = createRankLight({ kernel: JSON.parse(kernel), V: new Float64Array(b64(V)), VAR: new Float32Array(b64(VAR)) });
    const setup = performance.now() - t0;
    const times = [];
    let s = 5702; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);
    for (let t = 0; t < 120; t++) {
      const n = 3 + (t % 2), round = t % 12;
      const players = Array.from({ length: n }, () => { let mask = 4095; for (let r = 0; r < round; r++) { const open = [...Array(12).keys()].filter((c) => mask & (1 << c)); mask ^= 1 << open[Math.floor(rnd() * open.length)]; } return { mask, u: light.canonU(mask, Math.floor(rnd() * 40)), total: Math.floor(rnd() * 15) * round }; });
      const a = performance.now(); light.plan(players[0], players.slice(1), ["win", "rank", "mix"][t % 3]); times.push(performance.now() - a);
    }
    times.sort((x, y) => x - y);
    return { setupMs: setup, medianMs: times[60], p95Ms: times[114], maxMs: times[119] };
  }, { source, kernel, V, VAR });
  out.push({ cpuThrottle: rate, ...r });
  await page.close();
}
console.log(JSON.stringify({ browser: browser.version(), results: out }));
await browser.close();
