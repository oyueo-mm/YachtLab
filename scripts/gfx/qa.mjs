#!/usr/bin/env node
/**
 * 그래픽 품질 검증(ART-DIRECTION-1). 실제 게임·연구실 화면을 열어 같은 순간을 찍고, 비용을 재고, 채점 기록을 남긴다.
 *   node scripts/gfx/qa.mjs run <recipe[:case]> [--looks current,next] [--view phone|pc|land] [--out DIR] [--url http://127.0.0.1:5173/YachtLab/]
 *   node scripts/gfx/qa.mjs score <DIR> silhouette=8 material=7 light=8 motion=8 read=9 harmony=8 worst="가장 나쁜 곳"
 * 레시피는 scripts/gfx/recipes/<이름>.mjs. 어떤 WebGL 화면이든 되고 장면 코드를 고칠 필요가 없다(WebGL 호출을 바깥에서 센다).
 * 소프트웨어 렌더링 값이다. 실기기 값이 아니므로 현재와 후보의 비율로만 읽는다.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [cmd, target, ...rest] = process.argv.slice(2);
const opt = (k, d) => { const i = rest.indexOf("--" + k); return i < 0 ? d : rest[i + 1]; };
const VIEWS = { phone: { width: 390, height: 844 }, pc: { width: 1366, height: 768 }, land: { width: 844, height: 390 } };
/** 후보 / 현재의 상한. 넘으면 채택 전에 줄여야 한다. */
const LIMIT = { ms: 1.25, textureMB: 1.5, loadKB: 1.5 };
/** 비율이 커도 절대량이 작으면 문제 삼지 않는다. */
const FREE = { ms: 3, textureMB: 12, loadKB: 400 };
const SCORES = { silhouette: "실루엣", material: "재질", light: "빛", motion: "움직임", read: "가독성", harmony: "조화" };
const PASS = 8;

/** 페이지 안에서 도는 계측기: 그리기 호출, 삼각형, GPU 메모리, 프레임 비용 */
function probe() {
  const P = (window.__gfx = { calls: 0, tris: 0, tex: 0, buf: 0, ms: [], on: false, first: 0 });
  const gls = new Set(), size = new WeakMap(), bound = new WeakMap(); const px = new Uint8Array(4);
  const BPP = { 0x8058: 4, 0x8c43: 4, 0x881a: 8, 0x8814: 16, 0x822d: 2, 0x822f: 4, 0x8229: 1, 0x822b: 2, 0x8c3a: 4, 0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4, 0x1908: 4, 0x1907: 3 };
  const put = (o, n, k) => { P[k] += n - (size.get(o) ?? 0); size.set(o, n); };
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...a) { const c = get.call(this, t, ...a); if (c && /webgl/.test(t)) gls.add(c); return c; };
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!C) continue; const p = C.prototype;
    const wrap = (n, f) => { const o = p[n]; if (o) p[n] = function (...a) { f.call(this, a); return o.apply(this, a); }; };
    const draw = (n, count) => wrap(n, function (a) { P.first ||= performance.now(); P.calls++; if (a[0] === 4) P.tris += count(a) / 3; else if (a[0] >= 5) P.tris += Math.max(0, count(a) - 2); });
    draw("drawElements", (a) => a[1]); draw("drawArrays", (a) => a[2]); draw("drawElementsInstanced", (a) => a[1] * a[4]); draw("drawArraysInstanced", (a) => a[2] * a[3]);
    const of = (gl) => { let b = bound.get(gl); if (!b) bound.set(gl, (b = { unit: 0, t: {}, b: {}, r: null })); return b; };
    wrap("activeTexture", function (a) { of(this).unit = a[0]; });
    wrap("bindTexture", function (a) { const b = of(this); b.t[b.unit + ":" + a[0]] = a[1]; });
    wrap("bindBuffer", function (a) { of(this).b[a[0]] = a[1]; }); wrap("bindRenderbuffer", function (a) { of(this).r = a[1]; });
    wrap("bufferData", function (a) { const o = of(this).b[a[0]]; if (o) put(o, typeof a[1] === "number" ? a[1] : a[1]?.byteLength ?? 0, "buf"); });
    const tex = (gl, target) => { const b = of(gl); return b.t[b.unit + ":" + (target >= 0x8515 && target <= 0x851a ? 0x8513 : target)]; };
    wrap("texStorage2D", function (a) { const o = tex(this, a[0]); if (o) { let n = 0; for (let l = 0; l < a[1]; l++) n += Math.max(1, a[3] >> l) * Math.max(1, a[4] >> l); put(o, n * (BPP[a[2]] ?? 4) * (a[0] === 0x8513 ? 6 : 1), "tex"); } });
    wrap("texImage2D", function (a) { const o = tex(this, a[0]); if (!o || a[1] !== 0) return; const s = a.length > 6 ? { width: a[3], height: a[4] } : a[5]; const w = s?.videoWidth ?? s?.width ?? 0, h = s?.videoHeight ?? s?.height ?? 0; put(o, w * h * (BPP[a[2]] ?? 4) * (a[0] >= 0x8515 && a[0] <= 0x851a ? 6 : 1), "tex"); });
    wrap("generateMipmap", function (a) { const o = tex(this, a[0]); if (o && !o.__mip) { o.__mip = true; put(o, (size.get(o) ?? 0) * 4 / 3, "tex"); } });
    wrap("renderbufferStorageMultisample", function (a) { const o = of(this).r; if (o) put(o, a[1] * a[3] * a[4] * (BPP[a[2]] ?? 4), "tex"); });
    wrap("renderbufferStorage", function (a) { const o = of(this).r; if (o) put(o, a[2] * a[3] * (BPP[a[1]] ?? 4), "tex"); });
    for (const [n, k] of [["deleteTexture", "tex"], ["deleteBuffer", "buf"], ["deleteRenderbuffer", "tex"]]) wrap(n, function (a) { if (a[0] && size.has(a[0])) { P[k] -= size.get(a[0]); size.delete(a[0]); } });
  }
  // 프레임 비용 = 콜백 실행 + 그 프레임에 그린 컨텍스트가 실제로 끝날 때까지
  const raf = window.requestAnimationFrame.bind(window); let batch = null;
  window.requestAnimationFrame = (f) => {
    if (!P.on) return raf(f);
    return raf((t) => {
      const s = performance.now(), before = P.calls; f(t); if (P.calls !== before) for (const g of gls) if (g.canvas.isConnected && !g.isContextLost()) g.readPixels(0, 0, 1, 1, 6408, 5121, px);
      if (batch?.t !== t) { if (batch) P.ms.push(batch.v); batch = { t, v: 0 }; } batch.v += performance.now() - s;
    });
  };
}
/** 사진 한 장의 기계적 결함: 하얗게 날아감, 검게 뭉갬, 대비 */
const look = async (page, b64) => page.evaluate(async (b) => {
  const i = new Image(); i.src = "data:image/png;base64," + b; await i.decode(); const c = document.createElement("canvas"); c.width = 160; c.height = Math.max(1, Math.round((160 * i.height) / i.width)); const g = c.getContext("2d"); g.drawImage(i, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data; let hi = 0, lo = 0, s = 0, s2 = 0; const n = d.length / 4; const lum = [];
  for (let k = 0; k < d.length; k += 4) { const v = 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]; lum.push(v); if (Math.min(d[k], d[k + 1], d[k + 2]) > 250) hi++; if (v < 6) lo++; s += v; s2 += v * v; }
  return { white: +(100 * hi / n).toFixed(1), black: +(100 * lo / n).toFixed(1), contrast: +Math.sqrt(s2 / n - (s / n) ** 2).toFixed(1), lum };
}, b64);
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };

async function run() {
  const { chromium } = await import("playwright").catch(() => import("@playwright/test"));
  const [name, only] = target.split(":"); const recipe = (await import(pathToFileURL(resolve("scripts/gfx/recipes", name + ".mjs")))).default;
  const looks = opt("looks", recipe.looks.join(",")).split(","), view = opt("view", "phone"), url = opt("url", "http://127.0.0.1:5173/YachtLab/"), out = resolve(opt("out", `/tmp/gfx-qa/${target.replace(":", "-")}-${view}`)); mkdirSync(out, { recursive: true });
  const exe = process.env.PW_CHROMIUM_PATH ?? (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);
  const browser = await chromium.launch({ executablePath: exe, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const report = { target, view, at: new Date().toISOString(), looks: {} }; const shots = {};
  for (const l of looks) {
    const page = await browser.newPage({ viewport: VIEWS[view] }); const errors = []; let bytes = 0; const bodies = [];
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
    page.on("response", (r) => { if (/\.(webp|png|jpe?g|glb|gltf|bin|ktx2|avif)(\?|$)/.test(r.url())) bodies.push(r.body().then((b) => { if (page.__count) bytes += b.length; }).catch(() => 0)); });
    await page.route(/workers\.dev|\/api\//, (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("yachtlab.visited.v1", "1")); await page.addInitScript(probe);
    await page.goto(url + (recipe.path ?? "?lab=1#cosmetics-lab")); await recipe.ready?.(page);
    page.__count = true; const t0 = await page.evaluate(() => { window.__gfx.first = 0; return performance.now(); });
    await recipe.open(page, l, only); const first = await page.evaluate((t) => Math.round(window.__gfx.first - t), t0);
    const el = page.locator(recipe.shot).first(); await el.scrollIntoViewIfNeeded(); const pics = []; const start = Date.now();
    for (const t of recipe.times ?? [0]) { await page.waitForTimeout(Math.max(0, t * 1000 - (Date.now() - start))); pics.push((await el.screenshot()).toString("base64")); }
    await page.evaluate(() => { const P = window.__gfx; P.on = true; P.ms = []; P.f0 = [P.calls, P.tris]; }); await page.waitForTimeout(recipe.measure ?? 5000);
    const m = await page.evaluate(() => { const P = window.__gfx; P.on = false; return { ms: P.ms.slice(3), calls: P.calls - P.f0[0], tris: P.tris - P.f0[1], tex: P.tex, buf: P.buf, heap: performance.memory?.usedJSHeapSize ?? null }; });
    await Promise.all(bodies); const n = Math.max(1, m.ms.length + 4); const faults = []; for (const p of pics) faults.push(await look(page, p));
    const change = faults.length > 1 ? faults[0].lum.reduce((a, v, i) => a + Math.abs(v - faults.at(-1).lum[i]), 0) / faults[0].lum.length : 0;
    report.looks[l] = { ms: median(m.ms) && +median(m.ms).toFixed(1), p95: m.ms.length ? +[...m.ms].sort((a, b) => a - b)[Math.floor(m.ms.length * 0.95)].toFixed(1) : null, frames: m.ms.length, calls: Math.round(m.calls / n), tris: Math.round(m.tris / n), textureMB: +(m.tex / 1048576).toFixed(1), bufferMB: +(m.buf / 1048576).toFixed(1), loadKB: Math.round(bytes / 1024), firstFrameMs: first, white: Math.max(...faults.map((f) => f.white)), black: Math.max(...faults.map((f) => f.black)), contrast: faults[0].contrast, change: +change.toFixed(1), errors };
    shots[l] = pics; pics.forEach((p, i) => writeFileSync(join(out, `${l}-${i}.png`), Buffer.from(p, "base64"))); await page.close();
  }
  // 비교 시트: 줄 = 현재·후보, 칸 = 같은 순간
  const page = await browser.newPage(); const sheet = await page.evaluate(async ({ shots, w }) => {
    const rows = []; for (const [l, a] of Object.entries(shots)) rows.push([l, await Promise.all(a.map(async (b) => { const i = new Image(); i.src = "data:image/png;base64," + b; await i.decode(); return i; }))]);
    const cols = Math.max(...rows.map((r) => r[1].length)), k = Math.min(1, w / (cols * rows[0][1][0].width)); const hs = rows.map((r) => Math.max(...r[1].map((i) => i.height)) * k + 22); const c = document.createElement("canvas"); c.width = Math.round(cols * rows[0][1][0].width * k); c.height = Math.round(hs.reduce((a, b) => a + b)); const g = c.getContext("2d"); g.fillStyle = "#111"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; let y = 0;
    rows.forEach(([l, a], r) => { g.fillStyle = "#fff"; g.font = "14px sans-serif"; g.fillText(l, 6, y + 16); a.forEach((i, x) => g.drawImage(i, x * rows[0][1][0].width * k, y + 22, i.width * k, i.height * k)); y += hs[r]; }); return c.toDataURL("image/png").split(",")[1];
  }, { shots, w: 1900 }); writeFileSync(join(out, "sheet.png"), Buffer.from(sheet, "base64")); await browser.close();
  const [a, b] = looks.map((l) => report.looks[l]); report.problems = [];
  if (a && b) for (const k of Object.keys(LIMIT)) if (b[k] > a[k] * LIMIT[k] && b[k] - a[k] > FREE[k]) report.problems.push(`${k}: ${a[k]} → ${b[k]} (상한 ${LIMIT[k]}배)`);
  for (const [l, r] of Object.entries(report.looks)) { if (r.errors.length) report.problems.push(`${l}: 페이지 오류 ${r.errors[0]}`); if (r.contrast < 4) report.problems.push(`${l}: 화면이 비었거나 단색`); }
  if (b && b.white > 6 && b.white > a.white * 1.5) report.problems.push(`하얗게 날아간 면적 ${b.white}%`); if (b && b.black > 25 && b.black > a.black * 1.5) report.problems.push(`검게 뭉갠 면적 ${b.black}%`);
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2)); console.table(Object.fromEntries(Object.entries(report.looks).map(([l, { errors, ...r }]) => [l, r])));
  console.log(report.problems.length ? "고칠 것:\n- " + report.problems.join("\n- ") : "기계 검사 통과"); console.log("비교 시트:", join(out, "sheet.png"));
}

function score() {
  const vals = Object.fromEntries(rest.filter((r) => r.includes("=")).map((r) => [r.slice(0, r.indexOf("=")), r.slice(r.indexOf("=") + 1)])); const report = JSON.parse(readFileSync(join(target, "report.json"), "utf8"));
  const missing = Object.keys(SCORES).filter((k) => !(Number(vals[k]) >= 1 && Number(vals[k]) <= 10)); if (missing.length || !vals.worst) { console.error("빠진 항목:", [...missing, ...(vals.worst ? [] : ["worst"])].join(", ")); process.exit(1); }
  const low = Object.keys(SCORES).filter((k) => Number(vals[k]) < PASS); const file = join(target, "rounds.jsonl"); const round = existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").length + 1 : 1;
  appendFileSync(file, JSON.stringify({ round, at: new Date().toISOString(), ...vals, ms: report.looks.next?.ms ?? null, problems: report.problems }) + "\n");
  const ok = !low.length && !report.problems.length; console.log(`${round}회차: ${ok ? "연구실에 올려도 됨" : "더 고치기"}`); if (low.length) console.log("낮은 항목:", low.map((k) => `${SCORES[k]} ${vals[k]}`).join(", ")); if (report.problems.length) console.log("비용·결함:", report.problems.join(" / ")); if (!ok) console.log("다음에 고칠 곳:", vals.worst); process.exit(ok ? 0 : 2);
}

if (cmd === "run" && target) await run(); else if (cmd === "score" && target) score(); else { console.error("사용법: qa.mjs run <recipe[:case]> | score <DIR> 항목=점수 … worst=\"…\""); process.exit(1); }
