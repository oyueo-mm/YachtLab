import { useEffect, useState } from "react";
import { Coins, Copy, Info, Share2, UserPlus } from "lucide-react";
import { referral, signedIn, type ReferralView } from "../identity/economy-client";
import { eligibilityNote, invitedNote, inviteHeadline, inviteeTiming, shareMessage, slotsLeft } from "./referral-copy";
import { LEGAL_VISIBLE } from "../legal/release";
import { tr } from "../i18n/tm";
import "./referral-invite.css";

import { localeTag } from "../i18n/locale";
/**
 * REFERRAL-1 invite for NEW players, on the friends screen (moved from the rewards page, D-1505). Not the friend code: the friend code adds a
 * friend; this link brings a new player in. The code, numbers and my own invited state come from the server (GET /api/me/referral); the
 * section is hidden while the Worker has referral off (nothing is promised then). The link carries only the signed invite code (`?inv=`).
 */
const linkFor = (code: string) => `${typeof location !== "undefined" ? location.origin : "https://yachtdicelab.app"}/?inv=${code}`;

export default function ReferralInvite({ server, onTerms }: { server: string; onTerms: () => void }) {
  const [view, setView] = useState<ReferralView | null>(null);
  const [info, setInfo] = useState(false);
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
        await navigator.share({ title: tr("YachtDiceLab 초대"), text: shareMessage(head.pays && !missing ? view.inviteeCoins : 0), url: link });
        flash("shared");
      } else await copy();
    } catch {
      /* cancelled share sheet: nothing to do */
    }
  };
  return (
    <section className="referral-invite" aria-labelledby="ref-title" data-testid="referral-invite">
      <div className="referral-invite-row">
        <h2 className="econ-sub" id="ref-title"><UserPlus size={17} aria-hidden="true" /> {tr("새 친구 초대")}</h2>
        <button type="button" className="icon-button referral-invite-info" aria-label={tr("받는 조건 · 남은 횟수")} aria-expanded={info} aria-controls="ref-info" onClick={() => setInfo((v) => !v)}><Info size={17} aria-hidden="true" /></button>
        <span className={head.pays && !missing ? "referral-invite-chip on" : "referral-invite-chip"}>{missing ? tr("보상 자격 준비 중") : head.chip}</span>
      </div>
      <div id="ref-info" className="referral-invite-more" hidden={!info}>
        {head.pays && <p className="econ-note">{head.note}</p>}
        {head.pays && <p className="econ-note">{inviteeTiming(view.inviteeCoins)}</p>}
        <p className="econ-note">{tr("오늘 {p0}명 · 전체 {p1}명 더 보상을 받을 수 있어요.", { p0: left.today, p1: left.total })}</p>
        {view.stats.paidCount > 0 && <small>{tr("보상 받은 초대 {p0}명 · {p1}코인", { p0: view.stats.paidCount, p1: view.stats.paidCoins.toLocaleString(localeTag()) })}</small>}
        <small>{tr("친구 추가에 쓰는 친구 코드와는 달라요. 이 링크는 아직 가입하지 않은 친구를 초대해요.")}</small>
      </div>
      {head.pays && (
        <ul className="referral-invite-gains">
          <li><span>{tr("나")}</span><strong><Coins size={22} aria-hidden="true" /> {tr("{p0}코인", { p0: view.stats.nextAmount })}</strong></li>
          <li><span>{tr("초대한 친구")}</span><strong><Coins size={22} aria-hidden="true" /> {tr("{p0}코인", { p0: view.inviteeCoins })}</strong></li>
        </ul>
      )}
      {!head.pays && <p className="referral-invite-note">{head.note}</p>}
      {missing && <p className="referral-invite-note" role="status">{missing}</p>}
      <div className="referral-invite-actions">
        <button type="button" className="primary" onClick={share}><Share2 size={17} aria-hidden="true" /> {done === "shared" ? tr("보냈어요") : tr("초대 링크 공유")}</button>
        <button type="button" className="secondary" onClick={copy}><Copy size={16} aria-hidden="true" /> {done === "copied" ? tr("복사했어요") : tr("링크 복사")}</button>
      </div>
      {invited && <p className="referral-invite-note" role="status">{invited}</p>}
      {LEGAL_VISIBLE && <button type="button" className="text-button referral-invite-terms" onClick={onTerms}>{tr("초대 보상은 이용약관을 따라요")}</button>}
    </section>
  );
}
