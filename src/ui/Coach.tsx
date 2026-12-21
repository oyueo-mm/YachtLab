import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { overlapArea, placeCoachCard } from "./coach-place";
import "./coach.css";
import { tr } from "../i18n/tm";

/**
 * Short guided tours that point at the real UI (2026-11-27): shop and draw. One sentence or two per
 * step, skippable at any time (Esc, 건너뛰기), keyboard ←/→, re-runnable from the page's 사용법 button.
 * The tour only looks: it never buys, upgrades or draws, and never moves currency.
 * First visit is remembered on this device (`yachtlab.coach.v1`).
 */
export type CoachStep = {
  target?: string;
  title: string;
  body: string;
  /** An invitation to try the real control while this step is open (the spotlight never blocks it). */
  tryIt?: string;
  /** Shown in place of `tryIt` once the caller reports the user did it (`tried`). */
  tried?: string;
};
export type CoachCloseReason = "done" | "skip";
export const COACH_KEY = "yachtlab.coach.v1";
const KEY = COACH_KEY;
const seen = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
};
export function markCoachSeen(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...seen(), [id]: Date.now() }));
  } catch {
    /* ignore */
  }
}
/**
 * ONBOARDING-3 (D-1162): the settings help asks a page's guide to open once the page is on screen. The request is
 * for that one guide and expires quickly, so a guide whose page could not open (e.g. an inventory guide for a
 * guest) never pops up later by surprise.
 */
const REQUEST = "yachtlab.guide-request.v1";
const REQUEST_TTL_MS = 15_000;
export function requestGuide(id: string) {
  try {
    sessionStorage.setItem(REQUEST, JSON.stringify({ id, at: Date.now() }));
  } catch {
    /* ignore */
  }
}
function takeGuideRequest(id: string): boolean {
  try {
    const raw = sessionStorage.getItem(REQUEST);
    if (!raw) return false;
    const r = JSON.parse(raw) as { id?: string; at?: number };
    if (r.id !== id) return false;
    sessionStorage.removeItem(REQUEST);
    return typeof r.at === "number" && Date.now() - r.at < REQUEST_TTL_MS;
  } catch {
    return false;
  }
}
/** Opens once on the first visit (after `ready`), on a settings-help request, and on demand with `start()`. */
export function useCoach(id: string, ready: boolean) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const requested = takeGuideRequest(id);
    if (!requested && seen()[id]) return;
    // A first-visit tour never starts on top of an open modal (e.g. an item detail): it would take the
    // Escape meant for that dialog. It waits until no modal is open.
    const t = window.setInterval(() => {
      if (document.querySelector("dialog[open]")) return;
      window.clearInterval(t);
      setOpen(true);
    }, 500);
    return () => window.clearInterval(t);
  }, [id, ready]);
  const close = useCallback(() => {
    markCoachSeen(id);
    setOpen(false);
  }, [id]);
  return { open, start: () => setOpen(true), close };
}

type Box = { x: number; y: number; w: number; h: number } | null;
/** The first rendered match of `selector` (a comma list works as an ordered fallback only by document order). */
export function coachTarget(selector?: string): HTMLElement | null {
  if (!selector) return null;
  return [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.offsetParent !== null || e.getClientRects().length) ?? null;
}
function rectOf(selector?: string): Box {
  const el = coachTarget(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width || r.height ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
}
/** The nearest vertically scrolling ancestor (e.g. a full-screen dialog), or null for the page itself. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if ((y === "auto" || y === "scroll") && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
}

export type CoachProps = {
  steps: CoachStep[];
  open: boolean;
  onClose: (reason: CoachCloseReason) => void;
  label: string;
  /**
   * Modals that own the keyboard while open. The default is any open dialog; a tour rendered inside a
   * full-screen dialog (the game review) passes a selector that leaves its own host out.
   */
  blocker?: string;
  /** ←/→ move the tour only while focus is inside the card (the page uses the arrows itself). */
  scopedKeys?: boolean;
  /** The user did what the current step's `tryIt` asked. */
  tried?: boolean;
  onStep?: (index: number) => void;
};

export function Coach({ steps, open, onClose, label, blocker = "dialog[open]", scopedKeys = false, tried = false, onStep }: CoachProps) {
  const [index, setIndex] = useState(0);
  const bodyId = useId();
  const [box, setBox] = useState<Box>(null);
  const [cardH, setCardH] = useState(180);
  const [view, setView] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const card = useRef<HTMLDivElement>(null);
  const step = steps[index];
  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);
  useEffect(() => {
    if (open) onStep?.(index);
  }, [open, index, onStep]);
  // Focus returns to whatever had it before the tour (e.g. the 사용법 button).
  const before = useRef<Element | null>(null);
  // a layout effect declared before the one that focuses the card, so it still sees the old focus
  useLayoutEffect(() => {
    if (!open) return;
    before.current = document.activeElement;
    return () => {
      const el = before.current;
      if (el instanceof HTMLElement && el.isConnected) el.focus({ preventScroll: true });
    };
  }, [open]);
  // point at the target: scroll it into view, then follow layout changes
  useLayoutEffect(() => {
    if (!open || !step) return;
    const el = coachTarget(step.target);
    if (el) {
      // vertical only: scrollIntoView would also scroll horizontal rails and the page sideways.
      // Inside a scrolling dialog the dialog scrolls, not the page.
      const r = el.getBoundingClientRect();
      const narrow = window.innerWidth < 560;
      const want = narrow ? 90 : Math.max(70, window.innerHeight / 2 - r.height / 2);
      if (r.top < 70 || r.bottom > window.innerHeight - (narrow ? 230 : 40)) {
        const box = scroller(el);
        if (box) box.scrollTo({ top: Math.max(0, box.scrollTop + r.top - want), behavior: "auto" });
        else window.scrollTo({ top: Math.max(0, window.scrollY + r.top - want), behavior: "auto" });
      }
    }
    const update = () => {
      setBox(rectOf(step.target));
      if (card.current) setCardH(card.current.offsetHeight);
      setView({ w: window.innerWidth, h: window.innerHeight });
    };
    update();
    const id = window.setInterval(update, 250);
    // rotation, browser bars and the on-screen keyboard change the visible area: place the card again at once
    const vv = window.visualViewport;
    const watch = typeof ResizeObserver === "function" && card.current ? new ResizeObserver(update) : null;
    if (watch && card.current) watch.observe(card.current);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    vv?.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    card.current?.focus({ preventScroll: true });
    return () => {
      window.clearInterval(id);
      watch?.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      vv?.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, step]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      // A modal opened after the tour (e.g. an item detail) sits on top: its keys are its own.
      if (document.querySelector(blocker)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose("skip");
        return;
      }
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      if (scopedKeys && !card.current?.contains(document.activeElement)) return;
      if (scopedKeys) { e.preventDefault(); e.stopPropagation(); }
      if (e.key === "ArrowRight") setIndex((i) => Math.min(steps.length - 1, i + 1));
      else setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open, steps.length, onClose, blocker, scopedKeys]);
  if (!open || !step) return null;
  const pad = 6;
  const { w: vw, h: vh } = view;
  // short landscape phones get a narrower card so part of the page stays visible beside it
  const short = vh < 460;
  const cardW = Math.min(short ? 300 : 340, short ? Math.round(vw * 0.46) : vw - 24);
  const narrow = vw < 560;
  // D-327: target-aware placement (below → above → right → left → corners; least covered when nothing is free)
  const place = placeCoachCard(box, { w: cardW, h: cardH }, { w: vw, h: vh });
  const { top, left } = place;
  // phones (bottom sheet): move the sheet to the top when it would cover the highlighted part at the bottom
  const sheetTop = narrow && !!box && (() => {
    const sheet = (y: number) => overlapArea({ x: 12, y, w: vw - 24, h: cardH }, { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 });
    return sheet(12) < sheet(vh - cardH - 12);
  })();
  const last = index === steps.length - 1;
  return (
    <div className="coach" data-coach={label}>
      {box ? <div className="coach-spot" style={{ left: box.x - pad, top: box.y - pad, width: box.w + pad * 2, height: box.h + pad * 2 }} /> : <div className="coach-dim" />}
      <div ref={card} className={"coach-card" + (narrow ? " coach-sheet" + (sheetTop ? " coach-sheet-top" : "") : "")} data-coach-side={narrow ? (sheetTop ? "sheet-top" : "sheet") : place.side} role="dialog" aria-modal="false" aria-label={tr("{label} 안내 {p1}/{p2}: {title}", { label, p1: index + 1, p2: steps.length, title: step.title })} aria-describedby={bodyId} tabIndex={-1} style={narrow ? undefined : { top, left, width: cardW }}>
        <div className="coach-head">
          <span className="coach-count">{index + 1} / {steps.length}</span>
          <button type="button" className="icon-button coach-skip" aria-label={tr("안내 건너뛰기")} onClick={() => onClose("skip")}><X size={16} /></button>
        </div>
        <strong>{step.title}</strong>
        <div id={bodyId} className="coach-body">
          <p>{step.body}</p>
          {step.tryIt && <p className={"coach-try" + (tried ? " done" : "")} aria-live="polite">{tried ? step.tried ?? step.tryIt : step.tryIt}</p>}
        </div>
        <div className="coach-actions">
          <button type="button" className="text-button" onClick={() => onClose("skip")}>{tr("건너뛰기")}</button>
          <span>
            {index > 0 && <button type="button" className="secondary" onClick={() => setIndex(index - 1)} aria-label={tr("이전 안내")}><ChevronLeft size={16} /></button>}
            <button type="button" className="primary" onClick={() => (last ? onClose("done") : setIndex(index + 1))}>{last ? tr("확인") : <>{tr("다음")} <ChevronRight size={16} /></>}</button>
          </span>
        </div>
      </div>
    </div>
  );
}
