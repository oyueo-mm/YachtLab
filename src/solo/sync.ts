import { syncRecords } from "../records-sync/sync";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * Account copy of 1인 플레이 records (members). Since REC-SYNC (D-263) this is the common device-record sync
 * (src/records-sync/sync.ts): AI games, 1인 플레이 and local multi-player games go together, by themselves.
 * Guests keep records on this device until they sign in; an older server without the solo endpoint answers 404 and
 * the records simply stay on this device ("unsupported").
 */
export type SoloSync = "guest" | "offline" | "synced" | "unsupported" | "error";
export function syncSoloRecords(server: string | null): Promise<SoloSync> {
  return syncRecords(server);
}
/** Said only while a record is not in the account yet. */
export const soloSyncText: Partial<Record<SoloSync, string>> = live(() => ({
  guest: tr("이 기기에만 저장돼요. 로그인하면 계정에 자동으로 보관돼요."),
  offline: tr("지금은 이 기기에만 저장돼요. 연결되면 계정에 자동으로 보관돼요."),
  unsupported: tr("이 기기에 저장했어요. 계정에는 나중에 자동으로 보관돼요."),
  error: tr("계정에 아직 보관하지 못했어요. 기록은 이 기기에 있고, 잠시 뒤 자동으로 다시 시도해요."),
}));
