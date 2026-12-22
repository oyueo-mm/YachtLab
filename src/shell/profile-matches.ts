import type { MatchRecord } from "../identity/records";
import type { SoloRecord } from "../solo/records";
import { aiDisplayName, aiSeatName, legacyServerAiName } from "../ai-display";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * PROFILE (D-267): one feed of finished games for the profile — online / AI (MatchRecord) and 1인 플레이
 * (SoloRecord) — with the match type and the real end reason said in words. Pure helpers only, so the
 * record-sync track can add a type (e.g. 로컬 다인전 "local") with one line in `recordKind`.
 */
export type FeedItem = { type: "match"; record: MatchRecord } | { type: "solo"; record: SoloRecord };
export type Kind = "quick" | "friend" | "online-ai" | "online-multi" | "online" | "ai" | "solo";

export const KIND_LABEL: Record<Kind, string> = live(() => ({
  quick: tr("빠른 대전"),
  friend: tr("친구 대전"),
  "online-ai": tr("온라인 AI 대전"),
  "online-multi": tr("온라인 다인전"),
  online: tr("온라인"),
  ai: tr("AI 대전"),
  solo: tr("1인 플레이"),
}));

export function recordKind(item: FeedItem): Kind {
  if (item.type === "solo") return "solo";
  const r = item.record;
  if (r.mode === "ai") return "ai";
  if (r.field && r.field.players > 2) return "online-multi";
  if (r.kind === "random") return "quick";
  if (r.kind === "friend") return "friend";
  if (r.kind === "ai" || r.opponent.kind === "ai") return "online-ai";
  return "online";
}

/** The opponent as players see it ("AI · 보통", a nickname, or "n인 중 m위"). */
export function opponentText(r: MatchRecord): string {
  if (r.mode === "ai") return aiDisplayName(r.aiLevel ?? r.opponent.aiLevel);
  if (r.opponent.kind === "ai" || r.opponent.name === legacyServerAiName) return aiSeatName(r.opponent.name);
  return r.opponent.name;
}

/**
 * The end reason from this player's side. In a two-player match the server stores the forfeit reason
 * whoever forfeited, so the outcome tells who: a win with "resign" means the opponent resigned. In larger
 * online matches the reason is this player's own forfeit, and a short card without one means the others left.
 */
export function endReasonText(r: MatchRecord): string | null {
  if (r.endReason === "completed") return null;
  const many = !!r.field && r.field.players > 2;
  if (many) {
    if (r.endReason === "timeout") return tr("시간 초과");
    if (r.endReason === "left") return tr("연결 끊김");
    if (r.endReason !== "resign") return null;
    return r.outcome === "loss" ? tr("기권") : tr("다른 플레이어 이탈");
  }
  const mine = r.outcome !== "win";
  if (r.endReason === "resign") return mine ? tr("기권") : tr("상대 기권");
  if (r.endReason === "timeout") return mine ? tr("시간 초과") : tr("상대 시간 초과");
  if (r.endReason === "left") return mine ? tr("연결 끊김") : tr("상대 연결 끊김");
  return null; // an unknown reason (newer server) is not guessed
}

/** Whether a game review can exist for this record (otherwise the row offers the result details). */
export function reviewable(item: FeedItem): boolean {
  if (item.type === "solo") return !!item.record.replayId;
  const r = item.record;
  if (r.mode === "ai") return r.endReason === "completed";
  return !r.field || r.field.players === 2;
}

export const feedTime = (item: FeedItem) => item.record.endedAt;
export function buildFeed(matches: readonly MatchRecord[], solo: readonly SoloRecord[], limit: number): FeedItem[] {
  return [...matches.map((record): FeedItem => ({ type: "match", record })), ...solo.map((record): FeedItem => ({ type: "solo", record }))]
    .sort((a, b) => feedTime(b) - feedTime(a))
    .slice(0, limit);
}
