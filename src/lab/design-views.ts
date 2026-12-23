/**
 * DESIGN-REVIEW-1: what the comparison page of the lab can show (src/lab/DesignLab.tsx). One line per screen; `b` and `c` are the
 * `data-design` words of the improved design and of the redesign, left out while that side does not exist yet.
 */
export type Side = "a" | "b" | "c";
export type DesignView = { id: string; name: string; group: string; hash: string; query?: string; b?: string; c?: string };

/** The final B is one design (OWNER 12-22 21:11Z): every screen reached inside its frame is drawn in it, not only the one that was opened. */
const B = "home,table,result,shop,pages,room,review,notices,settings,tutorial,guide";
const result = (id: string, name: string, scene: string): DesignView => ({ id, name, group: "결과", hash: "home", query: `scene=${scene}`, b: B, c: "c-result" });

export const VIEWS: readonly DesignView[] = [
  { id: "home", name: "홈", group: "주요 화면", hash: "home", b: B, c: "c-home" },
  { id: "table", name: "게임 화면", group: "주요 화면", hash: "play", b: B, c: "c-table" },
  { id: "shop", name: "상점", group: "주요 화면", hash: "shop", b: B, c: "c-shop" },
  result("result", "1:1 승리", "comeback"),
  result("result-loss", "패배", "loss"),
  result("result-draw", "무승부", "draw"),
  result("result-three", "3인", "three"),
  result("result-four", "4인", "four"),
  result("result-team", "팀전", "team"),
  result("result-solo", "1인", "solo"),
  { id: "tutorial", name: "튜토리얼", group: "다른 화면", hash: "learn", b: B, c: "c-tutorial" },
  { id: "online", name: "온라인 첫 화면", group: "다른 화면", hash: "online", b: B, c: "c-room" },
  { id: "room", name: "대기실", group: "다른 화면", hash: "home", query: "scene=room", b: B, c: "c-room" },
  { id: "review", name: "복기", group: "다른 화면", hash: "home", query: "scene=review", b: B, c: "c-review" },
  { id: "notices", name: "알림", group: "다른 화면", hash: "home", query: "scene=notices", b: B, c: "c-home,c-table,c-notices" },
  { id: "settings", name: "설정", group: "다른 화면", hash: "home", query: "scene=settings", b: B, c: "c-home,c-settings" },
  { id: "inventory", name: "인벤토리", group: "다른 화면", hash: "inventory", b: B, c: "c-inventory" },
  { id: "records", name: "기록", group: "다른 화면", hash: "records", b: B, c: "c-pages" },
  { id: "profile", name: "프로필", group: "다른 화면", hash: "profile", b: B, c: "c-pages" },
  { id: "draw", name: "뽑기", group: "다른 화면", hash: "draw", b: B, c: "c-pages" },
  { id: "quests", name: "퀘스트", group: "다른 화면", hash: "quests", b: B, c: "c-pages" },
  { id: "achievements", name: "업적", group: "다른 화면", hash: "achievements", b: B, c: "c-pages" },
  { id: "friends", name: "친구", group: "다른 화면", hash: "friends", b: B, c: "c-pages" },
  { id: "setup", name: "AI 대전 설정", group: "다른 화면", hash: "play-setup", b: B, c: "c-pages" },
  { id: "account", name: "계정 설정", group: "다른 화면", hash: "account", b: B, c: "c-pages" },
];

/** Address of one side. The server address is a closed local port: the frame answers every request itself (src/design/frame.ts).
 * `slot` numbers the frames that are open together, so each has its own example storage. */
export function sideUrl(path: string, view: DesignView, side: Side, extra: { board?: string; dice?: string; pack?: string; slot?: string } = {}): string | null {
  const word = side === "a" ? "current" : view[side];
  if (!word) return null;
  const more = Object.entries(extra).filter(([, v]) => v).map(([k, v]) => `&${k}=${encodeURIComponent(v!)}`).join("");
  return `${path}?design=${word}&online-server=${encodeURIComponent("http://127.0.0.1:9")}${view.query ? "&" + view.query : ""}${more}#${view.hash}`;
}
