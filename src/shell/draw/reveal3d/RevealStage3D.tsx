import { useEffect, useRef } from "react";
import type { ItemDef } from "../../../economy/live/catalog";
import { play } from "../draw-play";
import { stageCues } from "./reveal-plan";
import { RevealEngine } from "./reveal-engine";

/**
 * The 3D reveal and result stage (GACHA-ART-FINAL). It stays mounted from the reveal through the result so the item the
 * player just got can be turned (drag) and its levels tried; it is lazy-loaded, and `onFail` (no WebGL / context lost)
 * returns the draw to the 2D burst + showcase. All timing is local to the engine; the panel only decides when to stop.
 */
export default function RevealStage3D({ item, level, rank, dice, duplicate, seed, budget, low, skipSignal, onFail }: {
  item: ItemDef | null; level: number; rank: number; dice: readonly number[]; duplicate: boolean; seed: number; budget: number; low: boolean; skipSignal: number; onFail: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<RevealEngine | null>(null);
  const failRef = useRef(onFail); failRef.current = onFail;
  const first = useRef(true);
  useEffect(() => {
    const box = host.current; if (!box) return;
    // a fresh canvas per mount: a context that was just released (StrictMode re-mount) cannot be reused
    const el = document.createElement("canvas"); el.className = "draw-stage3d-canvas"; box.appendChild(el);
    let eng: RevealEngine;
    try { eng = new RevealEngine({ canvas: el, budget, low }); } catch { el.remove(); failRef.current(); return; }
    engine.current = eng;
    const onLost = (e: Event) => { e.preventDefault(); failRef.current(); };
    el.addEventListener("webglcontextlost", onLost);
    eng.resize();
    const ro = new ResizeObserver(() => eng.resize()); ro.observe(el);
    if (item) {
      eng.setItem(item, level);
      eng.start({ rank, dice, duplicate, seed });
      eng.renderNow();
      play(stageCues(rank, duplicate));
    } else eng.idle();
    return () => { ro.disconnect(); el.removeEventListener("webglcontextlost", onLost); eng.dispose(); el.remove(); engine.current = null; };
    // the stage belongs to one draw: a new draw mounts a new stage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (first.current) { first.current = false; return; } if (item) engine.current?.setItem(item, level); }, [item, level]);
  useEffect(() => { if (skipSignal > 0) engine.current?.finishNow(); }, [skipSignal]);
  return <div ref={host} className="draw-stage3d" aria-hidden="true" />;
}
