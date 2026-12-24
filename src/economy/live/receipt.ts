import { tr } from "../../i18n/tm";
import { live } from "../../i18n/live";

/** A presentation-only receipt for one server-verified match. The ledger is authoritative. */
export type MatchReceipt = {
  before: { coins: number; gems: number };
  after: { coins: number; gems: number };
  quests: { id: string; previous: number; progress: number; done: boolean }[];
  grants: { kind: string; label: string; coins: number; gems: number }[];
  /** RESULT-QUEST-1: achievements this match moved but did not unlock (hidden ones never appear). Optional: older receipts have none. */
  achievements?: { id: string; label: string; previous: number; progress: number; count: number }[];
  /** EA-1: why this match granted nothing (a daily reward limit); the match record itself is unaffected. */
  limit?: "friend-cap" | "same-opponent-cap" | "guest-opponent-cap" | "self-play";
};

export const REWARD_LIMIT_NOTE: Record<NonNullable<MatchReceipt["limit"]>, string> = live(() => ({
  "friend-cap": tr("오늘 친구 대전 보상 한도에 도달해 보상이 지급되지 않았어요. 경기 기록은 그대로 남아요."),
  "same-opponent-cap": tr("빠른 대전은 같은 상대와 하루 10경기까지만 보상이 지급돼요. 경기 기록은 그대로 남아요."),
  "guest-opponent-cap": tr("게스트 상대 경기는 하루 5경기까지만 보상이 지급돼요. 경기 기록은 그대로 남아요."),
  "self-play": tr("본인 계정에 연결된 게스트와의 경기는 보상 대상이 아니에요. 경기 기록은 그대로 남아요."),
}));
