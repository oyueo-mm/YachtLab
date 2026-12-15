// 실제 게임 화면 자동 녹화 → 홍보 영상·스크린샷 (GROWTH-EXECUTION-1 §5, 문서 docs/growth/PROMO-PACKAGE-1/README.md)
// 사용: npm run dev (127.0.0.1:5173) 를 띄운 뒤
//   node scripts/promo/record-clips.mjs --out /mnt/project-files/promo-1 [--base http://127.0.0.1:5173/YachtLab/] [clip ...]
// 클립은 시드 고정(tests/ui/helpers.ts SEEDS)으로 재현된다. 네트워크 API는 막고 보관된 모습(own-look)만 장착한다.
import fs from "node:fs";
import { OUT, BASE, only, SEED, PORTRAIT, WIDE, session, launch } from "./lib.mjs";
import { startCast, encode, startAudio, stopAudio } from "./cast.mjs";

async function film(name, fmt, opts, script, trim) {
  // 소프트웨어 렌더러 녹화는 가끔 클릭 시간 초과가 나므로 새 브라우저로 최대 3번 시도하고, 성공한 녹화만 저장한다.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const browser = await launch();
    const { ctx, page } = await session(browser, fmt, { ...opts, sound: true });
    const dir = `/tmp/promo-frames/${name}`;
    let cast = null;
    // 장면이 준비된 뒤에만 녹화를 시작한다(로딩 화면을 영상에 넣지 않는다).
    let audioStart = 0;
    const begin = async () => { cast = await startCast(page, dir); audioStart = await startAudio(page); };
    const t0 = Date.now();
    let failure = null;
    try { await script(page, begin); } catch (e) { failure = e; }
    const frames = cast ? await cast.stop() : [];
    const audioFiles = cast ? await stopAudio(page, dir).catch(() => []) : [];
    await ctx.close(); await browser.close();
    if (!failure && frames.length) {
      fs.mkdirSync(`${OUT}/video`, { recursive: true });
      encode(dir, frames, `${OUT}/video/${name}.mp4`, { w: fmt.w, h: fmt.h, trim: trim ?? [1.35, 1e9], audio: { files: audioFiles, startedAt: audioStart } });
      console.log(`  audio tracks: ${audioFiles.length}`);
      console.log(`${name}: ${frames.length} frames, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      return;
    }
    console.error(`${name} 시도 ${attempt} 실패:`, String(failure?.message ?? "no frames").split("\n")[0]);
  }
  process.exitCode = 1;
}

const go = (page, hash) => page.goto(`${BASE}${hash}`);
const roll = (page) => page.locator(".roll-button").click();
const record = (page, cat) => page.locator(`[data-category="${cat}"] .score-option`).first().click();

const HEAVEN = { board: "board.heaven", boardLv: 3, dice: "dice.heaven_wing" };
const HELL = { board: "board.hell", boardLv: 3, dice: "dice.hell_ember" };

// 요트 달성: 보드 감상 → 굴림(첫 굴림에 요트) → 요트 기록
const ready = async (page) => {
  await page.locator(".roll-button").waitFor({ state: "visible" });
  await page.locator(".nextgfx-canvas, .board-fx-canvas").first().waitFor({ state: "attached", timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(2500);
};
const yachtClip = () => async (page, begin) => {
  await go(page, "#solo");
  await ready(page);
  await begin();
  await page.waitForTimeout(1800);
  await roll(page);
  await page.waitForTimeout(3600);
  await record(page, "yacht");
  await page.waitForTimeout(3200);
};

// AI 대전: 홈 → AI 대전 → 설정 → 게임 시작 → 내 차례 굴림·기록(가장 높은 점수 칸) 몇 턴. AI 차례는 실제 AI가 둔다.
const bestScore = (page) => page.evaluate(() => {
  const opts = [...document.querySelectorAll(".score-option")];
  let best = -1, bi = 0;
  opts.forEach((o, i) => { const v = parseInt((o.textContent || "").replace(/[^0-9]/g, ""), 10); if (!Number.isNaN(v) && v > best) { best = v; bi = i; } });
  return bi;
});
const aiClip = (turns) => async (page, begin) => {
  await go(page, "#");
  await page.locator("button:visible", { hasText: "AI 대전" }).first().waitFor();
  await page.waitForTimeout(1500);
  await begin();
  await page.waitForTimeout(1200);
  await page.locator("button:visible", { hasText: "AI 대전" }).first().click();
  await page.waitForTimeout(1500);
  await page.getByText("어려움", { exact: true }).first().click();
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "게임 시작" }).click();
  await page.locator(".roll-button").waitFor({ state: "visible" });
  await page.waitForTimeout(1500);
  for (let t = 0; t < turns; t++) {
    await page.locator(".roll-button:not([disabled])").waitFor({ timeout: 60000 });
    await roll(page);
    await page.waitForTimeout(2600);
    const i = await bestScore(page);
    await page.locator(".score-option").nth(i).click();
    await page.waitForTimeout(1500);
  }
  await page.waitForTimeout(1500);
};
const boardClip = (look) => async (page, begin) => {
  await go(page, "#solo");
  await ready(page);
  await begin();
  await page.waitForTimeout(1500);
  await roll(page);
  await page.waitForTimeout(3300);
};
const clips = {
  "yacht-heaven": () => film("yacht-heaven-9x16", PORTRAIT, { look: HEAVEN, seed: SEED.yacht }, yachtClip()),
  "yacht-hell": () => film("yacht-hell-9x16", PORTRAIT, { look: HELL, seed: SEED.yacht }, yachtClip()),
  "yacht-classic": () => film("yacht-classic-9x16", PORTRAIT, { seed: SEED.yacht }, yachtClip()),
  "ai-challenge": () => film("ai-challenge-9x16", PORTRAIT, { settings: { aiSpeed: "fast" } }, aiClip(3)),
  ...Object.fromEntries(["heaven", "hell", "deep_sea", "volcano", "sakura", "marble"].map((b) => [`board-${b}`, () => film(`board-${b}-9x16`, PORTRAIT, { look: { board: `board.${b}`, boardLv: 3, ...(b === "heaven" ? { dice: "dice.heaven_wing" } : b === "hell" ? { dice: "dice.hell_ember" } : {}) }, seed: SEED.large }, boardClip())])),
  "yacht-heaven-wide": () => film("yacht-heaven-16x9", WIDE, { look: HEAVEN, seed: SEED.yacht }, yachtClip()),
};

const names = only.length ? only : Object.keys(clips);
for (const n of names) {
  if (!clips[n]) { console.error("unknown clip", n); process.exitCode = 1; continue; }
  await clips[n]();
}
