// 홍보 영상 촬영 시나리오 (MARKETING-KNOWLEDGE-1). 프레임 고정 촬영(step-record.mjs)으로 실제 게임 화면만 찍는다.
// 사용: npx vite --host 127.0.0.1 --port 5173 &   그리고
//   node scripts/promo/scenarios.mjs last-die --out /mnt/project-files/promo-2/raw [--dsf 3] [--look heaven|hell|classic]
// 시나리오는 시드 고정 "재현 연출"이다. 평균적인 플레이·확률을 대표하지 않으며, 영상 안과 캡션에 그렇게 밝힌다.
import { stepFilm } from "./step-record.mjs";
import { args, opt, SEED } from "./lib.mjs";

const OUT = opt("out", "/tmp/promo-raw");
const DSF = Number(opt("dsf", 3));
const LOOKS = {
  heaven: { board: "board.heaven", boardLv: 3, dice: "dice.heaven_wing" },
  hell: { board: "board.hell", boardLv: 3, dice: "dice.hell_ember" },
  volcano: { board: "board.volcano", boardLv: 3 },
  // 꾸미기 쇼케이스(정지 이미지용): 테마가 맞는 보드판+주사위 짝. 소유 여부와 무관한 로컬 own-look 설정이라 계정·서버에 영향이 없다.
  forest: { board: "board.forest", boardLv: 3, dice: "dice.wood_oak" },
  lava: { board: "board.volcano", boardLv: 3, dice: "dice.lava" },
  deepsea: { board: "board.deep_sea", boardLv: 3, dice: "dice.sea_pearl" },
  ink: { board: "board.ink_landscape", boardLv: 3, dice: "dice.ink_hanji" },
  neon: { board: "board.neon_grid", boardLv: 3, dice: "dice.neon_cyan" },
  sakura: { board: "board.sakura", boardLv: 3, dice: "dice.sakura" },
  gold: { board: "board.gold_vault", boardLv: 3, dice: "dice.gold_ruby" },
  marble: { board: "board.marble", boardLv: 3, dice: "dice.marble_white" },
  space: { board: "board.space", boardLv: 3, dice: "dice.galaxy" },
  storm: { board: "board.storm", boardLv: 3, dice: "dice.thunder" },
  // 12-24 새 3D 배경·새 주사위. 어두운 바다 위 밝은 주사위라 작은 화면에서도 눈이 읽힌다.
  "sea-angel": { board: "board.deep_sea", boardLv: 3, dice: "dice.heaven_wing", diceLv: 3 },
  "volcano-angel": { board: "board.volcano", boardLv: 3, dice: "dice.heaven_wing", diceLv: 3 },
  "sakura-angel": { board: "board.sakura", boardLv: 3, dice: "dice.heaven_wing", diceLv: 3 },
  classic: undefined,
};
// 이름 대신 "forest+galaxy"처럼 보드판과 주사위를 바로 적을 수 있다(둘 다 3단계).
const pair = (n) => { const [b, d] = n.split("+"); return d ? { board: `board.${b}`, boardLv: 3, dice: `dice.${d}`, diceLv: 3 } : LOOKS[n]; };
const look = pair(opt("look", "heaven"));

/**
 * 시드 1864(엔진 시뮬레이션으로 탐색, 솔로): 1굴림 6·6·6·5·6 → 6 네 개를 고정 → 2굴림 마지막 주사위 4(실패) → 3굴림(마지막) 6 → 요트.
 * 보여 주는 것: 상황(네 개의 6) → 목표(마지막 한 개) → 행동(고정·굴림) → 긴장(첫 시도 실패 뒤 마지막 기회) → 결과(요트).
 * 주사위 id: 0,1,2,4가 6, 3이 5. 단축키 설정을 꺼 주사위 위 번호 배지가 뜨지 않게 하고, 고정은 마우스로 누르고, 굴림은 버튼을 눌러(눌린 주사위에 포커스가 남아 스페이스가 고정을 뒤집는다) 마우스를 구석으로 치워 툴팁을 막는다.
 * 속도 램프: 굴림은 실제로 0.8초 안팎이라 충돌 구간만 느리게(0.35~0.18배) 촬영한다. 슬로모션은 가상 시계를 느리게 진행한 것이라 프레임이 부드럽다.
 */
const slow = (a, b, mid, tail) => (u, v) => (v < a ? 1 : v < b ? mid : tail);
async function lastDie(rig) {
  const { page } = rig;
  rig.mark("establish");
  await rig.shoot(700);
  // 1굴림: 충돌 구간(가상 0.3~0.85초)을 느리게
  rig.mark("roll1");
  rig.ref();
  await page.locator(".roll-button").click();
  await page.mouse.move(4, 4);
  await rig.settle(200);
  await rig.shoot(2900, slow(300, 880, 0.38, 1));
  // 네 개의 6 고정(id 0,1,2,4)
  rig.mark("hold");
  for (const id of [0, 1, 2, 4]) { await rig.clickDie(id); await page.mouse.move(4, 4); await rig.shoot(180); }
  await rig.shoot(900);
  // 2굴림(실패: 4가 나온다)
  rig.mark("roll2");
  rig.ref();
  await page.locator(".roll-button").click();
  await page.mouse.move(4, 4);
  await rig.settle(200);
  await rig.shoot(2100, slow(250, 700, 0.45, 1));
  await rig.shoot(500);
  // 3굴림(마지막): 충돌마다 느리게, 마지막 구르기는 가장 느리게
  rig.mark("roll3");
  rig.ref();
  await page.locator(".roll-button").click();
  await page.mouse.move(4, 4);
  await rig.settle(200);
  await rig.shoot(3300, (u, v) => (v < 180 ? 1 : v < 450 ? 0.35 : v < 760 ? 0.16 : 1));
  rig.mark("yacht");
  await rig.shoot(1200);
  // 요트 기록
  rig.mark("record");
  await page.locator('[data-category="yacht"] .score-option').first().click();
  await page.mouse.move(4, 4);
  await rig.settle(200);
  await rig.shoot(3000);
}

/** 보드 굴림 매크로: 한 번 굴려 충돌·착지를 슬로모션으로(소리 중심 시제품용). 시드 563은 첫 굴림 요트. */
async function macroRoll(rig) {
  const { page } = rig;
  rig.mark("establish");
  await rig.shoot(500);
  rig.mark("roll1");
  rig.ref();
  await page.locator(".roll-button").click();
  await page.mouse.move(4, 4);
  await rig.settle(200);
  await rig.shoot(3600, (u, v) => (v < 120 ? 1 : v < 420 ? 0.3 : v < 900 ? 0.22 : 1));
  await rig.shoot(500);
}

/**
 * 세로 전용 촬영(portrait-tall): 게임의 태블릿 세로 폭(768 CSS px)에서는 게임 보드가 왼쪽의 세로로 긴 열(약 398×720, 9:16에 가까움)로 놓이고
 * 점수표는 오른쪽 열에 붙는다. 이 화면을 구역(clip)만 찍으면 흐린 배경 없이 실제 보드 아트가 프레임을 채우고,
 * 기록 장면에서는 카메라를 오른쪽 점수표 열로 옮겨 +50이 채워지는 모습을 같은 화면에서 이어 찍을 수 있다. 레이아웃은 게임이 원래 제공하는 것이고 합성하지 않는다.
 */
const TALL = { vw: 768, vh: 1100, w: 1080, h: 1920, mobile: true };
const TALL_CLIP = { x: 12, y: 70, width: 745, height: 820 };

async function macroRollTall(rig) {
  const { page } = rig;
  rig.mark("establish");
  await rig.shoot(300);
  rig.mark("roll1");
  rig.ref();
  await page.locator(".roll-button").click();
  await page.mouse.move(4, 4);
  await rig.settle(200);
  await rig.shoot(3600, (u, v) => (v < 120 ? 1 : v < 420 ? 0.3 : v < 900 ? 0.22 : 1));
  rig.mark("result");
  await rig.shoot(1400);
  // 요트 기록 뒤 실제 장면(점수 반영·주사위 귀환)을 이어 찍어 결과 뒤가 정지 화면이 되지 않게 한다
  rig.mark("record");
  await page.locator('[data-category="yacht"] .score-option').first().click();
  await page.mouse.move(4, 4);
  await rig.settle(200);
  await rig.shoot(2600);
}

/** 쇼케이스: 보드 열을 한 번 굴려 착지까지만(정지 이미지·카드 추출용). 시드 1864의 첫 굴림은 6·6·6·5·6이다. */
async function showcaseRoll(rig) {
  const { page } = rig;
  rig.mark("establish");
  await rig.shoot(300);
  rig.mark("roll1");
  rig.ref();
  await page.locator(".roll-button").click();
  await page.mouse.move(4, 4);
  await rig.settle(200);
  await rig.shoot(3800, (u, v) => (v < 120 ? 1 : v < 900 ? 0.5 : 1));
}

/** AI 도전: 홈 → AI 대전 → 어려움 → 시작 → 내 차례(굴림·가장 높은 점수 칸 기록)와 AI 차례를 실제로 진행. 시드 고정 재현(내 굴림·AI의 굴림이 정해진다). 메뉴 이동은 촬영하지 않고 게임이 시작된 뒤부터 찍는다. */
const bestScoreIndex = (page) => page.evaluate(() => {
  let best = -1, bi = 0;
  [...document.querySelectorAll(".score-option")].forEach((o, i) => { const v = parseInt((o.textContent || "").replace(/[^0-9]/g, ""), 10); if (!Number.isNaN(v) && v > best) { best = v; bi = i; } });
  return bi;
});
async function aiChallenge(rig) {
  const { page } = rig;
  await page.locator("button:visible", { hasText: "AI 대전" }).first().click(); await rig.skip(600);
  await page.getByText("어려움", { exact: true }).first().click(); await rig.skip(500);
  await page.getByRole("button", { name: "게임 시작" }).click(); await rig.skip(800);
  await page.locator(".roll-button").waitFor({ state: "visible" });
  rig.mark("establish");
  await rig.shoot(500);
  for (let turn = 0; turn < Number(opt("turns", 2)); turn++) {
    // 내 차례를 기다린다(AI 차례도 그대로 찍는다)
    for (let k = 0; k < 160 && !(await page.locator(".roll-button:not([disabled])").count()); k++) await rig.shoot(250);
    rig.mark(`roll${turn + 1}`);
    rig.ref();
    await page.locator(".roll-button:not([disabled])").click();
    await page.mouse.move(4, 4);
    await rig.settle(200);
    await rig.shoot(3000, turn === 0 ? slow(300, 880, 0.4, 1) : 1);
    await rig.shoot(500);
    const i = await bestScoreIndex(page);
    rig.mark(`record${turn + 1}`);
    await page.locator(".score-option").nth(i).click();
    await page.mouse.move(4, 4);
    await rig.settle(200);
    await rig.shoot(900);
  }
  // 마지막 AI 차례까지
  for (let k = 0; k < 160 && !(await page.locator(".roll-button:not([disabled])").count()); k++) await rig.shoot(250);
  rig.mark("end");
  await rig.shoot(800);
}

/**
 * 시드 4688: 1굴림 6·6·6·2·2(풀하우스 22점) → 6 세 개를 남김 → 2굴림 6 하나 더 → 3굴림 요트(50점). 첫 문장만 바꿔 비교하는 영상의 공통 장면(PROMO-HOOKS-1).
 * 보드 열만 찍는다. 화면 높이를 930으로 줄여 남긴 주사위 칸이 쇼츠 제목 영역 위에 오게 한다.
 */
const PANEL = { vw: 768, vh: Number(opt("vh", 930)), w: 1080, h: 1920, mobile: true };
const PANEL_CLIP = { x: 18, y: 178, width: 396, height: 588 };
/** 아직 고정하지 않은 6의 주사위 id. */
const looseSixes = (page) => page.evaluate(() => [...document.querySelectorAll('[data-die-id][data-zone="tray"]')].filter((e) => /, 6,/.test(e.getAttribute("aria-label") ?? "")).map((e) => Number(e.dataset.dieId)));
async function fullHouseYacht(rig) {
  const { page } = rig;
  const throwDice = async () => { rig.ref(); await page.locator(".roll-button").first().click(); await page.mouse.move(4, 4); await rig.settle(300); };
  rig.mark("roll1");
  await throwDice();
  await rig.shoot(2600, slow(300, 800, 0.5, 1));
  rig.mark("hold1");
  for (const id of await looseSixes(page)) { await rig.clickDie(id); await page.mouse.move(4, 4); await rig.shoot(200); }
  await rig.shoot(500);
  rig.mark("roll2");
  await throwDice();
  await rig.shoot(2000, slow(250, 700, 0.5, 1));
  rig.mark("hold2");
  for (const id of await looseSixes(page)) await rig.clickDie(id);
  await page.mouse.move(4, 4);
  await rig.shoot(800);
  rig.mark("roll3");
  await throwDice();
  await rig.shoot(3000, (u, v) => (v < 180 ? 1 : v < 450 ? 0.35 : v < 760 ? 0.18 : 1));
  rig.mark("yacht");
  await rig.shoot(1500);
  rig.mark("record");
  await page.locator('[data-category="yacht"] .score-option').first().click();
  await page.mouse.move(4, 4);
  await rig.settle(200);
  await rig.shoot(3200);
}

/** 꾸미기 조합 고르기용: 첫 굴림이 멈춘 화면 한 장. */
async function lookStill(rig) {
  const { page } = rig;
  rig.ref(); await page.locator(".roll-button").first().click(); await page.mouse.move(4, 4); await rig.settle(300);
  await rig.skip(2400); await rig.settle(500); await rig.shoot(34);
}

/** 첫 화면에서 1인 플레이를 누르기까지. 친구 대전·빠른 대전 단추가 보이려면 로컬 Worker가 필요하다(--server). */
const HOME = { vw: 400, vh: 780, w: 1080, h: 1920, mobile: true };
const LOCAL = opt("server", "http://127.0.0.1:8799");
const useLocal = async (page) => { await page.unroute(/workers\.dev|api\.yachtdicelab|\/api\//); await page.route(/workers\.dev|api\.yachtdicelab/, (r) => r.abort()); };
async function homeTap(rig) {
  const { page } = rig;
  const no = page.getByRole("button", { name: "동의 안 함" });
  if (await no.isVisible()) { await no.click(); await rig.skip(600); }
  rig.mark("home");
  await rig.shoot(1500);
  const b = await page.locator("button:visible", { hasText: "1인 플레이" }).first().boundingBox();
  console.log("tap", JSON.stringify(b));
  rig.mark("tap");
  await rig.shoot(500);
}

const scenarios = {
  "home-tap": { seed: 4688, run: homeTap, fmt: HOME, clip: { x: 0, y: 56, width: 400, height: 582 }, hash: `?online-server=${encodeURIComponent(LOCAL)}#`, ready: "button:visible:has-text('친구 대전')", prepare: useLocal, asGpu: true, fx: "high", noLook: true },
  "look-still": { seed: 4688, run: lookStill, fmt: PANEL, clip: PANEL_CLIP, asGpu: true, fx: "high" },
  "fullhouse-yacht": { seed: 4688, run: fullHouseYacht, fmt: PANEL, clip: PANEL_CLIP, asGpu: true, fx: "high" },
  "ai-challenge-tall": { seed: 1864, run: aiChallenge, fmt: TALL, clip: TALL_CLIP, hash: "#", ready: "button:visible:has-text('AI 대전')" },
  "showcase-tall": { seed: 1864, run: showcaseRoll, fmt: TALL, clip: TALL_CLIP },
  "last-die": { seed: 1864, run: lastDie },
  "last-die-tall": { seed: 1864, run: lastDie, fmt: TALL, clip: TALL_CLIP },
  "macro-roll": { seed: SEED.yacht, run: macroRoll },
  // 시드 563: 첫 굴림에 다섯 개가 모두 같은 눈(요트). 세로 전용 구역 촬영, 지옥 보드. 요트 말풍선까지 보이도록 결과 뒤 1.5초를 더 찍는다.
  "macro-roll-tall": { seed: SEED.yacht, run: macroRollTall, fmt: TALL, clip: TALL_CLIP, look: "hell" },
};

const which = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
for (const name of which.length ? which : Object.keys(scenarios)) {
  const sc = scenarios[name];
  if (!sc) { console.error("unknown scenario", name); process.exitCode = 1; continue; }
  const t0 = Date.now();
  const lookName = sc.look ?? opt("look", "heaven");
  const tl = await stepFilm({ name: `${name}-${lookName}`, outDir: OUT, look: sc.noLook ? undefined : sc.look ? LOOKS[sc.look] : look, prepare: sc.prepare, seed: sc.seed ?? SEED.yacht, dsf: DSF, fmt: sc.fmt, clip: sc.clip, hash: sc.hash, ready: sc.ready, asGpu: sc.asGpu, onlyMarks: opt("marks")?.split(","), settings: { ...(sc.fx ? { fxQuality: sc.fx } : {}), aiSpeed: "fast", shortcuts: false } }, sc.run);
  console.log(`${name}: ${tl.frames.length} frames (${(tl.frames.length / tl.fps).toFixed(1)}s) · fx ${tl.fx.length} · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
