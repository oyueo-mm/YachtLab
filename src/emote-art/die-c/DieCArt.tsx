import { useEffect, useMemo, useRef } from "react";
import { durationOf, frameIndex, frameSvg, levelOf } from "./play";
import "./die-c.css";

let uidCounter = 0;
const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * One Die emote in the original C style. `play` runs the level's acting once as stepped 12 fps frames (the outline is
 * redrawn every frame, so only a frame change touches the DOM) and then holds the last pose; without `play` it draws one
 * still picture of the emote's key moment. `compact` crops to the face for small sizes (quick bar, shop thumbnail); when
 * it is not given, the drawn size decides. `hoverPlay` plays a still once while its card is hovered or focused.
 * Nothing is drawn for reduced-motion users, hidden tabs, off-screen glyphs, or after the acting has ended.
 */
export function DieCArt({ slug, level, play = false, compact, hoverPlay = false }: { slug: string; level: number; play?: boolean; compact?: boolean; hoverPlay?: boolean }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const uid = useMemo(() => ++uidCounter, []);
  const lv = levelOf(level);
  const initial = useMemo(() => frameSvg(slug, lv, 0, uid, { compact: compact ?? false, still: true }), [slug, lv, uid, compact]);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const small = compact ?? host.getBoundingClientRect().height <= 44;
    const paint = (e: number, still: boolean) => { host.innerHTML = frameSvg(slug, lv, e, uid, { compact: small, still }); };
    let raf = 0;
    // Off-screen (scrolled away, clipped list) glyphs draw nothing; they catch up on the next frame once visible again.
    let visible = true;
    let finished = 0; // the acting's length once it has ended, so a glyph that was off-screen at the end still shows its last pose
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; if (visible && finished) paint(finished, false); });
    io?.observe(host);
    const run = () => {
      const dur = durationOf(slug, lv), start = performance.now();
      finished = 0;
      let last = -1;
      const tick = (now: number) => {
        const e = Math.min((now - start) / 1000, dur), idx = frameIndex(e);
        if (idx !== last && visible && !document.hidden) { last = idx; paint(e, false); }
        if (e < dur) raf = requestAnimationFrame(tick);
        else finished = dur;
      };
      raf = requestAnimationFrame(tick);
    };
    const cleanups: (() => void)[] = [() => cancelAnimationFrame(raf), () => io?.disconnect()];
    if (play && !reduced()) run();
    else {
      paint(0, true);
      if (hoverPlay && !reduced()) {
        const card = host.closest<HTMLElement>(".item-card-button, .item-thumb, button");
        if (card) {
          const on = () => { cancelAnimationFrame(raf); run(); };
          const off = () => { cancelAnimationFrame(raf); paint(0, true); };
          card.addEventListener("pointerenter", on); card.addEventListener("pointerleave", off); card.addEventListener("focus", on); card.addEventListener("blur", off);
          cleanups.push(() => { card.removeEventListener("pointerenter", on); card.removeEventListener("pointerleave", off); card.removeEventListener("focus", on); card.removeEventListener("blur", off); });
        }
      }
    }
    return () => cleanups.forEach((c) => c());
  }, [slug, lv, uid, play, compact, hoverPlay]);
  return <span ref={ref} className="dc" aria-hidden="true" dangerouslySetInnerHTML={{ __html: initial }} />;
}
