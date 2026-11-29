import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import "./coach.css";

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
const KEY = "yachtlab.coach.v1";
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
/** Opens once on the first visit (after `ready`), and on demand with `start()`. */
export function useCoach(id: string, ready: boolean) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!ready || seen()[id]) return;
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
    };
    update();
    const id = window.setInterval(update, 250);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    card.current?.focus({ preventScroll: true });
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", update);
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
  const vw = window.innerWidth, vh = window.innerHeight;
  // short landscape phones get a narrower card so part of the page stays visible beside it
  const short = vh < 460;
  const cardW = Math.min(short ? 300 : 340, short ? Math.round(vw * 0.46) : vw - 24);
  const narrow = vw < 560;
  let top = vh / 2 - cardH / 2, left = vw / 2 - cardW / 2;
  if (box && !narrow) {
    // below the target, else above, else beside it (right, then left), else the bottom-right corner;
    // centred when there is no target
    const below = box.y + box.h + pad + 10, above = box.y - pad - 10 - cardH;
    const right = box.x + box.w + pad + 12, leftSide = box.x - pad - 12 - cardW;
    const centred = Math.min(vw - cardW - 12, Math.max(12, box.x + box.w / 2 - cardW / 2));
    const besideTop = Math.min(Math.max(12, box.y), vh - cardH - 12);
    if (below + cardH + 12 <= vh) [top, left] = [below, centred];
    else if (above >= 12) [top, left] = [above, centred];
    else if (right + cardW + 12 <= vw) [top, left] = [besideTop, right];
    else if (leftSide >= 12) [top, left] = [besideTop, leftSide];
    else {
      // No free side (short landscape phones): of the four corners, take the one that hides the least of the target.
      const hidden = (t: number, l: number) =>
        Math.max(0, Math.min(l + cardW, box.x + box.w) - Math.max(l, box.x)) * Math.max(0, Math.min(t + cardH, box.y + box.h) - Math.max(t, box.y));
      const corners: [number, number][] = [[vh - cardH - 12, vw - cardW - 12], [vh - cardH - 12, 12], [12, vw - cardW - 12], [12, 12]];
      [top, left] = corners.reduce((a, b) => (hidden(b[0], b[1]) < hidden(a[0], a[1]) ? b : a));
    }
  }
  top = Math.min(Math.max(12, top), vh - cardH - 12);
  const last = index === steps.length - 1;
  return (
    <div className="coach" data-coach={label}>
      {box ? <div className="coach-spot" style={{ left: box.x - pad, top: box.y - pad, width: box.w + pad * 2, height: box.h + pad * 2 }} /> : <div className="coach-dim" />}
      <div ref={card} className={"coach-card" + (narrow ? " coach-sheet" : "")} role="dialog" aria-modal="false" aria-label={`${label} 안내 ${index + 1}/${steps.length}: ${step.title}`} aria-describedby={bodyId} tabIndex={-1} style={narrow ? undefined : { top, left, width: cardW }}>
        <div className="coach-head">
          <span className="coach-count">{index + 1} / {steps.length}</span>
          <button type="button" className="icon-button coach-skip" aria-label="안내 건너뛰기" onClick={() => onClose("skip")}><X size={16} /></button>
        </div>
        <strong>{step.title}</strong>
        <div id={bodyId}>
          <p>{step.body}</p>
          {step.tryIt && <p className={"coach-try" + (tried ? " done" : "")} aria-live="polite">{tried ? step.tried ?? step.tryIt : step.tryIt}</p>}
        </div>
        <div className="coach-actions">
          <button type="button" className="text-button" onClick={() => onClose("skip")}>건너뛰기</button>
          <span>
            {index > 0 && <button type="button" className="secondary" onClick={() => setIndex(index - 1)} aria-label="이전 안내"><ChevronLeft size={16} /></button>}
            <button type="button" className="primary" onClick={() => (last ? onClose("done") : setIndex(index + 1))}>{last ? "확인" : <>다음 <ChevronRight size={16} /></>}</button>
          </span>
        </div>
      </div>
    </div>
  );
}
