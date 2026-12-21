import { ActivityVisible } from "../shell/activity-visible";
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Trophy, X } from "lucide-react";
import { useScoreFx } from "../score-fx";
import { motionLevel } from "../settings";
import { useBgmScene } from "../audio/useBgm";
import "./match-result.css";
import { tr } from "../i18n/tm";

/** Presentation only. The game still owns settlement and rematch. Mount only for a finished match. */
export function MatchResult({ title, children, actions, className = "", waiting, invitation = false, mood }: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
  className?: string;
  waiting?: boolean;
  invitation?: boolean;
  /** Result music; by default a title with "승리" or "1위" is a win, anything else the calm track. */
  mood?: "win" | "lose";
}) {
  const id = useId();
  const visible = useContext(ActivityVisible);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState(false);
  const [shown, setShown] = useState(false);
  const fx = useScoreFx();
  useBgmScene(shown ? (mood ?? (/승리|1위|우승/.test(title) ? "win" : "lose")) : null, 3);

  useEffect(() => {
    if (shown) return;
    const motion = motionLevel() !== "none";
    if (motion && waiting) return;
    const remaining = motion && fx?.grand ? fx.at + fx.ms - performance.now() : 0;
    const timer = window.setTimeout(() => {
      setOpened(true);
      setShown(true);
    }, Math.max(0, remaining));
    return () => window.clearTimeout(timer);
  }, [fx, shown, waiting]);

  useEffect(() => {
    const surface = dialog.current;
    if (opened && visible && !surface?.open) surface?.showModal();
    if ((!opened || !visible) && surface?.open) {
      surface.close();
      trigger.current?.focus();
    }
  }, [opened, visible]);

  return <>
    {shown && <button ref={trigger} type="button" className="secondary match-result-reopen" onClick={() => setOpened(true)}>
      <Trophy size={16} /> {invitation ? tr("경기 결과 · 재대결 요청") : tr("경기 결과")}
    </button>}
    <dialog ref={dialog} className="match-result-dialog" aria-labelledby={id} onCancel={(event) => {
      event.preventDefault();
      setOpened(false);
    }}>
      <section className={"game-result " + className}>
        <button type="button" className="icon-button match-result-close" aria-label={tr("결과 닫기")} onClick={() => setOpened(false)}><X size={20} /></button>
        <Trophy size={25} aria-hidden="true" />
        <h2 id={id}>{title}</h2>
        {children}
        <div className="game-result-actions">{actions}</div>
      </section>
    </dialog>
  </>;
}
