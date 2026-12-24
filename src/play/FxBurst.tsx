import { useEffect, useMemo, useRef, useState } from "react";
import { ITEMS } from "../economy/live/catalog";
import type { FxLook } from "../economy/live/content-items";
import { playSfx, type Sfx } from "../sound";
import { fxBudget, useSettings } from "../settings";
import { fxTierParams } from "../fx-quality";

const SOUND: Record<NonNullable<FxLook["sound"]>, Sfx> = { sparkle: "fxSparkle", coin: "fxCoin", bell: "fxBell", whoosh: "fxWhoosh", fanfare: "fxFanfare" };
/** Glyph shapes are plain Unicode symbols drawn by the system font; the others are CSS shapes. */
export const GLYPH: Partial<Record<FxLook["shape"], string>> = { heart: "♥", star: "★", note: "♪", snow: "❄" };

/**
 * Where the burst plays (A2). Same item, three stagings:
 *  win    falls over the result card (each shape moves in its own way: petals sway, coins flip, ...)
 *  yacht  bursts outward from one point above the dice row
 *  large  lights up along the dice row from the 1st die to the 5th (a sweep, like the faces lighting up)
 *  bonus  a fountain from the "BONUS!" label (upper-section bonus), the same shapes as the item
 */
export type FxKind = "win" | "yacht" | "large" | "bonus";
const COUNT: Record<FxKind, number> = { win: 26, yacht: 20, large: 15, bonus: 18 };

/**
 * A special-effect burst of a `fx` item, painted on one canvas (2 to 3.4 s, pointer-events none — it never
 * blocks a button). Lv.3 adds the item's sound. Presentation only. "효과 줄이기" or reduced motion:
 * nothing is drawn. The count follows the effect budget and the adaptive tier (A1.1); nothing is drawn when
 * the budget is 0. `seed` keys the burst: the same seed never replays.
 */
export function FxBurst({ fx, level, seed, sound = true, kind = "win", before = false }: { fx: FxLook; level: number; seed: string | number; sound?: boolean; kind?: FxKind; /** the earlier particles, for the lab's comparison */ before?: boolean }) {
  const { reducedEffects } = useSettings();
  const budget = fxBudget() * fxTierParams().particles;
  useEffect(() => {
    if (sound && level >= 3 && fx.sound) playSfx(SOUND[fx.sound]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
  const id = before ? undefined : paintedId(fx);
  const [failed, setFailed] = useState(false);
  if (reducedEffects || budget <= 0) return null;
  return id && !failed
    ? <Painted key={String(seed)} id={id} fx={fx} kind={kind} seed={String(seed)} share={Math.min(1, budget)} onFail={() => setFailed(true)} />
    : <Particles fx={fx} seed={seed} kind={kind} budget={budget} />;
}

/** The painted moment of a look (D-1715). The bonus default ("golden stars", no item) uses the star item's. localStorage `yachtlab.nextlooks` = "off" goes back. */
function paintedId(fx: FxLook): string | undefined {
  try { if (localStorage.getItem("yachtlab.nextlooks") === "off") return undefined; } catch { /* storage blocked: keep the default */ }
  return ITEMS.find((i) => i.look.fx === fx)?.id.slice(3) ?? (fx.shape === "star" ? "stars" : undefined);
}
const painter = () => import("./next-fx/painter");
/** Fetches the pictures of a look ahead of its moment, so the first yacht of a match does not wait for the network. */
export function preloadFx(fx: FxLook) {
  const id = paintedId(fx);
  if (id && fxBudget() > 0) void painter().then((m) => m.preloadFxArt(id)).catch(() => undefined);
}

/** One canvas. Its clock starts when the pictures are there; when they cannot be fetched the particles play instead. */
function Painted({ id, fx, kind, seed, share, onFail }: { id: string; fx: FxLook; kind: FxKind; seed: string; share: number; onFail: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0, off = false;
    painter().then(async (m) => {
      const draw = await m.fxPainter(id, kind, seed, share, kind === "win"), c = ref.current;
      if (off || !c) return;
      // a long result card scrolls: the moment plays in the part on screen
      const view = c.closest("dialog")?.clientHeight ?? Infinity;
      if (c.clientHeight > view) c.style.height = `${view}px`;
      const ratio = Math.min(window.devicePixelRatio || 1, fxTierParams().canvas * 1.2);
      c.width = Math.max(1, Math.round(c.clientWidth * ratio));
      c.height = Math.max(1, Math.round(c.clientHeight * ratio));
      const t0 = performance.now(); let keep = m.keepClear(c), measured = t0; const end = m.FX_SECONDS[kind];
      const step = (now: number) => {
        const t = Math.max(0, (now - t0) / 1000);
        // the score counts up and grows wider while the moment plays
        if (now - measured > 400) { measured = now; keep = m.keepClear(c); }
        draw(c, t); // past the end it leaves the canvas empty
        m.clear(c, keep);
        if (t < end) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }).catch(() => { if (!off) onFail(); });
    return () => { off = true; cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, kind, seed]);
  return <div className={`fx-burst painted fx-kind-${kind} fx-shape-${fx.shape}`} aria-hidden="true"><canvas ref={ref} /></div>;
}

/** The earlier burst: up to 26 DOM particles. */
function Particles({ fx, seed, kind, budget }: { fx: FxLook; seed: string | number; kind: FxKind; budget: number }) {
  const total = Math.max(6, Math.round(COUNT[kind] * Math.min(1, budget)));
  const parts = useMemo(() => {
    let s = String(seed).split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 1;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    return Array.from({ length: total }, (_, i) => {
      const ang = r() * Math.PI * 2;
      // "large": evenly along the row so each die position lights in order.
      const x = kind === "large" ? 8 + (i / Math.max(1, total - 1)) * 84 : r() * 100;
      return {
        x,
        delay: kind === "large" ? (x / 100) * 0.55 : kind === "yacht" ? r() * 0.12 : r() * 0.7,
        dur: kind === "large" ? 0.7 + r() * 0.3 : 1.2 + r() * 0.8,
        rot: r() * 360,
        size: 0.7 + r() * 0.7,
        color: fx.colors[i % fx.colors.length],
        drift: (r() - 0.5) * 60,
        cx: Math.cos(ang).toFixed(3),
        cy: Math.sin(ang).toFixed(3),
        reach: 70 + r() * 110,
        lift: 14 + r() * 40,
      };
    });
  }, [seed, fx, total, kind]);
  return (
    <div key={String(seed)} className={`fx-burst fx-kind-${kind} fx-shape-${fx.shape}`} aria-hidden="true" style={{ ["--fx-c0" as string]: fx.colors[0], ["--fx-c1" as string]: fx.colors[1] ?? fx.colors[0] }}>
      {parts.map((p, i) => (
        <i
          key={i}
          style={{
            left: `${p.x}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, color: p.color,
            background: GLYPH[fx.shape] ? undefined : p.color,
            ["--rot" as string]: `${p.rot}deg`, ["--drift" as string]: `${p.drift}px`, ["--s" as string]: p.size,
            ["--cx" as string]: p.cx, ["--cy" as string]: p.cy, ["--reach" as string]: `${p.reach}px`, ["--lift" as string]: `${p.lift}px`,
          }}
        >
          {GLYPH[fx.shape] ?? ""}
        </i>
      ))}
    </div>
  );
}
