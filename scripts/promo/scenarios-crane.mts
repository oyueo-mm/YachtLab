// 인형뽑기(3D 크레인 뽑기)·캡슐 개봉 촬영 (MARKETING-KNOWLEDGE-1, 게임 매력 콘텐츠). tsx로 실행: npx tsx scripts/promo/scenarios-crane.mts --out <폴더> [--dsf 2]
// 실제 뽑기 화면을 그대로 찍는다. 단, 서버가 결과를 확정하는 화면이라 테스트용 모의 서버(tests/ui/draw-mock.ts)로 "한 판 결과"를 미리 정해 재현한다.
// 따라서 영상은 연출 재현이며 실제 확률·결과를 대표하지 않는다(영상 안 라벨과 끝 카드 문구로 밝힌다). 비용·계정·실서버 요청 없음.
import { stepFilm } from "./step-record.mjs";
import { opt } from "./lib.mjs";
import { SERVER, drawAccount, drawServer } from "../../tests/ui/draw-mock";

const OUT = opt("out", "/tmp/promo-raw");
const DSF = Number(opt("dsf", 2));
const HAND = opt("hand", "full");
const ITEM = opt("item", "dice.ruby");

/** 조종형 인형뽑기: 결제(서버 확정) 뒤 기계가 대기하면 키보드(오른쪽 이동 → 잠깐 멈춤 → 앞으로 → 내리기 버튼)로 집게를 움직여 캡슐을 집고, 캡슐을 열어 결과 카드까지 찍는다. */
async function crane(rig: any) {
  const { page } = rig;
  const crane = page.getByTestId("crane-shop");
  rig.mark("establish");
  await rig.shoot(500);
  rig.mark("go");
  await page.locator(".draw-main").click();
  await rig.settle(200);
  await page.mouse.move(4, 4);
  await page.evaluate(() => window.scrollTo(0, 0));
  // 결제가 확정돼 기계가 조종 대기(standby=0)가 될 때까지 가상 시간을 진행(찍지 않음)
  for (let i = 0; i < 400 && (await crane.getAttribute("data-standby")) !== "0"; i++) { await rig.skip(100); await page.waitForTimeout(30); }
  await page.evaluate(() => { window.scrollTo(0, 0); (document.querySelector(".crane-canvas") as HTMLElement | null)?.focus(); });
  rig.mark("control");
  await rig.shoot(400);
  const hold = async (key: string, ms: number) => { await page.keyboard.down(key); await rig.shoot(ms); await page.keyboard.up(key); };
  await hold("d", Number(opt("dx", 650)));
  await rig.shoot(300);
  await hold("s", Number(opt("dz", 350)));
  await rig.shoot(300);
  rig.mark("press");
  await page.keyboard.press("Space");
  let t = 0;
  while (t < 45000) {
    await rig.shoot(500);
    t += 500;
    if ((await crane.getAttribute("data-reveal")) === "sealed") break;
  }
  rig.mark("sealed");
  await rig.shoot(900);
  rig.mark("open");
  const open = page.getByRole("button", { name: "캡슐 열기" });
  await open.focus();
  await open.press("Enter");
  await rig.settle(200);
  await rig.shoot(4500);
  rig.mark("result");
  await rig.shoot(1500);
}

const tl = await stepFilm({
  name: "crane-draw", outDir: OUT, dsf: DSF, hash: `?online-server=${encodeURIComponent(SERVER)}#draw`, ready: ".draw-main", warmMs: 5000,
  settings: { diceQuality: "3d", aiSpeed: "fast", shortcuts: false },
  prepare: async (page: any) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(() => {
      localStorage.removeItem("yachtlab.draw.classic");
      localStorage.setItem("yachtlab.coach.v1", JSON.stringify({ shop: 1, draw: 1, inventory: 1, quests: 1, achievements: 1, daily: 1, rewards: 1 })); // 첫 방문 안내 말풍선은 이미 본 상태
    });
    const snap = drawAccount(1500);
    await drawServer(page, snap, [{ hand: HAND, itemId: ITEM }]);
  },
}, crane);
console.log(`crane-draw: ${tl.frames.length} frames (${(tl.frames.length / tl.fps).toFixed(1)}s) · marks ${JSON.stringify(tl.marks)}`);
