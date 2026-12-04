import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { coachTarget } from "./Coach";
import "./spotlight.css";

/**
 * TUTORIAL-ACTION-1: the action-driven tutorial layer. The surroundings are dimmed and only the element the learner
 * has to operate stays open (outlined); clicks anywhere else are swallowed. The layer never advances a lesson itself:
 * the lesson moves on when the learner does the real thing (the same handlers as outside the lesson).
 * `selectors` are tried in order (first one that is on screen wins), so a 2D die button and a 3D canvas can share a step.
 * When no target is on screen the layer draws nothing and blocks nothing.
 */
type Box = { x: number; y: number; w: number; h: number };
const PAD = 8;

export function Spotlight({ selectors, text, step }: { selectors: string[]; text: string; step?: string }) {
  const [box, setBox] = useState<Box | null>(null);
  const [view, setView] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const bubble = useRef<HTMLDivElement>(null);
  const [bubbleH, setBubbleH] = useState(56);
  const key = selectors.join("|");
  useLayoutEffect(() => {
    const update = () => {
      let found: Box | null = null;
      for (const s of selectors) {
        const el = coachTarget(s);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width || r.height) { found = { x: r.left, y: r.top, w: r.width, h: r.height }; break; }
      }
      setBox((prev) => (prev && found && prev.x === found.x && prev.y === found.y && prev.w === found.w && prev.h === found.h ? prev : found));
      setView({ w: window.innerWidth, h: window.innerHeight });
      if (bubble.current) setBubbleH(bubble.current.offsetHeight);
    };
    update();
    const id = window.setInterval(update, 150);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      window.removeEventListener("scroll", update, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // keep the dim from leaving a stale hole while the target moves between steps
  useEffect(() => { setBox(null); }, [key]);
  if (!box) return null;
  const hole = { x: Math.max(0, box.x - PAD), y: Math.max(0, box.y - PAD), w: box.w + PAD * 2, h: box.h + PAD * 2 };
  const right = hole.x + hole.w, bottom = hole.y + hole.h;
  const below = bottom + 10 + bubbleH <= view.h;
  const top = below ? bottom + 10 : Math.max(8, hole.y - 10 - bubbleH);
  const left = Math.min(Math.max(8, hole.x + hole.w / 2 - 150), Math.max(8, view.w - 308));
  return (
    <div className="spotlight" data-spotlight={step ?? ""} data-testid="spotlight">
      <div className="spotlight-pane" style={{ left: 0, top: 0, width: "100vw", height: hole.y }} />
      <div className="spotlight-pane" style={{ left: 0, top: bottom, width: "100vw", bottom: 0 }} />
      <div className="spotlight-pane" style={{ left: 0, top: hole.y, width: hole.x, height: hole.h }} />
      <div className="spotlight-pane" style={{ left: right, top: hole.y, right: 0, height: hole.h }} />
      <div className="spotlight-ring" style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} />
      <div ref={bubble} className="spotlight-bubble" aria-hidden="true" data-text={text} style={{ top, left }} />
    </div>
  );
}
