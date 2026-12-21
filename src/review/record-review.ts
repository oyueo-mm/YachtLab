import { AccountError, matchReview, session } from "../identity/account-client";
import type { MatchRecord } from "../identity/records";
import type { SoloRecord } from "../solo/records";
import { listMultiReplays } from "../multi-replay-storage";
import { offlineAIReview } from "./offline-history";
import { recentOnlineReview } from "./online-history";
import { fromSoloReplay, type ReviewSource } from "./sources";
import { tr } from "../i18n/tm";

/**
 * The game review for a stored record — one place for 내 기록 and the profile (PROFILE, D-267).
 * Online: this tab's trace first, then the account archive (same account only). AI: this device's replay.
 */
export async function matchRecordReview(record: MatchRecord, ctx: { server: string | null; signedIn: boolean; records: readonly MatchRecord[] }): Promise<ReviewSource> {
  if (record.mode === "ai") return offlineAIReview(record, ctx.records);
  const recent = recentOnlineReview(record.recordId);
  if (typeof recent !== "string" || !ctx.server || !ctx.signedIn || record.verification !== "server-verified") return recent;
  const owner = session();
  try {
    const archived = await matchReview(ctx.server, record.recordId);
    return session() === owner ? archived ?? recent : tr("같은 계정으로 로그인한 뒤 게임 리뷰를 열어 주세요.");
  } catch (error) {
    if (error instanceof AccountError && error.status === 404) return recent;
    return tr("서버 게임 리뷰를 불러올 수 없어요. 연결과 로그인 상태를 확인해 주세요.");
  }
}

/** 1인 플레이: the replay this device saved with the record. */
export async function soloRecordReview(record: SoloRecord): Promise<ReviewSource> {
  if (!record.replayId) return tr("이 기록에는 기보가 없어요.");
  try {
    const replay = (await listMultiReplays()).find((r) => r.metadata.id === record.replayId);
    return replay ? fromSoloReplay(replay) : tr("이 기기에 이 경기의 기보가 없어요. 기보를 저장한 기기에서 열어 주세요.");
  } catch {
    return tr("이 기기의 기보 저장소를 읽을 수 없어요.");
  }
}
