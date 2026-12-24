import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { savedSeat } from "../online/client";
import type { MatchController } from "../online/useBackgroundMatch";
import "../ui/match-popup.css";
import { tr } from "../i18n/tm";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * Quick-match status: one bar in the notice dock at the bottom edge on every screen (DESIGN-REVIEW-1; before that phones only, D-252),
 * rendered through a portal into <body>, so it never pushes the page content. Matching itself (queue, pairing, entry) stays in
 * `useBackgroundMatch` / the server; this only shows its state.
 */
export function MatchPopup({ match, onAi, onRoom, offerAfterMs, practicePaused = false }: {
  match: MatchController;
  onAi: () => void;
  onRoom: (code: string) => void;
  offerAfterMs?: number;
  /** SOC-1 #143: a local AI game is kept aside while the online match starts. */
  practicePaused?: boolean;
}) {
  const { state, display, setDisplay } = match;
  const since = "since" in state ? state.since : null;
  // SOC-1 #143 extends the controller (docs/online/SOC-1-SOCIAL.md): "matched" carries `until` (automatic entry
  // countdown) with enterNow(), and "elsewhere" means another tab owns the wait (cancelOther()). Read structurally
  // so this file works before and after that PR merges.
  const ext = match as MatchController & { enterNow?: () => void; cancelOther?: () => void };
  const phase = state.phase as string;
  const until = phase === "matched" && typeof (state as unknown as { until?: unknown }).until === "number" ? (state as unknown as { until: number }).until : null;
  const [now, tick] = useState(Date.now);
  const [offer, setOffer] = useState(false);
  const visible = display !== "hidden" && state.phase !== "idle";
  const strip = useRef<HTMLDivElement>(null);
  const lastSince = useRef<number | null>(null);

  useEffect(() => {
    setOffer(false);
    if (since === null || offerAfterMs === undefined) return;
    const timer = setTimeout(() => setOffer(true), Math.max(0, since + offerAfterMs - Date.now()));
    return () => clearTimeout(timer);
  }, [since, offerAfterMs]);

  useEffect(() => {
    if ((since === null && until === null) || !visible) return;
    tick(Date.now());
    const timer = setInterval(() => tick(Date.now()), until !== null ? 250 : 1000);
    return () => clearInterval(timer);
  }, [since, until, visible]);

  // NEXT-1 1-F: a match found while this tab is in the background shows in the tab title until the tab is seen.
  const found = until !== null;
  useEffect(() => {
    if (!found || typeof document === "undefined") return;
    const original = document.title;
    const mark = () => { document.title = document.hidden ? tr("상대를 찾았어요! · ") + original : original; };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => {
      document.removeEventListener("visibilitychange", mark);
      document.title = original;
    };
  }, [found]);

  // A new or resumed search starts as the small bar (the controller asks for the details on start). Anything that needs the player (match found, error, another tab) stays open, and
  // "상태 보기" elsewhere in the app (setDisplay("expanded")) opens the details.
  useLayoutEffect(() => {
    const fresh = since !== null && lastSince.current === null;
    lastSince.current = since;
    if (fresh && display === "expanded" && (phase === "connecting" || phase === "waiting" || phase === "reconnecting")) setDisplay("minimized");
  }, [since, display, phase, setDisplay]);

  // Reserve the bar's height at the bottom of the page (html[data-match-bar], --match-bar-space) so the
  // last buttons of a page can scroll above it instead of being covered. Only the small bar is reserved; the
  // details sheet opens above the bar and is a temporary layer the player closes.
  const barShown = visible;
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (!barShown) return;
    const node = strip.current;
    const apply = () => {
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (rect.height === 0) return;
      root.style.setProperty("--match-bar-space", `${Math.ceil(window.innerHeight - rect.top + 8)}px`);
    };
    root.setAttribute("data-match-bar", "");
    apply();
    const observer = node && typeof ResizeObserver !== "undefined" ? new ResizeObserver(apply) : null;
    if (node) observer?.observe(node);
    window.addEventListener("resize", apply);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, [barShown]);
  useEffect(() => {
    if (barShown) return;
    document.documentElement.removeAttribute("data-match-bar");
    document.documentElement.style.removeProperty("--match-bar-space");
  }, [barShown]);
  useEffect(() => () => {
    document.documentElement.removeAttribute("data-match-bar");
    document.documentElement.style.removeProperty("--match-bar-space");
  }, []);

  if (!visible || typeof document === "undefined") return null;
  const elapsed = since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000));
  const room = state.phase === "error" ? state.room : undefined;
  const labels = {
    connecting: tr("빠른 대전에 연결 중이에요."),
    reconnecting: tr("매칭에 다시 연결 중이에요."),
    waiting: tr("상대를 찾는 중이에요"),
    cancelling: tr("매칭 취소를 확인 중이에요."),
    pairing: tr("두 플레이어의 연결을 확인하고 있어요."),
    matched: tr("상대를 찾았어요."),
    entering: tr("경기에 입장 중이에요."),
    elsewhere: tr("다른 탭에서 이미 매칭 중이에요."),
    error: "",
  } as Record<string, string>;
  const message = state.phase === "error" ? state.message : labels[phase] ?? "";
  const left = until !== null ? Math.max(0, Math.ceil((until - now) / 1000)) : null;
  const opponent = "match" in state ? (state.match as { opponent?: string }).opponent : undefined;
  // Matching keeps going across in-app pages (one hook in App), but not after the tab closes (the ticket is per tab).
  const searching = state.phase === "waiting" || state.phase === "connecting" || state.phase === "reconnecting";
  const busy = state.phase === "waiting" || state.phase === "connecting" || state.phase === "reconnecting" || state.phase === "pairing" || left !== null;

  const shortLabels: Record<string, string> = {
    connecting: tr("연결 중"), reconnecting: tr("다시 연결 중"), waiting: tr("상대를 찾는 중"), cancelling: tr("취소 확인 중"),
    pairing: tr("상대와 연결 확인 중"), matched: tr("상대를 찾았어요"), entering: tr("경기에 입장 중"), elsewhere: tr("다른 탭에서 매칭 중"), error: tr("매칭 확인 필요"),
  };
  const short = shortLabels[phase] ?? message;
  const canCancel = since !== null && state.phase !== "cancelling" && phase !== "elsewhere";
  const aiOffered = state.phase === "waiting" && offer;

  // A slim bar at the bottom (status, time, the one action that matters now, details toggle) and,
  // when opened, a details sheet right above it with the background-matching note and the other actions.
  const open = display === "expanded";
  const toggle = () => setDisplay(open ? "minimized" : "expanded");
  return createPortal(
    <aside className={"mm-match" + (open ? " open" : "")} aria-label={tr("빠른 대전 상태")} data-phase={state.phase} data-match-found={left !== null ? "" : undefined}
      onKeyDown={(event) => { if (event.key === "Escape" && open) { event.stopPropagation(); setDisplay("minimized"); } }}>
      {open && (
        <div className="mm-match-sheet" id="mm-match-details">
          <strong className="mm-match-title">{tr("빠른 대전")}</strong>
          {left !== null
            ? <p className="mm-match-lead">{opponent ? <><strong>{opponent}</strong> {tr("님과의 경기가 곧 시작돼요.")}</> : tr("경기가 곧 시작돼요.")}</p>
            : (state.phase === "error" || phase === "elsewhere") && message && <p className="mm-match-lead">{message}</p>}
          {searching && <p className="ui1-match-note">{tr("다른 메뉴를 이용해도 매칭은 계속돼요. 이 탭을 닫으면 매칭이 끝나요.")}</p>}
          {left !== null && <p className="ui1-match-note">{practicePaused ? tr("진행 중인 오프라인 AI 대전은 그대로 저장돼요. ") : ""}{tr("경기는 이미 시작됐어요. 들어가지 않으면 시간 초과로 기권 처리될 수 있어요.")}</p>}
          <div className="mm-match-actions">
            {/* Going to another screen from the sheet folds it back to the bar so it does not cover that screen. */}
            {aiOffered && <button type="button" className="secondary" onClick={() => { setDisplay("minimized"); onAi(); }}>{tr("기다리는 동안 AI 대전")}</button>}
            {phase === "elsewhere" && ext.cancelOther && <button type="button" className="secondary" onClick={ext.cancelOther}>{tr("다른 탭의 매칭 취소")}</button>}
            {phase === "elsewhere" && <button type="button" className="secondary" onClick={match.cancel}>{tr("닫기")}</button>}
            {state.phase === "error" && state.code === "NETWORK" && <button type="button" className="secondary" onClick={match.reconnect}>{tr("매칭 다시 확인")}</button>}
            {room && savedSeat(room) && <button type="button" className="secondary" onClick={() => { setDisplay("minimized"); onRoom(room); }}>{tr("진행 중인 경기로 돌아가기")}</button>}
            {state.phase === "error" && !(state.code === "NETWORK") && !(room && savedSeat(room)) && <button type="button" className="secondary" onClick={() => setDisplay("hidden")}>{tr("닫기")}</button>}
          </div>
        </div>
      )}
      <div ref={strip} className="mm-match-bar">
        <div className="mm-match-state" onClick={toggle}>
          <span className={"ui1-match-dot" + (busy ? " live" : "")} aria-hidden="true" />
          {left !== null
            ? <span role="alert" className="mm-match-label">{tr("상대를 찾았어요!")}</span>
            : <span role="status" className="mm-match-label">{short}</span>}
          {left !== null
            ? <span role="timer" aria-label={tr("입장까지 남은 시간")} className="mm-match-time">{left}{tr("초")}</span>
            : state.phase === "waiting" && <span role="timer" aria-label={tr("매칭 경과 시간")} className="mm-match-time">{clock(elapsed)}</span>}
        </div>
        {left !== null && ext.enterNow
          ? <button type="button" className="primary mm-match-main" onClick={ext.enterNow}>{tr("지금 입장")}</button>
          : canCancel && <button type="button" className="secondary mm-match-main" aria-label={tr("매칭 취소")} onClick={match.cancel}><X size={15} aria-hidden="true" /> {tr("취소")}</button>}
        <button type="button" className="icon-button mm-match-toggle" aria-expanded={open} aria-controls={open ? "mm-match-details" : undefined}
          aria-label={open ? tr("상태 접기") : aiOffered ? tr("빠른 대전 상태 보기 (AI 대전 가능)") : tr("빠른 대전 상태 보기")} onClick={toggle}>
          {open ? <ChevronDown size={20} aria-hidden="true" /> : <ChevronUp size={20} aria-hidden="true" />}
          {aiOffered && !open && <span className="mm-match-badge" aria-hidden="true" />}
        </button>
      </div>
    </aside>,
    document.body,
  );
}
