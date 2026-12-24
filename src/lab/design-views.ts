/**
 * What the screen page of the lab can show (src/lab/DesignLab.tsx). One line per screen; `b` is the `data-design` word of a candidate that
 * is being compared with the live screen, left out when there is none.
 */
export type Side = "a" | "b";
export type DesignView = { id: string; name: string; group: string; hash: string; query?: string; b?: string };

const result = (id: string, name: string, scene: string): DesignView => ({ id, name, group: "결과", hash: "home", query: `scene=${scene}` });

export const VIEWS: readonly DesignView[] = [
  { id: "home", name: "홈", group: "주요 화면", hash: "home" },
  { id: "table", name: "게임 화면", group: "주요 화면", hash: "play", b: "guide" },
  { id: "shop", name: "상점", group: "주요 화면", hash: "shop" },
  result("result", "1:1 승리", "comeback"),
  result("result-loss", "패배", "loss"),
  result("result-draw", "무승부", "draw"),
  result("result-three", "3인", "three"),
  result("result-four", "4인", "four"),
  result("result-team", "팀전", "team"),
  result("result-solo", "1인", "solo"),
  { id: "tutorial", name: "튜토리얼", group: "다른 화면", hash: "learn", b: "tutorial" },
  { id: "online", name: "온라인 첫 화면", group: "다른 화면", hash: "online" },
  { id: "room", name: "대기실", group: "다른 화면", hash: "home", query: "scene=room" },
  { id: "review", name: "복기", group: "다른 화면", hash: "home", query: "scene=review" },
  { id: "notices", name: "알림", group: "다른 화면", hash: "home", query: "scene=notices" },
  { id: "settings", name: "설정", group: "다른 화면", hash: "home", query: "scene=settings" },
  { id: "inventory", name: "인벤토리", group: "다른 화면", hash: "inventory" },
  { id: "records", name: "기록", group: "다른 화면", hash: "records" },
  { id: "profile", name: "프로필", group: "다른 화면", hash: "profile" },
  { id: "draw", name: "뽑기", group: "다른 화면", hash: "draw" },
  { id: "quests", name: "퀘스트", group: "다른 화면", hash: "quests" },
  { id: "achievements", name: "업적", group: "다른 화면", hash: "achievements" },
  { id: "friends", name: "친구", group: "다른 화면", hash: "friends" },
  { id: "setup", name: "AI 대전 설정", group: "다른 화면", hash: "play-setup" },
  { id: "account", name: "계정 설정", group: "다른 화면", hash: "account" },
];

/** Address of one side. The server address is a closed local port: the frame answers every request itself (src/design/frame.ts).
 * `slot` numbers the frames that are open together, so each has its own example storage. */
export function sideUrl(path: string, view: DesignView, side: Side, extra: { board?: string; dice?: string; pack?: string; slot?: string } = {}): string | null {
  const word = side === "a" ? "current" : view.b;
  if (!word) return null;
  const more = Object.entries(extra).filter(([, v]) => v).map(([k, v]) => `&${k}=${encodeURIComponent(v!)}`).join("");
  return `${path}?design=${word}&online-server=${encodeURIComponent("http://127.0.0.1:9")}${view.query ? "&" + view.query : ""}${more}#${view.hash}`;
}
