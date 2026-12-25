// 프레임 고정 촬영: 실제 게임 화면을 "가상 시계"로 한 프레임씩 진행시키며 찍는다 (MARKETING-KNOWLEDGE-1).
// 소프트웨어 렌더러(GPU 없음)는 실시간 녹화 때 프레임이 끊기므로(약 19fps), 시계를 멈추고 1/30초씩 진행 → 스크린샷을 반복해
// 일정한 30fps 프레임을 얻는다. 같은 방법으로 슬로모션(가상 시간을 느리게 진행)·속도 램프도 부드럽게 찍힌다.
// - 게임 화면만 찍는다(합성·생성 화면 없음). 장면 연출은 시드 고정이며 확률·평균을 대표하지 않는다.
// - 시계는 performance.now·rAF·타이머를 제어한다. CSS 애니메이션·전환은 별도 시계라 매 프레임 document.getAnimations()를 가상 시각에 맞춰 직접 이동시킨다.
// - 효과음은 실시간 Web Audio라 찍을 수 없다. 대신 게임이 알리는 충돌·착지 이벤트(window.__yachtlabFxEvents)의 가상 시각을 기록해
//   소리 설계(sound-design)가 화면과 프레임 단위로 맞물리게 한다.
// 사용: 시나리오 파일(scenarios.mjs)이 stepFilm()을 호출한다. node scripts/promo/scenarios.mjs <시나리오> --out <폴더>
import fs from "node:fs";
import { PORTRAIT, session, launch, BASE } from "./lib.mjs";

/** 가상 시각에 맞춰 CSS 애니메이션·전환을 직접 진행시킨다(페이지 안에서 실행). */
const SYNC_ANIMATIONS = () => {
  const now = performance.now();
  const store = (window.__ysync ??= new WeakMap());
  for (const a of document.getAnimations()) {
    let s = store.get(a);
    if (!s) {
      s = { v0: now };
      store.set(a, s);
      a.pause();
      a.currentTime = 0;
      continue;
    }
    const t = now - s.v0;
    const end = a.effect?.getComputedTiming?.().endTime;
    if (Number.isFinite(end) && t >= end) {
      try { a.finish(); } catch { /* already finished */ }
    } else a.currentTime = t;
  }
};

/**
 * @param {{name:string, outDir:string, fmt?:object, dsf?:number, look?:object, seed?:number, settings?:object, hash?:string, fps?:number, quality?:number}} o
 * @param {(rig:Rig)=>Promise<void>} script  rig: { page, shoot, skip, mark, press, click, settle }
 */
export async function stepFilm(o, script) {
  const { name, outDir, fmt = PORTRAIT, dsf = 3, look, seed, settings, hash = "#solo", fps = 30, quality = 90, clip, ready = ".roll-button", prepare, warmMs = 2500, asGpu = false, onlyMarks } = o; // onlyMarks: 이 표시가 붙은 구간만 그림으로 남긴다(나머지는 시간만 흐르고 프레임 번호는 그대로)
  // asGpu: GPU 기기와 같은 그림으로 찍기(가상 시계를 접속 전에 멈춰 느린 렌더가 품질을 낮추지 않게 한다) // ready: 준비 완료를 알리는 선택자, prepare(page): 접속 전 준비(서버 모의 등), warmMs: 첫 렌더를 기다리는 실시간(ms) // clip: 화면 일부만 찍을 때 CSS px 사각형 {x,y,width,height}
  const dir = `${outDir}/${name}`;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const browser = await launch();
  const { ctx, page } = await session(browser, fmt, { look, seed, settings, dsf, asGpu });
  // 게임이 알리는 충돌·착지·굴림 이벤트의 가상 시각을 기록한다(오디오 동기화용).
  await page.addInitScript(() => {
    const log = [];
    const ev = [];
    ev.push = function (e) { log.push({ ...e, at: performance.now() }); return 0; };
    window.__fxlog = log;
    window.__yachtlabFxEvents = ev;
  });
  if (prepare) await prepare(page);
  if (asGpu) {
    await page.clock.install();
    await page.goto(`${BASE}${hash}`);
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    for (let i = 0; i < 80 && !(await page.locator(ready).first().isVisible()); i++) { await page.clock.runFor(100); await page.waitForTimeout(100); }
    for (let i = 0; i < 20; i++) { await page.clock.runFor(66); await page.waitForTimeout(warmMs / 20); } // 첫 렌더와 그림 내려받기(실시간 대기, 가상 시계는 조금만)
  } else {
    await page.goto(`${BASE}${hash}`);
    await page.locator(ready).first().waitFor({ state: "visible", timeout: 60000 });
    await page.locator(".nextgfx-canvas, .board-fx-canvas").first().waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(warmMs); // 첫 렌더(실시간)
    await page.clock.install();
    const d0 = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(d0 + 100);
  }

  const stepMs = 1000 / fps;
  const frames = []; // 프레임 i = 출력 i/fps초. v = 촬영 시작 기준 가상 시각(ms)
  const marks = {};
  let section = null;
  let v0 = await page.evaluate(() => performance.now());
  let vNow = v0;
  let vRef = v0;

  const advance = async (ms) => {
    if (ms > 0) await page.clock.runFor(ms);
    vNow += ms;
    await page.evaluate(SYNC_ANIMATIONS);
  };
  const rig = {
    page,
    /** 촬영 없이 가상 시간만 진행(준비 동작). */
    async skip(ms, chunk = 50) { for (let t = 0; t < ms; t += chunk) await advance(Math.min(chunk, ms - t)); },
    /** 가상 시간 기준점(굴림 시작 등). shoot의 속도 함수가 기준점 이후 경과 가상 시간(ms)을 받는다. */
    ref() { vRef = vNow; },
    /** outMs 길이만큼 촬영. speed: 1=실시간, 0.25=4배 느리게, 함수 (u=0~1, vrel=ref 이후 가상 ms)=>속도. 프레임마다 가상 시간을 speed×(1/fps)만큼만 진행한다. */
    async shoot(outMs, speed = 1) {
      const n = Math.max(1, Math.round((outMs / 1000) * fps));
      for (let i = 0; i < n; i++) {
        const sp = typeof speed === "function" ? speed(n === 1 ? 0 : i / (n - 1), vNow - vRef) : speed;
        await advance(stepMs * sp);
        const idx = frames.length;
        const file = `f${String(idx).padStart(5, "0")}.jpg`;
        if (!onlyMarks || onlyMarks.includes(section)) await page.screenshot({ path: `${dir}/${file}`, type: "jpeg", quality, ...(clip ? { clip } : {}) });
        frames.push({ f: file, v: +(vNow - v0).toFixed(2) });
      }
    },
    mark(label) { marks[label] = frames.length / fps; section = label; },
    async press(key) { await page.keyboard.press(key); await rig.settle(); },
    /** 마지막으로 착지한 주사위 id의 화면 좌표를 눌러 고정(마우스라서 단축키 번호 표시가 뜨지 않는다). */
    async clickDie(id) {
      const p = await page.evaluate((want) => { const l = (window.__fxlog || []).filter((e) => e.type === "land" && e.id === want).pop(); return l ? { x: l.x, y: l.y } : null; }, id);
      if (!p) throw new Error(`die ${id} has no land position`);
      await page.mouse.click(p.x, p.y);
      await rig.settle();
    },
    async click(locator) { await locator.click(); await rig.settle(); },
    /** 비동기 처리(React 갱신·물리 계산)가 끝날 시간을 실시간으로 준다. */
    async settle(ms = 80) { await page.waitForTimeout(ms); },
  };
  await script(rig);

  const fx = (await page.evaluate(() => window.__fxlog)).map((e) => ({ type: e.type, strength: e.strength ?? null, id: e.id ?? null, x: e.x ?? null, y: e.y ?? null, v: +(e.at - v0).toFixed(2) }));
  // 가상 시각 → 출력 시각 (프레임 v는 단조 증가)
  const outOf = (v) => {
    if (!frames.length || v < 0) return null;
    let k = frames.findIndex((fr) => fr.v >= v);
    if (k < 0) return null;
    if (k === 0) return 0;
    const a = frames[k - 1], b = frames[k];
    return (k - 1 + (v - a.v) / Math.max(b.v - a.v, 1e-6)) / fps;
  };
  for (const e of fx) e.o = outOf(e.v);
  const timeline = { name, fps, width: (clip?.width ?? fmt.vw) * dsf, height: (clip?.height ?? fmt.vh) * dsf, fit: clip ? "height" : "box", clip: clip ?? null, view: { w: fmt.vw, h: fmt.vh }, frames, marks, fx };
  fs.writeFileSync(`${dir}/timeline.json`, JSON.stringify(timeline));
  await ctx.close();
  await browser.close();
  return timeline;
}
