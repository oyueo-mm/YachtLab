// 홍보 녹화·촬영 공용: 인자, 브라우저 실행, 장착 모습·시드 고정 세션 (GROWTH-EXECUTION-1 §5)
import fs from "node:fs";
import { chromium } from "@playwright/test";
import { AUDIO_TAP } from "./cast.mjs";

export const args = process.argv.slice(2);
export const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
export const OUT = opt("out", "/tmp/promo-out");
export const BASE = opt("base", "http://127.0.0.1:5173/YachtLab/");
export const only = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
export const CHROME = process.env.PW_CHROMIUM_PATH || (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);
export const SEED = { yacht: 563, full: 20, large: 29, four: 45 };

export const PORTRAIT = { vw: 540, vh: 960, w: 1080, h: 1920 };
export const WIDE = { vw: 960, vh: 540, w: 1920, h: 1080 };

export async function session(browser, fmt, { look, seed, settings = {}, sound = false, dsf, asGpu = false } = {}) {
  // dsf: 렌더 배율(기본은 출력 해상도/뷰포트). 프레임 고정 촬영(step-record)은 3배로 찍어 확대 구도에도 화질을 남긴다.
  const ctx = await browser.newContext({ viewport: { width: fmt.vw, height: fmt.vh }, deviceScaleFactor: dsf ?? fmt.w / fmt.vw, locale: "ko-KR", isMobile: fmt === PORTRAIT || fmt.mobile === true, hasTouch: fmt === PORTRAIT || fmt.mobile === true });
  const page = await ctx.newPage();
  await page.route(/workers\.dev|api\.yachtdicelab|\/api\//, (r) => r.abort());
  if (sound) await page.addInitScript(AUDIO_TAP);
  // 촬영 컨테이너에는 GPU가 없어 게임이 스스로 낮은 그림(옛 주사위·가벼운 배경)을 고른다. 이용자의 GPU 기기와 같은 그림을 찍으려고 그래픽 장치 이름만 바꾼다(그림 자체는 게임 코드가 그린다).
  if (asGpu) await page.addInitScript(() => {
    for (const P of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      const get = P.getParameter;
      P.getParameter = function (k) { return k === 37446 ? "ANGLE (NVIDIA GeForce RTX 3060)" : k === 37445 ? "Google Inc. (NVIDIA)" : get.call(this, k); };
    }
  });
  await page.addInitScript(([l, s, st, snd]) => {
    localStorage.setItem("yachtlab.visited.v1", "1");
    localStorage.setItem("yachtlab.settings.v1", JSON.stringify({ muted: !snd, fxQuality: "low", ...(snd ? { sfx: true, volume: 0.9, bgm: true, bgmVolume: 0.25 } : {}), ...st }));
    localStorage.setItem("yachtlab.nextgfx", "all");
    if (l) {
      const u = "u_" + "a".repeat(22);
      localStorage.setItem("yachtlab.session.v1", "s1." + u + "." + "b".repeat(43));
      localStorage.setItem("yachtlab.own-look.v1", JSON.stringify({ account: u, look: { emotes: [], chats: [], ...l } }));
    }
    if (s) {
      const o = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && a.length === 1) { a[0] = s; return a; } return o(a); };
    }
  }, [look, seed, settings, sound]);
  return { ctx, page };
}


export const launch = () => chromium.launch({ executablePath: CHROME, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
