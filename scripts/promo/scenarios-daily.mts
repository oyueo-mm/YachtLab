// 오늘의 요트 촬영 (MARKETING-KNOWLEDGE-1, 게임 매력 콘텐츠). tsx로 실행: npx tsx scripts/promo/scenarios-daily.mts --out <폴더> [--dsf 2] [--rounds 3]
// 실제 클라이언트와 실제 Worker 코드(wrangler dev --local, 이 컴퓨터 안에서만)를 돌리고, 로그인만 테스트용 가짜 인증 서버로 대신한다.
// 따라서 화면과 흐름은 실제 서비스와 같지만 계정·기록·점수는 이 촬영을 위한 임시 값이다. 비용·외부 요청·실제 계정 없음.
import { stepFilm } from "./step-record.mjs";
import { opt } from "./lib.mjs";
import { startLocalWorker } from "../../tests/helpers/wrangler";
import { fakeLogin, startFakeIdp } from "../../tests/helpers/fake-idp";

const OUT = opt("out", "/tmp/promo-raw");
const DSF = Number(opt("dsf", 2));
const ROUNDS = Number(opt("rounds", 3));
const ORIGIN = "http://127.0.0.1:5173";

const idp = await startFakeIdp();
const worker = await startLocalWorker({
  ALLOWED_ORIGINS: ORIGIN, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", AUTH_SECRET: "s".repeat(40), APP_URL: ORIGIN + "/YachtLab/",
  TEST_OIDC_ISSUER: idp.issuer, DAILY: "on", DAILY_NEW_ACCOUNTS_RANKED: "on", DAILY_SECRET: "promo-daily-secret-".padEnd(40, "q"),
});
const session = await fakeLogin(worker.url, idp, "promo-daily", ORIGIN);
await fetch(worker.url + "/api/me/nickname", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", authorization: "Bearer " + session }, body: JSON.stringify({ nickname: "요트러" }) });

async function daily(rig: any) {
  const { page } = rig;
  const board = page.getByRole("region", { name: "오늘의 요트 게임 보드" });
  rig.mark("establish");
  await rig.shoot(1800);
  rig.mark("start");
  await page.getByRole("button", { name: "공식 도전 시작" }).click();
  await rig.settle(300);
  await page.mouse.move(4, 4);
  await rig.shoot(1200);
  for (let round = 1; round <= ROUNDS; round++) {
    rig.mark("round" + round);
    if (round > 1) { await board.locator(".roll-button").click(); await rig.settle(200); await rig.shoot(2200); }
    else await rig.shoot(500);
    await board.locator(".roll-button").click(); // 한 번 더 굴리기
    await rig.settle(200);
    await rig.shoot(2200);
    // 가장 높은 점수를 주는 칸을 고른다(보이는 "+N" 표시 기준)
    const opts = page.locator(".daily-game .score-option");
    const texts: string[] = await opts.allInnerTexts();
    const gain = texts.map((x) => Number((x.match(/\+(\d+)/) ?? [])[1] ?? -1));
    await opts.nth(gain.indexOf(Math.max(...gain))).click();
    await rig.settle(200);
    await rig.shoot(900);
  }
  rig.mark("end");
  await rig.shoot(800);
}

try {
  const tl = await stepFilm({
    name: "daily", outDir: OUT, dsf: DSF, hash: `?online-server=${encodeURIComponent(worker.url)}#daily`, ready: ".daily-cards", warmMs: 4000,
    settings: { diceQuality: "3d", aiSpeed: "fast", shortcuts: false },
    prepare: async (page: any) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.route(worker.url + "/**", (r: any) => r.continue()); // 공통 촬영 설정이 막아 둔 /api 요청 중 이 컴퓨터 안의 서버로 가는 것만 연다
      await page.addInitScript((s: string) => {
        localStorage.setItem("yachtlab.session.v1", s);
        localStorage.setItem("yachtlab.visited.v1", "1");
        localStorage.setItem("yachtlab.coach.v1", JSON.stringify({ shop: 1, draw: 1, inventory: 1, quests: 1, achievements: 1, daily: 1, rewards: 1 }));
      }, session);
    },
  }, daily);
  console.log(`daily: ${tl.frames.length} frames (${(tl.frames.length / tl.fps).toFixed(1)}s) · marks ${JSON.stringify(tl.marks)}`);
} finally {
  await worker.stop();
  idp.close();
}
process.exit(0);
