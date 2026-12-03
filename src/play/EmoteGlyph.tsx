import { useEffect, useRef } from "react";
import { emoteFx } from "../emote-fx";
import { fxBudget } from "../settings";
import { socialItem } from "../social/catalog";
import { DieArt } from "../emote-art/die-art";
import { SymbolArt } from "../emote-art/symbol-art";
import { DieCArt } from "../emote-art/die-c/DieCArt";
import { emoteArt } from "../emote-art/specs";
import "../emote-fx.css";
import "../emote-art/die-art.css";
import "../emote-art/symbol-art.css";

/**
 * One emote as shown in a chat bubble or a preview: its own motion at Lv.2+, particles at Lv.3. The
 * particle canvas exists only while the burst plays (≈1.6 s) and is removed afterwards.
 * `still` (shop/inventory thumbnails, NEXT-1 1-C): a static picture that never starts particles; its CSS
 * motion runs only while the card is hovered or focused (see items-content.css).
 */
/** The picture of an emote that has its own artwork: a red mark family (EMOTE-SYMBOL-1) or a die character. */
function ArtFace({ art }: { art: NonNullable<ReturnType<typeof emoteArt>> }) {
  return art.symbol ? <SymbolArt kind={art.symbol} /> : <DieArt spec={art.spec} scene={art.scene} />;
}

export function EmoteGlyph({ id, text, level, effects = true, still = false }: { id: string; text: string; level: number; effects?: boolean; still?: boolean }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const fx = emoteFx(id);
  const art = emoteArt(id);
  // The four free emotes cannot be upgraded: they always show their own motion (Lv.2 look).
  const free = socialItem(id)?.acquisition === "default";
  const lv = effects ? Math.max(free ? 2 : 1, Math.min(3, level)) : 1;
  useEffect(() => {
    const host = ref.current;
    const budget = fxBudget();
    if (!host || still || lv < 3 || !fx?.burst || budget <= 0 || art?.dieC) return; // the original-C Die draws its own flat effects
    let cancelled = false;
    let stop = () => {};
    // The particle renderer is a small separate chunk, loaded on the first Lv.3 emote.
    void import("../dice3d/fx-canvas").then(({ FxCanvas }) => {
      if (cancelled) return;
      // NEXT-2 §2.2: the burst follows the drawn size (a 56 px table emote gets a wider, bigger burst
      // than a 28 px shop sample). Designs were tuned at ≈28 px; speeds and sizes scale with it.
      const k = Math.max(1, Math.min(2.4, (host.getBoundingClientRect().height || 28) / 28));
      const burst = k === 1 ? fx.burst! : fx.burst!.map((b) => ({ ...b, speed: [b.speed[0] * k, b.speed[1] * k] as [number, number], size: [b.size[0] * Math.sqrt(k), b.size[1] * Math.sqrt(k)] as [number, number], ...(b.gravity ? { gravity: b.gravity * k } : {}) }));
      const side = Math.round(140 * k);
      const layer = new FxCanvas(host, "emote-fx-canvas");
      layer.budget = budget;
      layer.layout(side, side);
      // EMOTE-MOTION-2: the bursts are timed to the motion's beats (`fx.at`, ms); the default is "now" and 0.65 s later.
      const beats = fx.at ?? [0, 650];
      const timers = beats.map((ms, i) => window.setTimeout(() => burst.forEach((b) => layer.emit(b, side / 2, side / 2, i === 0 ? 1 : 0.5)), ms));
      let raf = 0;
      const started = performance.now();
      const holdMs = Math.max(...beats) + 800;
      const tick = (now: number) => {
        const alive = layer.frame(now);
        if (alive || now - started < holdMs) raf = requestAnimationFrame(tick);
        else layer.dispose();
      };
      raf = requestAnimationFrame(tick);
      stop = () => {
        timers.forEach((id) => window.clearTimeout(id));
        cancelAnimationFrame(raf);
        layer.dispose();
      };
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [id, lv, fx, still, art]);
  return (
    <span ref={ref} className={"emote-glyph lv" + lv + (still ? " still" : "") + (art?.dieC ? " dc-glyph" : "") + (art?.symbol ? " sym" : "")} data-anim={lv >= 2 && !art?.dieC && !art?.symbol ? fx?.anim : undefined}>
      {art?.dieC ? <><DieCArt slug={art.dieC} level={lv} play={!still} compact={still ? true : undefined} hoverPlay={still} /><span className="sr-only">{text}</span></> : art ? <ArtFace art={art} /> : text}
    </span>
  );
}

/**
 * A static emote picture for buttons and lists (quick bar, pickers): the YachtDiceLab artwork when the emote has
 * its own, otherwise the emoji. It never animates and starts no particles.
 */
export function EmoteFace({ id, text }: { id: string; text: string }) {
  const art = emoteArt(id);
  // The emoji stays as hidden text (readers, copy, and the contracts that read an emote item's text), the picture is the Die.
  if (art?.dieC) return <><DieCArt slug={art.dieC} level={1} compact /><span className="sr-only">{text}</span></>;
  return art ? <ArtFace art={art} /> : <>{text}</>;
}
