import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Coins, Download, Mail, Trophy, WifiOff, X } from "lucide-react";
import App from "../App";
import type { MatchController, MatchState } from "../online/useBackgroundMatch";
import { ZeroScoreToast } from "../match-result/ZeroScoreToast";
import { MatchPopup } from "../play/MatchPopup";
import { UpdateNotice } from "../shell/UpdateNotice";
import { toast } from "../ui/kit";
import "../shell/match-rewards.css";
import "../shell/install-banner.css";
import "../shell/stats-consent.css";
import "../online.css";
import "./notice-scene.css";

/**
 * DESIGN-REVIEW-1 (OWNER 12-22): every notice of the game in its real place, one at a time, so they can be judged as one family. The page
 * behind is the real app. Components that need nothing from a server are the real ones; the others are the same markup with example words.
 */
const NOTICES = [
  ["update", "새 버전", "home"], ["match", "빠른 대전", "home"], ["found", "상대 찾음", "home"], ["invite", "친구 초대", "home"], ["reward", "경기 보상", "home"], ["toast", "짧은 알림", "home"],
  ["notice", "공지", "home"], ["install", "앱 설치", "home"], ["consent", "통계 동의", "home"], ["away", "상대 연결 끊김", "play"], ["zero", "0점 기록", "play"],
] as const;
type NoticeId = (typeof NOTICES)[number][0];

/** Into a part of the page behind, as soon as it is there. */
function Into({ selector, first, children }: { selector: string; first?: boolean; children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.createElement("div");
    el.className = "notice-slot";
    const place = () => {
      const parent = document.querySelector(selector);
      if (!parent || el.parentElement === parent) return;
      if (first) parent.prepend(el);
      else parent.append(el);
      setSlot(el);
    };
    place();
    const timer = setInterval(place, 200);
    return () => { clearInterval(timer); el.remove(); };
  }, [selector, first]);
  return slot && createPortal(children, slot);
}

function Match({ found }: { found: boolean }) {
  const [display, setDisplay] = useState<MatchController["display"]>("expanded");
  const [start] = useState(Date.now);
  const state = useMemo(() => (found ? { phase: "matched", match: { code: "YDL247", opponent: "Marina" }, until: start + 9_000 } : { phase: "waiting", since: start - 12_000 }) as unknown as MatchState, [found, start]);
  const hide = () => setDisplay("hidden");
  return <MatchPopup match={{ state, display, setDisplay, start: hide, cancel: hide, reconnect: hide, entered: hide, entryFailed: hide, enterNow: hide, cancelOther: hide }} onAi={hide} onRoom={hide} offerAfterMs={13_000} />;
}

function Notice({ id, close }: { id: NoticeId; close: () => void }) {
  useEffect(() => { if (id === "toast") toast("효과음 꺼짐", 3_000); }, [id]);
  const body = (node: ReactNode) => createPortal(node, document.body);
  switch (id) {
    case "update": return <UpdateNotice show />;
    case "match": return <Match found={false} />;
    case "found": return <Match found />;
    case "invite": return body(
      <div className="invite-toasts"><div className="invite-toast" role="alert"><Mail size={16} aria-hidden="true" /><span><strong>Marina</strong> 님이 친구 대전에 초대했어요<small>5분 안에 응답해 주세요</small></span>
        <button type="button" className="primary" onClick={close}>수락</button><button type="button" className="secondary" onClick={close}>거절</button></div></div>);
    case "reward": return body(
      <section className="match-rewards" aria-label="이번 경기 보상">
        <header><h2><Trophy size={18} aria-hidden="true" /> 이번 경기 보상</h2><button type="button" className="icon-button" aria-label="보상 알림 닫기" onClick={close}><X size={18} aria-hidden="true" /></button></header>
        <div className="match-reward-wallet"><span><Coins size={16} aria-hidden="true" /> +18코인</span><small>경기 직후 잔액 5,218코인 · 86보석</small></div>
        <ul className="match-reward-quests">
          <li><span>일일 · 게임 3판 완료</span><span className="match-reward-progress"><i style={{ width: "66.6%" }} /></span><small>1 → 2/3</small></li>
          <li><span>일일 · 온라인 1승</span><span className="match-reward-progress"><i style={{ width: "100%" }} /></span><small>0 → 1/1</small><span className="match-reward-done"><Check size={14} aria-hidden="true" /> 완료</span></li>
        </ul>
      </section>);
    case "notice": return (
      <Into selector="main.main" first><div className="ui1-notice" role="status"><strong>점검</strong><span className="ui1-notice-title">12월 24일 04:00~04:30 서버 점검</span><button type="button" className="icon-button" aria-label="공지 닫기" onClick={close}><X size={16} aria-hidden="true" /></button></div></Into>);
    case "install": return body(
      <aside className="install-banner" aria-label="앱 설치"><img src={`${import.meta.env.BASE_URL}icons/app-192.png`} alt="" width={32} height={32} /><div><strong>요트다이스랩 설치</strong><p>홈 화면에서 바로 열어요.</p></div>
        <button type="button" className="secondary" onClick={close}><Download size={16} aria-hidden="true" /> 설치</button><button type="button" className="icon-button" aria-label="설치 안내 닫기" onClick={close}><X size={18} aria-hidden="true" /></button></aside>);
    case "consent": return body(
      <div className="stats-consent" role="dialog" aria-label="이용 통계"><strong>이용 통계를 보내도 될까요?</strong><p>어떤 화면을 쓰는지 익명으로 세어 게임을 고치는 데 써요.</p>
        <div className="stats-consent-actions"><button type="button" className="secondary" onClick={close}>보내지 않기</button><button type="button" className="secondary" onClick={close}>보내기</button></div></div>);
    case "away": return <Into selector="section.game-board"><div className="board-banner"><p className="online-banner" role="status"><WifiOff size={15} /> Marina 님의 연결이 끊어졌어요. 다시 들어오면 이어서 진행돼요.</p></div></Into>;
    case "zero": return <Into selector="section.game-board"><ZeroScoreToast notice={{ key: "example", title: "0점 기록", detail: "풀 하우스", tone: "me" } as unknown as Parameters<typeof ZeroScoreToast>[0]["notice"]} onDone={() => undefined} /></Into>;
    default: return null;
  }
}

export default function NoticeScene() {
  const [shown, setShown] = useState<{ id: NoticeId; n: number } | null>({ id: "update", n: 0 });
  const show = (id: NoticeId, page: string) => {
    if (location.hash !== "#" + page) location.hash = page;
    try { sessionStorage.removeItem("yachtlab.update-later"); } catch { /* storage off */ }
    setShown((s) => ({ id, n: (s?.n ?? 0) + 1 }));
  };
  return (
    <>
      <App />
      {shown && <Notice key={shown.n} id={shown.id} close={() => setShown(null)} />}
      {createPortal(
        <nav className="notice-picker" data-page={NOTICES.find(([id]) => id === shown?.id)?.[2]} aria-label="보여 줄 알림">
          {NOTICES.map(([id, name, page]) => <button key={id} type="button" aria-pressed={shown?.id === id} onClick={() => show(id, page)}>{name}</button>)}
        </nav>, document.body)}
    </>
  );
}
