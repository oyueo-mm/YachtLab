/**
 * 13칸 온라인 경기의 이 기기 전적. 12칸 전적(`identity/local.ts`)·계정 기록·보상·업적과 섞지 않는 별도 저장소이며
 * 서버에 보내지 않는다(서버는 13칸 경기의 계정 기록을 만들지 않는다).
 */
export type Record13 = {
  matchId: string;
  endedAt: number;
  outcome: "win" | "loss" | "draw";
  /** 총점 순. `me`는 이 기기의 사람. */
  players: { name: string; total: number; me?: true }[];
};
const KEY = "yachtlab.records13.v1";
const LIMIT = 100;

export function listRecords13(): Record13[] {
  try {
    const rows = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(rows)) return [];
    return (rows as Record13[]).filter((r) => !!r && typeof r.matchId === "string" && Number.isFinite(r.endedAt) && ["win", "loss", "draw"].includes(r.outcome) && Array.isArray(r.players) && r.players.every((p) => typeof p?.name === "string" && Number.isFinite(p.total)));
  } catch {
    return [];
  }
}

type FinishedView = {
  matchId: string;
  winners: readonly string[];
  players: readonly { playerId: string; name: string; total: number }[];
  events: readonly { type: string; at?: number }[];
};

/** 경기마다 한 번(matchId 기준, 다시 받은 view는 무시). 저장 실패는 경기 진행에 영향을 주지 않는다. */
export function saveRecord13(view: FinishedView, me: string): void {
  if (!view.players.some((p) => p.playerId === me)) return;
  const rows = listRecords13();
  if (rows.some((r) => r.matchId === view.matchId)) return;
  const record: Record13 = {
    matchId: view.matchId,
    endedAt: view.events.find((e) => e.type === "matchFinished")?.at ?? Date.now(),
    outcome: !view.winners.includes(me) ? "loss" : view.winners.length > 1 ? "draw" : "win",
    players: [...view.players].sort((a, b) => b.total - a.total).map((p) => ({ name: p.name, total: p.total, ...(p.playerId === me ? { me: true as const } : {}) })),
  };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify([record, ...rows].slice(0, LIMIT)));
  } catch {
    /* 저장 공간 없음·차단: 기록만 남지 않는다 */
  }
}
