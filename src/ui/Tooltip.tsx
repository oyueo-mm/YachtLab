import { cloneElement, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./tooltip.css";

/**
 * TOOLTIP-2: the one designed tooltip, replacing browser `title` hints.
 *
 * - Mouse/pen: shows after a short hover delay, hides on leave or press (so it never sits on a die being dragged).
 * - Keyboard: shows on keyboard focus (:focus-visible), hides on blur; Esc dismisses it (WCAG 1.4.13).
 * - Touch: never opens on a tap (taps belong to the control: selecting a die, buying, equipping). Controls that
 *   have no other way to read the hint can opt in to `touch: "longpress"`; the press that opens the hint
 *   does not also click the control.
 * - The bubble is portalled to <body>, `pointer-events: none` and clamped to the viewport (flips below when
 *   there is no room above), so it can neither be clipped by a scroll area nor cover the control that opened it.
 * - The text is also an always-present visually hidden description (aria-describedby), the way `title` was read.
 */
export type TooltipOptions = {
  /** hover delay in ms (default 450) */
  delay?: number;
  touch?: "none" | "longpress";
  /** preferred side; flips when it does not fit */
  side?: "top" | "bottom";
  /** also expose the text as a visually hidden aria-describedby description (default). Off where the control already shows the same words. */
  describe?: boolean;
};

type Anchor = { left: number; top: number; width: number; height: number };

export function useTooltip(text: string | null | undefined, { delay = 450, touch = "none", side = "top", describe = true }: TooltipOptions = {}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const timer = useRef(0);
  const press = useRef(0);
  const swallowClick = useRef(false);
  const target = useRef<HTMLElement | null>(null);
  const clear = () => {
    window.clearTimeout(timer.current);
    window.clearTimeout(press.current);
  };
  const show = useCallback((el: HTMLElement) => {
    target.current = el;
    const r = el.getBoundingClientRect();
    setAnchor({ left: r.left, top: r.top, width: r.width, height: r.height });
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    clear();
    setOpen(false);
  }, []);
  useEffect(() => clear, []);
  // Esc, scrolling or resizing closes it (the anchor rectangle would be stale).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [open, hide]);
  useEffect(() => { if (!text) hide(); }, [text, hide]);

  const props = {
    "aria-describedby": text && describe ? id : undefined,
    onPointerEnter: (e: ReactPointerEvent<HTMLElement>) => {
      if (!text || e.pointerType === "touch") return;
      const el = e.currentTarget;
      clear();
      timer.current = window.setTimeout(() => show(el), delay);
    },
    onPointerLeave: () => hide(),
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType !== "touch") return hide();
      if (touch !== "longpress" || !text) return;
      const el = e.currentTarget;
      clear();
      swallowClick.current = false;
      press.current = window.setTimeout(() => {
        swallowClick.current = true;
        show(el);
        timer.current = window.setTimeout(hide, 2600);
      }, 500);
    },
    onPointerUp: () => window.clearTimeout(press.current),
    onPointerCancel: () => window.clearTimeout(press.current),
    onClickCapture: (e: { preventDefault(): void; stopPropagation(): void }) => {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onFocus: (e: { currentTarget: HTMLElement }) => {
      if (!text) return;
      const el = e.currentTarget;
      let visible = true;
      try { visible = el.matches(":focus-visible"); } catch { /* old engines: show */ }
      if (visible) show(el);
    },
    onBlur: () => hide(),
  };
  const node: ReactNode = text ? (
    <>
      {describe && <span id={id} className="sr-only">{text}</span>}
      {open && anchor && <TooltipBubble text={text} anchor={anchor} side={side} host={target.current?.closest("dialog") ?? document.body} />}
    </>
  ) : null;
  return { props, node, open, hide };
}

function TooltipBubble({ text, anchor, side, host }: { text: string; anchor: Anchor; side: "top" | "bottom"; host: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ left: 0, top: 0, visibility: "hidden" });
  const [placed, setPlaced] = useState<"top" | "bottom">(side);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const gap = 8, margin = 8;
    const w = el.offsetWidth, h = el.offsetHeight;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const fitsTop = anchor.top - gap - h >= margin;
    const fitsBottom = anchor.top + anchor.height + gap + h <= vh - margin;
    const place = side === "top" ? (fitsTop || !fitsBottom ? "top" : "bottom") : (fitsBottom || !fitsTop ? "bottom" : "top");
    const left = Math.min(Math.max(margin, anchor.left + anchor.width / 2 - w / 2), Math.max(margin, vw - w - margin));
    const top = place === "top" ? Math.max(margin, anchor.top - gap - h) : Math.min(anchor.top + anchor.height + gap, Math.max(margin, vh - h - margin));
    setPlaced(place);
    setStyle({ left, top });
  }, [anchor, text, side]);
  return createPortal(<div ref={ref} className="ui-tip" role="tooltip" aria-hidden="true" data-side={placed} style={style}>{text}</div>, host); // inside an open <dialog> when the control is in one (the top layer would hide a body-level bubble)
}

/** `<Tooltip text="…"><button>…</button></Tooltip>` — merges the hover/focus handlers into the one child element. */
export function Tooltip({ text, children, ...options }: { text: string | null | undefined; children: ReactElement<Record<string, unknown>> } & TooltipOptions) {
  const tip = useTooltip(text, options);
  if (!isValidElement(children)) return children;
  const merged: Record<string, unknown> = {};
  for (const [key, handler] of Object.entries(tip.props)) {
    const own = children.props[key];
    merged[key] = typeof handler === "function" && typeof own === "function" ? (...args: unknown[]) => { (own as (...a: unknown[]) => void)(...args); (handler as (...a: unknown[]) => void)(...args); } : handler ?? own;
  }
  return <>{cloneElement(children, merged)}{tip.node}</>;
}
