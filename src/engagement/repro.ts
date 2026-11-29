import { BUILD_ID } from "../version";

/**
 * NEXT-2 FEEDBACK (§7.5): the reproduction info a bug report MAY carry, only after the user ticks the box
 * and sees exactly what is sent. Coarse values only — browser and OS name + major version, the viewport,
 * the build id, the page ROUTE (never the URL, so no query, token or invite code), the game mode and an
 * error code the user copies from the screen. The server re-checks every field (worker/src/feedback/board.ts).
 */
export type Repro = { browser?: string; os?: string; screen?: string; build?: string; page?: string; mode?: string; error?: string };

export const PAGES: readonly [string, string][] = [
  ["", "선택 안 함"], ["#home", "홈"], ["#play", "AI 대전"], ["#solo", "1인 플레이"], ["#pvp", "함께 플레이(로컬)"], ["#online", "온라인 대전"],
  ["#online-room", "온라인 경기방"], ["#spectate", "관전"], ["#analysis", "게임 리뷰"], ["#shop", "상점"], ["#draw", "뽑기"], ["#inventory", "인벤토리"],
  ["#profile", "프로필"], ["#records", "경기 기록"], ["#quests", "퀘스트"], ["#achievements", "업적"], ["#rewards", "출석·보상"], ["#friends", "친구"],
  ["#mailbox", "보관함"], ["#account", "계정 설정"],
];
export const MODES: readonly [string, string][] = [
  ["", "선택 안 함"], ["solo", "1인 플레이"], ["ai", "AI 대전"], ["local", "로컬 다인전"], ["online-quick", "빠른 대전"], ["online-friend", "친구 대전"],
  ["spectate", "관전"], ["review", "게임 리뷰"], ["shop", "상점·인벤토리"], ["other", "기타"],
];

function browserOf(ua: string): string | undefined {
  const pick = (re: RegExp, name: string) => {
    const m = re.exec(ua);
    return m ? `${name} ${m[1]}` : undefined;
  };
  return pick(/SamsungBrowser\/(\d+)/, "Samsung Internet") ?? pick(/KAKAOTALK\/?\s?(\d+)/i, "KakaoTalk") ?? pick(/NAVER\(inapp;[^)]*?(\d+)/, "Naver") ?? pick(/Edg\/(\d+)/, "Edge")
    ?? pick(/OPR\/(\d+)/, "Opera") ?? pick(/Firefox\/(\d+)/, "Firefox") ?? pick(/CriOS\/(\d+)/, "Chrome") ?? pick(/Chrome\/(\d+)/, "Chrome")
    ?? pick(/Version\/(\d+)[\d.]* .*Safari\//, "Safari");
}
function osOf(ua: string): string | undefined {
  const m = /Android (\d+)/.exec(ua);
  if (m) return `Android ${m[1]}`;
  const i = /(?:iPhone|iPad|iPod).*? OS (\d+)(?:_(\d+))?/.exec(ua);
  if (i) return `iOS ${i[1]}${i[2] ? "." + i[2] : ""}`;
  if (/Windows NT/.test(ua)) return "Windows";
  if (/Mac OS X/.test(ua)) return "macOS";
  if (/CrOS/.test(ua)) return "ChromeOS";
  if (/Linux/.test(ua)) return "Linux";
  return undefined;
}

/** What this device would attach (before the user picks page / mode / error code). */
export function collectRepro(env: { ua?: string; width?: number; height?: number; dpr?: number; build?: string } = {}): Repro {
  const ua = env.ua ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  const w = Math.round(env.width ?? (typeof window !== "undefined" ? window.innerWidth : 0));
  const h = Math.round(env.height ?? (typeof window !== "undefined" ? window.innerHeight : 0));
  const dpr = Math.round((env.dpr ?? (typeof window !== "undefined" ? window.devicePixelRatio : 1)) * 100) / 100;
  const build = env.build ?? BUILD_ID;
  const out: Repro = {};
  const browser = browserOf(ua);
  const os = osOf(ua);
  if (browser) out.browser = browser;
  if (os) out.os = os;
  if (w >= 10 && h >= 10) out.screen = `${w}x${h}${dpr >= 1 && dpr <= 4 ? `@${dpr}x` : ""}`;
  if (/^[A-Za-z0-9._-]{1,40}$/.test(build)) out.build = build;
  return out;
}

/** The error code field: upper-case code only (what the app shows, e.g. ROOM_NOT_FOUND). */
export const cleanErrorCode = (s: string) => s.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 40);

export const REPRO_LABEL: Record<keyof Repro, string> = { browser: "브라우저", os: "운영체제", screen: "화면 크기", build: "서비스 빌드", page: "문제가 생긴 화면", mode: "게임 모드", error: "오류 코드" };
