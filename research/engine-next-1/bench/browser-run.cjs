// Drives lab-dist in headless Chromium (software GL: SwiftShader) and stores raw results.
//   node bench/browser-run.cjs <matrix-name> [outfile]      matrices are defined in bench/matrices.cjs
// Environment: PW_PATH (playwright module), PW_CHROMIUM_PATH (chrome binary). CPU throttling uses CDP Emulation.setCPUThrottlingRate (an EMULATION of a slower main thread, not a phone).
const http = require("http"), fs = require("fs"), path = require("path");
const PW = process.env.PW_PATH || "/opt/node-tools/node_modules/playwright";
const CHROME = process.env.PW_CHROMIUM_PATH || "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome";
const { chromium } = require(PW);
const root = path.join(__dirname, "..", "lab-dist");
const mime = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".png": "image/png" };
const server = http.createServer((req, res) => { const f = path.join(root, decodeURIComponent(req.url.split("?")[0]).replace(/\/$/, "/index.html")); fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); res.end(d); } }); });
(async () => {
  const name = process.argv[2], out = process.argv[3] || `bench/results/browser-${name}.json`;
  const cases = require("./matrices.cjs")[name];
  if (!cases) throw new Error("unknown matrix " + name);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-precise-memory-info", "--js-flags=--expose-gc"] });
  const info = { chrome: browser.version(), playwright: require(PW + "/package.json").version, startedAt: new Date().toISOString() };
  const results = [];
  const page = await browser.newPage({ viewport: { width: 430, height: 340 }, deviceScaleFactor: 1 });
  const cdp = await page.context().newCDPSession(page);
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => window.__lab && window.__lab.scenes().length > 0);
  info.gl = await page.evaluate(() => { const c = document.createElement("canvas"); const g = c.getContext("webgl2"); const e = g.getExtension("WEBGL_debug_renderer_info"); return { renderer: e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER), gpuTimer: !!g.getExtension("EXT_disjoint_timer_query_webgl2"), maxTex: g.getParameter(g.MAX_TEXTURE_SIZE), cores: navigator.hardwareConcurrency, webgpu: !!navigator.gpu }; });
  info.cpu = require("os").cpus()[0].model;
  const heap = async () => { await cdp.send("HeapProfiler.collectGarbage"); const m = await cdp.send("Performance.getMetrics"); const g = (n) => m.metrics.find((x) => x.name === n)?.value ?? -1; return { jsHeap: g("JSHeapUsedSize"), nodes: g("Nodes"), listeners: g("JSEventListeners") }; };
  await cdp.send("Performance.enable");
  let i = 0;
  for (const c of cases) {
    i++;
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: c.throttle || 1 });
    const h0 = await heap();
    let r;
    try { r = await page.evaluate((cfg) => window.__lab.run(cfg), c); } catch (e) { r = { cfg: c, error: String(e).slice(0, 300) }; }
    const h1 = await heap();
    r.heap = { before: h0.jsHeap, after: h1.jsHeap, delta: h1.jsHeap - h0.jsHeap };
    results.push(r);
    const s = r.stats;
    console.log(`${String(i).padStart(3)}/${cases.length} ${JSON.stringify(c)} -> ${r.error ? "ERROR " + r.error : `init ${r.initMs.toFixed(0)}ms fps ${s.fpsAvg.toFixed(1)} 1%low ${s.fps1Low.toFixed(1)} dt p50/95/99 ${s.dtMs.p50.toFixed(1)}/${s.dtMs.p95.toFixed(1)}/${s.dtMs.p99.toFixed(1)} js p50/95 ${s.jsMs.p50.toFixed(2)}/${s.jsMs.p95.toFixed(2)} work(js+sync) p50/95/99 ${s.workMs.p50.toFixed(2)}/${s.workMs.p95.toFixed(2)}/${s.workMs.p99.toFixed(2)}`}`);
  }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ info, results }, null, 1));
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
