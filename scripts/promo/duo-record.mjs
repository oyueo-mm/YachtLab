// 두 사람 화면을 함께 찍는 프레임 고정 촬영 (PROMO-HOOKS-1 친구 편). 실제 초대 링크로 방에 들어가고 실제 서버 코드(로컬 Worker)로 한 턴씩 둔다.
// 사용: npm run build && npx vite preview --port 5174, 로컬 Worker(tests/helpers/wrangler.ts startLocalWorker, ALLOWED_ORIGINS=http://127.0.0.1:5174) 뒤
//   node scripts/promo/duo-record.mjs --out RAW --base http://127.0.0.1:5174/YachtLab/ --server http://127.0.0.1:8799
// 손님은 꾸미기가 없으므로 서버의 looks 메시지에 장착 모습만 채워 넣는다(회원이 장착했을 때와 같은 그림). 주사위 눈은 서버가 정한 그대로다.
import fs from "node:fs";
import { session, launch, opt, BASE } from "./lib.mjs";

const OUT = `${opt("out", "/tmp/promo-raw")}/duo`, SERVER = opt("server", "http://127.0.0.1:8799"), DSF = Number(opt("dsf", 2.45)), FPS = 30, PROBE = process.argv.includes("--probe");
const FMT = { vw: 400, vh: Number(opt("vh", 880)), w: 0, h: 0, mobile: true }, CLIP_H = 310;
const LOOKS = [{ board: opt("board1", "board.deep_sea"), boardLv: 3, dice: opt("dice1", "dice.heaven_wing"), diceLv: 3 }, { board: opt("board2", "board.sakura"), boardLv: 3, dice: opt("dice2", "dice.ruby"), diceLv: 3 }];
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });

const browser = await launch();
const seatOrder = []; // 방장, 친구 순서의 자리 id
const open = async () => {
  const { page } = await session(browser, FMT, { settings: { fxQuality: "high", shortcuts: false }, dsf: DSF, asGpu: true });
  await page.unroute(/workers\.dev|api\.yachtdicelab|\/api\//); // 이 촬영은 로컬 서버를 쓴다
  await page.route(/workers\.dev|api\.yachtdicelab/, (r) => r.abort());
  await page.routeWebSocket(/.*/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((m) => {
      if (typeof m !== "string" || !m.includes('"looks"')) return ws.send(m);
      const msg = JSON.parse(m);
      for (const id of Object.keys(msg.looks ?? {})) { if (!seatOrder.includes(id)) seatOrder.push(id); Object.assign(msg.looks[id], LOOKS[Math.min(seatOrder.indexOf(id), 1)]); }
      ws.send(JSON.stringify(msg));
    });
  });
  await page.addInitScript(() => {
    const log = [], ev = []; ev.push = (e) => { log.push({ ...e, at: performance.now() }); return 0; };
    window.__fxlog = log; window.__yachtlabFxEvents = ev;
  });
  await page.clock.install();
  return page;
};
const SYNC = () => { // step-record.mjs와 같은 방법: CSS 움직임을 가상 시각에 맞춘다
  const now = performance.now(), store = (window.__ysync ??= new WeakMap());
  for (const a of document.getAnimations()) {
    let s = store.get(a);
    if (!s) { store.set(a, (s = { v0: now })); a.pause(); a.currentTime = 0; continue; }
    const t = now - s.v0, end = a.effect?.getComputedTiming?.().endTime;
    if (Number.isFinite(end) && t >= end) { try { a.finish(); } catch { /* done */ } } else a.currentTime = t;
  }
};
const A = await open(), B = await open(), pages = [A, B];
const real = (ms) => new Promise((r) => setTimeout(r, ms));
const step = (ms, who = pages) => Promise.all(who.map(async (p) => { await p.clock.runFor(ms); await p.evaluate(SYNC); }));
const go = async (p, url) => { await p.goto(url); await p.clock.pauseAt(await p.evaluate(() => Date.now() + 1000)); };
/** 조건이 될 때까지 가상 시계를 조금씩 돌리며 기다린다(촬영하지 않음). */
const until = async (loc, label) => { for (let i = 0; i < 120; i++) { if (await loc.isVisible()) return; await step(50); await real(80); } throw new Error("never shown: " + label); };

const q = `?online-server=${encodeURIComponent(SERVER)}`;
await go(A, `${BASE}${q}#online`); await go(B, `${BASE}${q}#online`);
await until(A.getByRole("tab", { name: "친구 대전" }), "tab"); await A.getByRole("tab", { name: "친구 대전" }).click();
await until(A.getByRole("button", { name: "방 만들기" }), "create"); await A.getByRole("button", { name: "방 만들기" }).click();
await until(A.getByLabel("초대 링크"), "link").catch(() => {});
await until(A.getByText("초대 링크 복사"), "copy");
const code = (await A.getByLabel("초대 코드").textContent()).trim();
for (let i = 0; i < 10; i++) { await step(100); await real(60); }

const frames = [], marks = {}, taps = [], clip = [120, 60]; // 위·아래 화면에서 찍을 구역의 시작 높이(css px)
const shoot = async (ms, speed = 1) => {
  for (let i = 0, n = Math.round((ms / 1000) * FPS); i < n; i++) {
    await step((1000 / FPS) * (typeof speed === "function" ? speed(i / FPS) : speed));
    const id = String(frames.length).padStart(5, "0");
    await Promise.all(pages.map((p, k) => p.screenshot({ path: `${OUT}/${"ab"[k]}${id}.jpg`, type: "jpeg", quality: 90, clip: { x: 0, y: clip[k], width: FMT.vw, height: CLIP_H } })));
    frames.push(await Promise.all(pages.map((p) => p.evaluate(() => performance.now()))));
  }
};
const mark = (n) => { marks[n] = frames.length / FPS; };
const tap = async (k, loc, note) => {
  const b = await loc.boundingBox(); taps.push({ k, o: frames.length / FPS, x: b.x + b.width / 2, y: b.y + b.height / 2 - clip[k], note });
  await shoot(PROBE ? 40 : 200); await loc.click(); await pages[k].mouse.move(2, 2); await real(250);
};
const L = PROBE ? 0.15 : 1;

mark("link"); await shoot(500 * L);
await tap(0, A.getByRole("button", { name: "초대 링크 복사" }), "copy"); await shoot(450 * L);
// 친구가 링크를 연다
mark("open"); await go(B, `${BASE}${q}&room=${code}&utm_source=invite&utm_medium=invite#online`);
await (async () => { for (let i = 0; i < 100 && !(await B.getByRole("button", { name: "입장하기" }).isVisible()); i++) { await step(50, [B]); await real(80); } })();
await shoot(1000 * L);
await tap(1, B.getByRole("button", { name: "입장하기" }), "join");
const start = A.getByRole("button", { name: "게임 시작" });
for (let i = 0; i < 40 && !(await start.isEnabled()); i++) { await step(16); await real(60); }
clip[1] = 120; mark("joined"); await shoot(1200 * L);
await start.click(); await real(300);
for (const p of pages) for (let i = 0; i < 80 && !(await p.locator(".nextgfx-canvas").count()); i++) { await step(33); await real(80); }
for (let i = 0; i < 25; i++) { await step(50); await real(120); } // 첫 그림이 준비될 때까지
for (let k = 0; k < 2; k++) clip[k] = await pages[k].evaluate(() => Math.round(document.querySelector(".seat-chip")?.getBoundingClientRect().top ?? 400) - 6);
if (PROBE) for (const [k, p] of pages.entries()) await p.screenshot({ path: `${OUT}/full${k}.jpg`, type: "jpeg" });
mark("game"); await shoot(400 * L);
for (const [k, p] of pages.entries()) {
  if (k >= Number(opt("turns", 2))) break; // --turns 1: 첫 차례만
  const roll = p.locator(".roll-button");
  for (let i = 0; i < 80 && !(await roll.isEnabled()); i++) { await step(33); await real(60); }
  mark(`turn${k}`);
  await roll.click(); await p.mouse.move(2, 2); await real(500);
  await shoot(PROBE ? 1600 : 2900, (t) => (t > 0.3 && t < 1.1 ? 0.55 : 1));
  if (k === 0) { // 가장 높은 칸에 적고 차례를 넘긴다
    const i = await p.evaluate(() => { let b = -1, j = 0; [...document.querySelectorAll(".score-option")].forEach((o, n) => { const v = parseInt(o.textContent.replace(/\D/g, ""), 10); if (v > b) { b = v; j = n; } }); return j; });
    mark("score"); await p.locator(".score-option").nth(i).click(); await p.mouse.move(2, 2); await real(400); await shoot(1100 * L);
  }
}
mark("end"); await shoot(opt("turns", "2") === "1" ? 100 : 2600 * L);
const fx = await Promise.all(pages.map((p) => p.evaluate(() => window.__fxlog)));
const events = fx.map((l, k) => l.map((e) => { const i = frames.findIndex((f) => f[k] >= e.at); return { type: e.type, id: e.id ?? 0, strength: e.strength ?? null, x: e.x ?? null, o: i < 0 ? null : i / FPS }; }));
fs.writeFileSync(`${OUT}/timeline.json`, JSON.stringify({ fps: FPS, n: frames.length, marks, taps, fx: events, dsf: DSF, clipH: CLIP_H }));
console.log("frames", frames.length, JSON.stringify(marks), clip);
await browser.close();
