import { REFERRAL } from "../economy/referral/policy";
import { tr } from "../i18n/tm";
import { localeTag } from "../i18n/locale";
import type { ReferralView } from "../identity/economy-client";

/** Slots I can still be paid for: today (per-day cap) and in total (500 x 10 then 100 x 20). */
export function slotsLeft(stats: ReferralView["stats"]): { today: number; total: number } {
  const total = Math.max(0, REFERRAL.inviter.fullCount + REFERRAL.inviter.tailCount - stats.paidCount);
  return { today: Math.min(total, Math.max(0, REFERRAL.inviter.perDay - stats.todayCount)), total };
}

/** Coins I can still earn as an inviter: every slot left, at the amount that slot pays. */
export function coinsLeft(stats: Pick<ReferralView["stats"], "paidCount">): number {
  const { fullCount, fullCoins, tailCount, tailCoins } = REFERRAL.inviter;
  const full = Math.max(0, fullCount - stats.paidCount);
  const tail = Math.min(tailCount, Math.max(0, fullCount + tailCount - stats.paidCount));
  return full * fullCoins + tail * tailCoins;
}

/** The sentences of the invite card. Pure, so the wording rules (what is promised, when it is paid) are tested. */

/** What the next invite pays me, or why it pays nothing right now (0 = no reward for me and, because the friend's coins wait for my slot, none for the friend). */
export function inviteHeadline(stats: ReferralView["stats"]): { chip: string; note: string; pays: boolean } {
  if (stats.nextAmount > 0) {
    return {
      chip: tr("앞으로 최대 {p0}코인", { p0: coinsLeft(stats).toLocaleString(localeTag()) }),
      note: tr("친구가 이 링크로 가입해 3분 이상·60점 이상 온라인 경기를 마치면 받아요."),
      pays: true,
    };
  }
  const daily = stats.todayCount >= REFERRAL.inviter.perDay;
  return {
    chip: daily ? tr("오늘은 보상 마감") : tr("보상 한도 도달"),
    note: daily
      ? tr("하루 {p0}명까지 보상이 나가요. 내일 초대하면 보상을 받아요.", { p0: REFERRAL.inviter.perDay })
      : tr("초대 보상 한도에 도달했어요. 지금 초대한 친구에게는 보상이 없어요."),
    pays: false,
  };
}

/** When the friend's coins arrive: together with the inviter's reward, not at the friend's first match. */
export const inviteeTiming = (inviteeCoins: number) => tr("친구의 {p0}코인은 내 보상이 확정될 때 함께 지급돼요. 초대 후 {p1}일 안에 확정되지 않으면 지급되지 않아요.", { p0: inviteeCoins, p1: REFERRAL.retryWindowMs / 86_400_000 });

/** My own progress as an inviter: what is still missing before my invites pay (null = nothing missing or unknown). */
export function eligibilityNote(e: ReferralView["eligibility"]): string | null {
  if (!e || e.eligible) return null;
  const parts = [e.daysLeft > 0 ? tr("{p0}일", { p0: e.daysLeft }) : "", e.matchesLeft > 0 ? tr("정상 경기 {p0}회", { p0: e.matchesLeft }) : ""].filter(Boolean);
  return tr("초대 보상은 가입 {p0}일 이상, 정상 경기 {p1}회 이상부터 확정돼요. 남은 조건: {p2}", { p0: REFERRAL.inviterMinAgeMs / 86_400_000, p1: REFERRAL.inviterMinMatches, p2: parts.join(" · ") });
}

/** My own state when I was invited. */
export function invitedNote(link: ReferralView["link"], inviteeCoins: number): string | null {
  if (!link) return null;
  if (link.state === "linked") return tr("초대받았어요. 정상 경기를 마치면 보상 확정을 기다려요.");
  if (link.state === "pending") {
    if (link.wait === "inviter-eligibility") return tr("초대한 친구의 보상 자격이 갖춰지면 {p0}코인이 지급돼요.", { p0: inviteeCoins });
    if (link.wait === "inviter-daily-limit") return tr("초대한 친구의 오늘 보상 한도가 차서 내일 {p0}코인이 지급돼요.", { p0: inviteeCoins });
    return tr("초대한 친구에게 보상이 확정되면 {p0}코인이 지급돼요.", { p0: inviteeCoins });
  }
  if (link.state === "paid") return tr("초대 보상 {p0}코인을 받았어요.", { p0: inviteeCoins });
  return null;
}

/** The text sent with the link. The friend's coins are named only while my next invite pays both of us. */
export const shareMessage = (friendCoins = 0) =>
  friendCoins > 0
    ? tr("요트다이스랩에서 같이 한 판 해요. 이 링크로 가입해 온라인 경기를 마치면 {p0}코인을 받을 수 있어요.", { p0: friendCoins })
    : tr("요트다이스랩에서 같이 한 판 해요. 가입 없이 바로 시작할 수 있어요.");
