import { api, session } from "./account-client";
import { guest } from "./local";
import { serverFeatures } from "../online/client";
import { tr } from "../i18n/tm";

import { localeTag } from "../i18n/locale";
/**
 * GUEST-I (D-196, OWNER 2026-11-29 "로그인 시 재화·아이템·진행도 안전하게 이전"): right after sign-in, this browser's
 * guest wallet moves into the account once. The server decides everything (two steps, idempotent, one guest wallet per
 * account); a retry after a lost reply changes nothing. Returns the message to show, or null when there was nothing.
 */
export async function linkGuestWallet(server: string | null): Promise<string | null> {
  if (!server || !session()) return null;
  const features = await serverFeatures(server).catch(() => null);
  if (!features?.guestWallet) return null;
  try {
    const r = await api<{ merged: boolean; duplicate?: boolean; reason?: string; moved?: { coins: number; gems: number; items: number } }>(server, "/api/me/guest-wallet/merge", { body: { guestKey: guest().key } });
    if (!r.merged || r.duplicate || !r.moved) return null;
    const parts = [r.moved.coins ? tr("코인 {p0}", { p0: r.moved.coins.toLocaleString(localeTag()) }) : "", r.moved.gems ? tr("보석 {p0}", { p0: r.moved.gems.toLocaleString(localeTag()) }) : "", r.moved.items ? tr("아이템 {items}개", { items: r.moved.items }) : ""].filter(Boolean);
    window.dispatchEvent(new Event("yachtlab-session")); // wallet views reload
    return parts.length ? tr("게스트로 모은 {p0}를 계정으로 옮겼어요.", { p0: parts.join("·") }) : tr("게스트로 쌓은 진행도를 계정으로 옮겼어요.");
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "GUEST_ALREADY_MERGED") return tr("이 계정에는 이미 다른 기기의 게스트 재화가 연결되어 있어요. 이 브라우저의 게스트 재화는 그대로 남아 있어요.");
    if (code === "GUEST_TAKEN") return tr("이 브라우저의 게스트 재화는 이미 다른 계정에 연결되어 있어요.");
    return tr("게스트 재화를 계정으로 옮기지 못했어요. 다음에 로그인하면 다시 시도해요.");
  }
}
