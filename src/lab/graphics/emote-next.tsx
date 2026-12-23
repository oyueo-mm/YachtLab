/** GRAPHICS-METHOD-1: emotes acted by the 3D die character and rendered ahead of time (scripts/art3d/emote). On the device it is one picture whose cell changes. */
import { useEffect, useRef } from "react";

const FILES = import.meta.glob("./assets/emote/*.webp", { query: "?url", import: "default", eager: true }) as Record<string, string>;
export const EMOTE_NEXT = ["banzai", "teary", "jaw_drop"].filter((s) => FILES[`./assets/emote/${s}.webp`]);
const FPS = 15, FRAMES = 36, COLS = 6;
export const EMOTE_SECONDS = FRAMES / FPS;
/** The pose shown when nothing may move. */
const STILL = 14;

export function EmoteSprite({ slug, px }: { slug: string; px: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current!; let raf = 0, last = -1, from = 0, off = false;
    const put = (f: number) => { if (f !== last) { last = f; el.style.backgroundPosition = `${-(f % COLS) * px}px ${-Math.floor(f / COLS) * px}px`; } };
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { put(STILL); return; }
    put(0);
    const img = new Image(); img.src = FILES[`./assets/emote/${slug}.webp`];
    const tick = (now: number) => { from ||= now; const f = Math.min(FRAMES - 1, Math.floor(((now - from) / 1000) * FPS)); put(f); if (f < FRAMES - 1) raf = requestAnimationFrame(tick); };
    img.decode().catch(() => undefined).then(() => { if (!off) raf = requestAnimationFrame(tick); });
    return () => { off = true; cancelAnimationFrame(raf); };
  }, [slug, px]);
  return <span ref={ref} aria-hidden="true" style={{ display: "block", width: px, height: px, backgroundImage: `url(${FILES[`./assets/emote/${slug}.webp`]})`, backgroundSize: `${COLS * px}px ${COLS * px}px` }} />;
}
