// Screenshots of every scene (dpr 2) for the OWNER's visual judgement (D-1180). Software rendering: colours/shape are exact, timing is irrelevant here.
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require(process.env.PW_PATH || "/opt/node-tools/node_modules/playwright");
const root = path.join(__dirname, "..", "lab-dist"); const outDir = process.argv[2];
const mime = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm" };
const server = http.createServer((req, res) => { const f = path.join(root, decodeURIComponent(req.url.split("?")[0]).replace(/\/$/, "/index.html")); fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); res.end(d); } }); });
const shots = [
  ["baseline-deep-sea", { scene: "board-prod", board: "board.deep_sea" }, 2500],
  ["proto-water-hybrid", { scene: "water", hybrid: true, snow: 300 }, 2500],
  ["proto-water-pure-shader", { scene: "water", hybrid: false, snow: 300 }, 2500],
  ["baseline-sakura", { scene: "board-prod", board: "board.sakura" }, 2500],
  ["proto-petals-gl-wasm-5000", { scene: "particles", tech: "gl-wasm-simd", n: 1500 }, 2500],
  ["baseline-meadow", { scene: "board-prod", board: "board.meadow" }, 2500],
  ["proto-grass-5000", { scene: "grass", n: 5000 }, 2500],
  ["baseline-ink-landscape", { scene: "board-prod", board: "board.ink_landscape" }, 2500],
  ["proto-ink-gpu", { scene: "ink-gpu" }, 4000],
  ["baseline-zen-garden", { scene: "board-prod", board: "board.zen_garden" }, 2500],
  ["proto-sand-gpu", { scene: "ink-gpu", sand: true }, 4000],
];
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); const port = server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport: { width: 430, height: 340 }, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForFunction(() => window.__lab);
  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, cfg, wait] of shots) { await page.evaluate((c) => window.__lab.show(c), cfg); await page.waitForTimeout(wait); await page.locator("#stage").screenshot({ path: path.join(outDir, name + ".png") }); console.log("shot", name); }
  await browser.close(); server.close();
})();
