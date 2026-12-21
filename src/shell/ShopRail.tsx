import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { tr } from "../i18n/tm";

/**
 * MOBILE-PERF-1 (D-1270): the shop's home lists every category as a rail (~400 cards, ~9,000 nodes on first paint; a phone at
 * 4x CPU spent seconds in render and one forced layout). A rail now paints its first cards at once and the rest when it
 * nears the screen, or in idle time one rail at a time, so no card is missing for long and none is rendered for nothing.
 */
const FIRST = 8;
const STEP = 12;
const idleQueue: (() => void)[] = [];
let idleTimer = 0;
function pump() {
  idleTimer = 0;
  const next = idleQueue.shift();
  if (!next) return;
  next();
  scheduleIdle();
}
function scheduleIdle() {
  if (idleTimer || !idleQueue.length) return;
  idleTimer = window.setTimeout(() => (typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(pump, { timeout: 1500 }) : pump()), 250);
}

export default function ShopRail({ label, children }: { label: string; children: ReactNode }) {
  const rail = useRef<HTMLUListElement>(null);
  const drag = useRef<{ x: number; scroll: number; active: boolean } | null>(null);
  const items = Children.toArray(children);
  const total = items.length;
  // How many cards are rendered. It grows STEP cards at a time (a rail of 60 cards in one commit was a 0.3-0.7 s task on a phone at 4x CPU),
  // fast while the rail is near the screen and one rail at a time in idle time while it is not.
  const [count, setCount] = useState(Math.min(total, FIRST));
  const [near, setNear] = useState(false);
  useEffect(() => {
    const list = rail.current;
    if (!list || typeof IntersectionObserver === "undefined") return setNear(true);
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setNear(true);
        io.disconnect();
      }
    }, { rootMargin: "400px 0px" });
    io.observe(list);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (count >= total) return;
    const grow = () => setCount((c) => Math.min(total, c + STEP));
    if (near) {
      const id = window.setTimeout(grow, 40);
      return () => window.clearTimeout(id);
    }
    idleQueue.push(grow);
    scheduleIdle();
    return () => {
      const at = idleQueue.indexOf(grow);
      if (at >= 0) idleQueue.splice(at, 1);
    };
  }, [count, total, near]);
  const shown = count >= total ? items : items.slice(0, count);
  useEffect(() => {
    const list = rail.current;
    if (!list) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) > 0 || !event.deltaY) return;
      const remaining = list.scrollWidth - list.clientWidth - list.scrollLeft;
      if (event.deltaY < 0 ? list.scrollLeft <= 1 : remaining <= 1) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientWidth : 1;
      const pixels = Math.sign(event.deltaY) * Math.min(100, Math.abs(event.deltaY * unit));
      list.scrollLeft += pixels;
      if (event.cancelable) event.preventDefault();
    };
    list.addEventListener("wheel", onWheel, { passive: false });
    return () => list.removeEventListener("wheel", onWheel);
  }, []);
  const slide = (direction: number) => {
    const list = rail.current;
    if (list) list.scrollBy({ left: direction * Math.max(120, list.clientWidth * .85), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };
  return (
    <>
      <div className="shop-rail-nav">
        <button type="button" className="icon-button" aria-label={label + tr(" 이전 상품")} onClick={() => slide(-1)}><ChevronLeft aria-hidden="true" size={18} /></button>
        <button type="button" className="icon-button" aria-label={label + tr(" 다음 상품")} onClick={() => slide(1)}><ChevronRight aria-hidden="true" size={18} /></button>
      </div>
      <ul className="item-grid shop-rail" ref={rail} aria-label={label + tr(" 상품")}
        onPointerDown={(e) => {
          drag.current = e.pointerType === "mouse" && e.button === 0 ? { x: e.clientX, scroll: e.currentTarget.scrollLeft, active: false } : null;
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (!start || !(e.buttons & 1)) return;
          const dx = e.clientX - start.x;
          if (!start.active && Math.abs(dx) < 8) return;
          if (!start.active) {
            start.active = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          e.currentTarget.scrollLeft = start.scroll - dx;
        }}
        onClickCapture={(e) => {
          if (drag.current?.active && e.detail) {
            e.preventDefault();
            e.stopPropagation();
          }
          drag.current = null;
        }}
      >{shown}</ul>
    </>
  );
}
