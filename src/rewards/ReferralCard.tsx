import { useEffect, useState } from "react";
import { Copy, Share2, UserPlus } from "lucide-react";
import { referral, signedIn, type ReferralView } from "../identity/economy-client";
import { invitedNote, inviteHeadline, inviteeTiming, shareMessage } from "./referral-copy";
import { tr } from "../i18n/tm";

/**
 * REFERRAL-1 invite card (#rewards, below the new-player missions). The code, numbers and my own invited state come from the
 * server (GET /api/me/referral); the card is hidden while the Worker has referral off (nothing is promised then).
 * The link carries only the signed invite code (`?inv=`), no name or account id.
 */
const linkFor = (code: string) => `${typeof location !== "undefined" ? location.origin : "https://yachtdicelab.app"}/?inv=${code}`;

export default function ReferralCard({ server }: { server: string }) {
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
      /* the link is shown on screen */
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
    <section className="rewards-card referral-card" aria-labelledby="ref-title">
      <div className="rw-head">
        <h2 className="econ-sub" id="ref-title"><UserPlus size={18} aria-hidden="true" /> {tr("친구 초대")}</h2>
        <span className={head.pays ? "rw-chip on" : "rw-chip"}>{head.chip}</span>
      </div>
      <p className="econ-note">{head.note}</p>
      {head.pays && <p className="econ-note">{inviteeTiming(view.inviteeCoins)}</p>}
      {invited && <p className="econ-note" role="status">{invited}</p>}
      <div className="referral-link">
        <input readOnly value={link} aria-label={tr("내 초대 링크")} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="text-button" onClick={copy}><Copy size={15} aria-hidden="true" /> {done === "copied" ? tr("복사했어요") : tr("복사")}</button>
        <button type="button" className="text-button" onClick={share}><Share2 size={15} aria-hidden="true" /> {done === "shared" ? tr("보냈어요") : tr("공유")}</button>
      </div>
      {view.stats.paidCount > 0 && <small>{tr("보상 받은 초대 {p0}명 · {p1}코인", { p0: view.stats.paidCount, p1: view.stats.paidCoins.toLocaleString() })}</small>}
    </section>
  );
}
