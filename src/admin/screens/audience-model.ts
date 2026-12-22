import { buildModel, type StatRow } from "./behavior-model";

/**
 * AUDIENCE-1: one table that puts the logged-in members (server, account based) next to the not-logged-in visitors
 * (browser based, client-reported PLAY_STATS + guest-wallet counters) without pretending the two are one population.
 * "전체" is only shown where both sides count the same unit and cannot overlap; anything else stays per side.
 * `null` = not collected / no denominator (never 0).
 */
export type AudienceInput = {
  members: { dauSum: number; signups: number; deleted: number } | null;
  economy: { coins: number; gems: number; guestCoins: number | null; guestGems: number | null; guestMerges: number | null; offlineCoins: number | null } | null;
  /** PLAY_STATS rows, `null` when collection is off or unreadable. */
  play: StatRow[] | null;
};
export type Audience = "all" | "guest" | "member";
export type Basis = "account" | "browser" | "ledger" | "none";
export type Row = { key: string; label: string; member: number | null; guest: number | null; unit: string; ratio?: boolean; basis: { member: Basis; guest: Basis }; note?: string; totalable?: boolean };

const div = (a: number, b: number) => (b > 0 ? a / b : null);
export function audienceRows(i: AudienceInput): Row[] {
  const mm = i.play ? buildModel(i.play, "member") : null;
  const gm = i.play ? buildModel(i.play, "guest") : null;
  const rows: Row[] = [
    { key: "active", label: "활성(일 합)", member: i.members?.dauSum ?? null, guest: gm ? gm.visits : null, unit: "명·일 / 기기·일", basis: { member: "account", guest: "browser" }, note: "회원은 계정, 비로그인은 기기 보고 방문이라 합치지 않아요." },
    { key: "signups", label: "신규 가입 / 게스트→회원 전환", member: i.members?.signups ?? null, guest: i.economy?.guestMerges ?? null, unit: "건", basis: { member: "account", guest: "ledger" }, note: "전환은 게스트 지갑이 계정으로 이전된 횟수예요. 이전은 새 발행이 아니라 이월이라 한 번만 세요." },
    { key: "starts", label: "경기 시작(기기 보고)", member: mm ? mm.starts : null, guest: gm ? gm.starts : null, unit: "경기", basis: { member: "browser", guest: "browser" }, totalable: true },
    { key: "completion", label: "경기 완료율", member: mm ? mm.completion : null, guest: gm ? gm.completion : null, unit: "비율", ratio: true, basis: { member: "browser", guest: "browser" } },
    { key: "abandon", label: "중도 이탈률", member: mm ? mm.abandonRate : null, guest: gm ? gm.abandonRate : null, unit: "비율", ratio: true, basis: { member: "browser", guest: "browser" } },
    { key: "tutorial", label: "튜토리얼 완료율", member: mm ? mm.tutCompletion : null, guest: gm ? gm.tutCompletion : null, unit: "비율", ratio: true, basis: { member: "browser", guest: "browser" } },
    { key: "return", label: "재방문 비중(방문 중 재방문)", member: mm ? div(mm.returnVisits, mm.visits) : null, guest: gm ? div(gm.returnVisits, gm.visits) : null, unit: "비율", ratio: true, basis: { member: "browser", guest: "browser" }, note: "D1·D7·D30 코호트가 아니라 방문 중 재방문의 비중이에요." },
    { key: "coins", label: "코인 발행", member: i.economy?.coins ?? null, guest: i.economy?.guestCoins ?? null, unit: "코인", basis: { member: "ledger", guest: "ledger" }, totalable: true, note: "회원은 계정 지급 기록, 비로그인은 게스트 지갑 지급이에요(서로 겹치지 않아요)." },
    { key: "gems", label: "젬 발행", member: i.economy?.gems ?? null, guest: i.economy?.guestGems ?? null, unit: "젬", basis: { member: "ledger", guest: "ledger" }, totalable: true },
  ];
  return rows;
}

/** Value shown for an audience; "전체" only where `totalable` and both sides exist. */
export function pick(r: Row, a: Audience): number | null {
  if (a === "member") return r.member;
  if (a === "guest") return r.guest;
  return r.totalable && r.member !== null && r.guest !== null ? r.member + r.guest : null;
}
