/**
 * Screen registry. `shell` picks the layout; `tier` groups features:
 *  - "core": regular game modes everyone plays (lobby, offline games, records)
 *  - "lab":  research/advanced tools (AI spectating, tournament, strategy analysis)
 * The tier is a structural boundary only (lab screens live in src/lab and load lazily) so they
 * could become an optional plan later. LAB-ADMIN-1: the lab tier opens only from the admin console (lab-gate.ts).
 */
import { LEGAL_VISIBLE, POLICY_ROUTES } from "./legal/release";
import { labOpen, TUTORIAL_LAB_TITLE } from "./lab/lab-gate";
import { hasPlayedBefore } from "./play/tutorial-progress";

export type Route = "home" | "tutorial" | "practice" | "learn" | "offline" | "online" | "online-room" | "spectate" | "play-setup" | "pvp-setup" | "play" | "pvp" | "solo" | "records" | "profile" | "account" | "shop" | "draw" | "inventory" | "quests" | "achievements" | "rewards" | "friends" | "suggestions" | "mailbox" | "admin" | "daily" | "lab" | "watch" | "tournament" | "analysis" | "dice-lab" | "economy-lab" | "cosmetics-lab" | "test-lab" | "tutorial-lab" | "privacy" | "terms" | "policy" | "contact" | "licenses";
export type Shell = "lobby" | "game" | "lab" | "page";

export const routes: Record<Route, { title: string; shell: Shell; tier: "core" | "lab" }> = {
  home: { title: "요트다이스랩", shell: "lobby", tier: "core" },
  tutorial: { title: "튜토리얼", shell: "page", tier: "core" },
  practice: { title: "한 차례 연습하기", shell: "page", tier: "core" },
  // ONBOARDING-2: the rules lesson again (rules page and settings link here; the first visit opens it as a dialog).
  learn: { title: "규칙 배우기", shell: "page", tier: "core" },
  // Legacy alias only (D-316): #offline opens home, nothing renders this route.
  offline: { title: "오프라인 대전", shell: "page", tier: "core" },
  online: { title: "온라인 대전", shell: "page", tier: "core" },
  "online-room": { title: "온라인 대전", shell: "game", tier: "core" },
  spectate: { title: "관전", shell: "game", tier: "core" },
  "play-setup": { title: "사람 vs AI 설정", shell: "page", tier: "core" },
  "pvp-setup": { title: "사람 vs 사람 설정", shell: "page", tier: "core" },
  play: { title: "사람 vs AI", shell: "game", tier: "core" },
  solo: { title: "1인 플레이", shell: "game", tier: "core" },
  pvp: { title: "사람 vs 사람", shell: "game", tier: "core" },
  records: { title: "내 기록", shell: "page", tier: "core" },
  account: { title: "설정", shell: "page", tier: "core" },
  profile: { title: "프로필", shell: "page", tier: "core" },
  shop: { title: "상점", shell: "page", tier: "core" },
  draw: { title: "뽑기", shell: "page", tier: "core" },
  inventory: { title: "인벤토리", shell: "page", tier: "core" },
  quests: { title: "퀘스트", shell: "page", tier: "core" },
  achievements: { title: "업적", shell: "page", tier: "core" },
  rewards: { title: "출석·보상", shell: "page", tier: "core" },
  friends: { title: "친구", shell: "page", tier: "core" },
  privacy: { title: "개인정보 처리방침", shell: "page", tier: "core" },
  terms: { title: "이용약관", shell: "page", tier: "core" },
  policy: { title: "운영 정책", shell: "page", tier: "core" },
  contact: { title: "문의·개인정보 권리 행사", shell: "page", tier: "core" },
  licenses: { title: "오픈소스 라이선스", shell: "page", tier: "core" },
  // FEEDBACK-1: reachable by link (#suggestions, #mailbox); menu entries are added by the shell owner.
  suggestions: { title: "제안 및 건의", shell: "page", tier: "core" },
  mailbox: { title: "보관함", shell: "page", tier: "core" },
  // D-451: only a pointer to the admin-only address (the Worker's /admin/); the console is not part of this site.
  admin: { title: "관리자", shell: "page", tier: "core" },
  // LIVE-1: independent page at #daily; it stays a "준비 중" notice until the server reports features.daily.
  // Lobby cards / navigation entry are for the shell owner (01) to add.
  daily: { title: "오늘의 요트", shell: "page", tier: "core" },
  lab: { title: "연구실", shell: "lab", tier: "lab" },
  watch: { title: "AI 대전 관전", shell: "lab", tier: "lab" },
  tournament: { title: "AI 토너먼트", shell: "lab", tier: "lab" },
  analysis: { title: "전략 분석실", shell: "lab", tier: "lab" },
  "dice-lab": { title: "주사위 실험실", shell: "lab", tier: "lab" },
  "cosmetics-lab": { title: "꾸미기 미리보기", shell: "lab", tier: "lab" },
  "economy-lab": { title: "경제 연구실", shell: "lab", tier: "lab" },
  // TEST-LAB-1: one person plays several seats of a real online match on the isolated lab server (src/testlab).
  "test-lab": { title: "온라인 테스트 연구실", shell: "lab", tier: "lab" },
  // ADMIN-TEST-CENTER-1: every tutorial listed, run on its own, with this browser's done/skipped state resettable.
  "tutorial-lab": { title: TUTORIAL_LAB_TITLE, shell: "lab", tier: "lab" },
};

export const labTools = ["watch", "tournament", "analysis", "dice-lab", "economy-lab", "cosmetics-lab", "test-lab", "tutorial-lab"] as const satisfies readonly Route[];

export const isRoute = (value: string): value is Route => Object.prototype.hasOwnProperty.call(routes, value);
export const currentRoute = (): Route => {
  const id = location.hash.slice(1);
  // Draft policy pages do not exist in a production build until the operator releases them.
  if ((POLICY_ROUTES as readonly string[]).includes(id) && !LEGAL_VISIBLE) return "home";
  // D-316: the old offline chooser (#offline) duplicated the home mode cards; old links open home.
  if (id === "offline") return "home";
  // QUICK-START-1: a promotion or search landing (#quick) puts a first-time visitor straight into an AI game (the welcome
  // asks once on top of it); anyone who has played before keeps the home screen as it is.
  if (id === "quick") return hasPlayedBefore() ? "home" : "play";
  // LAB-ADMIN-1: the research labs open only with a ticket from the admin console (src/lab/lab-gate.ts).
  if (id !== "tutorial" && isRoute(id)) return routes[id].tier === "lab" && !labOpen() ? "home" : id;
  // ADMIN-1: return from the Google re-authentication (the console consumes and removes the ticket)
  if (id.startsWith("admin-reauth=") || id.startsWith("admin-reauth-error=")) return "admin";
  // A watch link whose #spectate was dropped still opens the spectator screen.
  if (new URLSearchParams(location.search).get("watch")) return "spectate";
  // An invite link whose #online was dropped by a messenger still opens the online screen.
  if (/^[A-Z2-9]{6}$/i.test(new URLSearchParams(location.search).get("room") ?? "")) return "online";
  return "home";
};

/** The advanced product controls have an explicit research entry. This is a UI preference. */
export function researchToolsEnabled() {
  return typeof location !== "undefined" &&
    labOpen() && (new URLSearchParams(location.search).get("lab") === "1" || routes[currentRoute()].tier === "lab");
}
