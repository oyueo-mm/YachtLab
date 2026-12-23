import { useEffect, useState } from "react";
import { Copy, Share2, UserPlus } from "lucide-react";
import { referral, signedIn, type ReferralView } from "../identity/economy-client";
import { eligibilityNote, invitedNote, inviteHeadline, inviteeTiming, shareMessage, slotsLeft } from "./referral-copy";
import { tr } from "../i18n/tm";
import "./referral-invite.css";

import { localeTag } from "../i18n/locale";
/**
 * REFERRAL-1 invite for NEW players, on the friends screen (moved from the rewards page, D-1505). Not the friend code: the friend code adds a
 * friend; this link brings a new player in. The code, numbers and my own invited state come from the server (GET /api/me/referral); the
 * section is hidden while the Worker has referral off (nothing is promised then). The link carries only the signed invite code (`?inv=`).
 */
const linkFor = (code: string) => `${typeof location !== "undefined" ? location.origin : "https://yachtdicelab.app"}/?inv=${code}`;

export default function ReferralInvite({ server }: { server: string }) {
  const [view, setView] = useState<ReferralView | null>(null);
  const [done, setDone] = useState<"" | "copied" | "shared">("");
  useEffect(() => {
    if (!signedIn()) return;
    let alive = true;
    referral(server).then((v) => alive && setView(v), () => undefined);
    return () => {
      alive = false;
    };
  }, [server]);
  if (!view || !view.enabled || !view.code) return null;
  const head = inviteHeadline(view.stats);
  const invited = invitedNote(view.link, view.inviteeCoins);
  const left = slotsLeft(view.stats);
  const missing = eligibilityNote(view.eligibility);
  const link = linkFor(view.code);
  const flash = (what: "copied" | "shared") => {
    setDone(what);
    window.setTimeout(() => setDone(""), 1600);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      flash("copied");
    } catch {
      /* clipboard refused: the share button still works */
    }
  };
  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: tr("YachtDiceLab 초대"), text: shareMessage(), url: link });
        flash("shared");
      } else await copy();
    } catch {
      /* cancelled share sheet: nothing to do */
    }
  };
  return (
    <section className="referral-invite" aria-labelledby="ref-title" data-testid="referral-invite">
      <div className="referral-invite-row">
        <h2 className="econ-sub" id="ref-title"><UserPlus size={16} aria-hidden="true" /> {tr("새 친구 초대")}</h2>
        <span className={head.pays && !missing ? "rw-chip on" : "rw-chip"}>{missing ? tr("보상 자격 준비 중") : head.chip}</span>
        <button type="button" className="text-button" onClick={copy}><Copy size={15} aria-hidden="true" /> {done === "copied" ? tr("복사했어요") : tr("링크 복사")}</button>
        <button type="button" className="text-button" onClick={share}><Share2 size={15} aria-hidden="true" /> {done === "shared" ? tr("보냈어요") : tr("공유")}</button>
      </div>
      {invited && <p className="econ-note" role="status">{invited}</p>}
      <details className="referral-invite-more" open={!!missing}>
        <summary>{tr("받는 조건 · 남은 횟수")}</summary>
        {missing && <p className="econ-note" role="status">{missing}</p>}
        <p className="econ-note">{head.note}</p>
        {head.pays && <p className="econ-note">{inviteeTiming(view.inviteeCoins)}</p>}
        <p className="econ-note">{tr("오늘 {p0}명 · 전체 {p1}명 더 보상을 받을 수 있어요.", { p0: left.today, p1: left.total })}</p>
        {view.stats.paidCount > 0 && <small>{tr("보상 받은 초대 {p0}명 · {p1}코인", { p0: view.stats.paidCount, p1: view.stats.paidCoins.toLocaleString(localeTag()) })}</small>}
        <small>{tr("친구 추가에 쓰는 친구 코드와는 달라요. 이 링크는 아직 가입하지 않은 친구를 초대해요.")}</small>
      </details>
    </section>
  );
}
