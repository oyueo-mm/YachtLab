import type { ReactNode } from "react";

/**
 * EMOTE-SYMBOL-1: the five mark emotes (?, ??, !, !!, ?!) drawn as one family of YachtDiceLab vector marks instead of
 * Unicode emoji, so colour, weight, outline, shadow and spacing are identical on every device and the pair of marks
 * sits tight like a single glyph. Everything is plain SVG in a 64×64 box (no filters, no gradients, no images); motion
 * is CSS on the `sy-*` classes (src/emote-art/symbol-art.css), played at Lv.2+ only and gated like the die artwork
 * (`.dl` class: still thumbnails, reduced motion and low effects stop it).
 *
 * Style (shared by every mark): one red (`RED`), one dark-red outline (`OUT`), a flat offset shadow, one soft highlight.
 * Marks are drawn in local units around x = 0; `mark()` places them. Singles use scale 1, pairs 0.82.
 */
export type SymbolKind = "question" | "double_question" | "exclaim" | "double_exclaim" | "interrobang";

const RED = "#e8302b";
const OUT = "#6b1511";
const SHADOW = "rgba(42, 45, 58, 0.26)";
const HI = "rgba(255, 255, 255, 0.5)";
/** A thin light rim outside the outline: keeps the dark-red outline readable on dark panels (invisible on light ones). */
const HALO = "rgba(255, 255, 255, 0.88)";

const HOOK = "M-10 18 C-10 7 10 7 10 19 C10 28 0 29 0 37";
const BAR = "-6.4,10 6.4,10 3.4,36 -3.4,36";
const DOT_Y = 49.5;

/** One hook-and-dot question mark centred on x = 0. `ink` selects the layer: shadow silhouette or the real mark. */
function Question({ ink }: { ink: boolean }): ReactNode {
  const fill = ink ? RED : SHADOW;
  const edge = ink ? OUT : SHADOW;
  return (
    <>
      <g className={ink ? "sy-hook" : undefined}>
        {ink && <path d={HOOK} fill="none" stroke={HALO} strokeWidth={16.6} strokeLinecap="round" strokeLinejoin="round" />}
        <path d={HOOK} fill="none" stroke={edge} strokeWidth={13.4} strokeLinecap="round" strokeLinejoin="round" />
        {ink && <path d={HOOK} fill="none" stroke={fill} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />}
        {ink && <path d="M-6.4 17.5 C-6.2 12.6 -3 10.9 0.4 10.9" fill="none" stroke={HI} strokeWidth={2.2} strokeLinecap="round" />}
      </g>
      <g className={ink ? "sy-dot" : undefined}>
        {ink && <circle cx={0} cy={DOT_Y} r={5.1} fill={HALO} stroke={HALO} strokeWidth={7.6} />}
        <circle cx={0} cy={DOT_Y} r={5.1} fill={fill} stroke={edge} strokeWidth={4.4} paintOrder="stroke" />
        {ink && <circle cx={-1.7} cy={DOT_Y - 1.8} r={1.25} fill={HI} />}
      </g>
    </>
  );
}

/** One tapered bar with a dot below, centred on x = 0. */
function Exclaim({ ink }: { ink: boolean }): ReactNode {
  const fill = ink ? RED : SHADOW;
  const edge = ink ? OUT : SHADOW;
  return (
    <>
      <g className={ink ? "sy-bar" : undefined}>
        {ink && <polygon points={BAR} fill={HALO} stroke={HALO} strokeWidth={7.6} strokeLinejoin="round" />}
        <polygon points={BAR} fill={fill} stroke={edge} strokeWidth={4.4} strokeLinejoin="round" paintOrder="stroke" />
        {ink && <path d="M-2.9 14.6 L-1.7 27" fill="none" stroke={HI} strokeWidth={2.2} strokeLinecap="round" />}
      </g>
      <g className={ink ? "sy-dot" : undefined}>
        {ink && <circle cx={0} cy={DOT_Y} r={5.1} fill={HALO} stroke={HALO} strokeWidth={7.6} />}
        <circle cx={0} cy={DOT_Y} r={5.1} fill={fill} stroke={edge} strokeWidth={4.4} paintOrder="stroke" />
        {ink && <circle cx={-1.7} cy={DOT_Y - 1.8} r={1.25} fill={HI} />}
      </g>
    </>
  );
}

type Part = { kind: "q" | "x"; cx: number; s: number; cls: string };
const PARTS: Record<SymbolKind, Part[]> = {
  question: [{ kind: "q", cx: 32, s: 1, cls: "sy-a" }],
  exclaim: [{ kind: "x", cx: 32, s: 1, cls: "sy-a" }],
  double_question: [{ kind: "q", cx: 18.2, s: 0.82, cls: "sy-a" }, { kind: "q", cx: 45.8, s: 0.82, cls: "sy-b" }],
  double_exclaim: [{ kind: "x", cx: 22.6, s: 0.86, cls: "sy-a" }, { kind: "x", cx: 41.4, s: 0.86, cls: "sy-b" }],
  interrobang: [{ kind: "q", cx: 23.9, s: 0.82, cls: "sy-a" }, { kind: "x", cx: 46.4, s: 0.86, cls: "sy-b" }],
};

/** Impact / ask lines drawn only for Lv.3 (hidden by CSS before that), same red as the mark. */
function Burst({ kind }: { kind: SymbolKind }): ReactNode {
  const asks = kind === "question" || kind === "double_question";
  return (
    <g className="sy-fx3" fill="none" stroke={RED} strokeWidth={2.6} strokeLinecap="round">
      {asks ? (
        <>
          <circle className="sy-ring" cx={kind === "question" ? 32 : 45.8} cy={DOT_Y} r={7} stroke={RED} strokeWidth={1.8} />
          <path className="sy-tick" d="M8 26 L4 22 M56 26 L60 22" />
        </>
      ) : (
        <>
          <path className="sy-shock" d="M10 20 L3 16 M10 31 L2 31 M54 20 L61 16 M54 31 L62 31" />
          <circle className="sy-ring" cx={kind === "interrobang" ? 46.4 : kind === "double_exclaim" ? 41.4 : 32} cy={DOT_Y} r={7} stroke={RED} strokeWidth={1.8} />
        </>
      )}
    </g>
  );
}

export function SymbolArt({ kind, className }: { kind: SymbolKind; className?: string }) {
  const parts = PARTS[kind];
  const mark = (p: Part, ink: boolean) => (p.kind === "q" ? <Question ink={ink} /> : <Exclaim ink={ink} />);
  // The shadow travels with its mark (same animated group), so it never detaches while the mark moves.
  const draw = () =>
    parts.map((p, i) => (
      <g key={i} transform={`translate(${p.cx} 0) scale(${p.s})`}>
        <g className={p.cls}>
          <g transform="translate(1.7 2.6)">{mark(p, false)}</g>
          {mark(p, true)}
        </g>
      </g>
    ));
  return (
    <svg className={"dl sy" + (className ? " " + className : "")} data-sy={kind} viewBox="0 0 64 64" width="1.2em" height="1.2em" aria-hidden="true" focusable="false" overflow="visible">
      {draw()}
      <Burst kind={kind} />
    </svg>
  );
}
