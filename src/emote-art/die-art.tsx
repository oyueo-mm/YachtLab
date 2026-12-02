import type { ReactNode } from "react";

/**
 * YachtDiceLab's own emote artwork (EMOTE-CATALOG-2): "다이", a small die character, and its props.
 * Everything is original vector art drawn here (no third-party emoji art or characters) in a 64×64 box.
 * An emote is a spec (body, eyes, brows, mouth + props); richer rarities add more props and scenes.
 * Motion is plain CSS on the `dl-*` classes (src/emote-art/die-art.css), played only at Lv.2+ and never in
 * still thumbnails; the SVG itself is static, so a still frame always reads.
 */
export type Palette = { fill: string; stroke: string; pip: string; shade: string };
const INK = "#2a2d3a";
export const BODIES: Record<string, Palette> = {
  white: { fill: "#ffffff", stroke: INK, pip: "#d9dce6", shade: "#eceef5" },
  cream: { fill: "#fff3d6", stroke: INK, pip: "#ecd9ad", shade: "#f6e6bd" },
  mint: { fill: "#d7f6e7", stroke: INK, pip: "#a9dcc4", shade: "#c1ecd8" },
  sky: { fill: "#d9ecff", stroke: INK, pip: "#a8cdee", shade: "#c3e0fa" },
  pink: { fill: "#ffdfe8", stroke: INK, pip: "#f2b3c6", shade: "#ffc9d9" },
  pale: { fill: "#e4ecf8", stroke: INK, pip: "#b8c6dc", shade: "#d3dff0" },
  red: { fill: "#ff7a68", stroke: "#5a1d17", pip: "#d2503f", shade: "#ee6552" },
  gold: { fill: "url(#dl-gold)", stroke: "#6b4a07", pip: "#d9a520", shade: "#f2c443" },
  dark: { fill: "#2e3352", stroke: "#0f1226", pip: "#4a5180", shade: "#262a46" },
  ghost: { fill: "#eef1ff", stroke: "#6d74a8", pip: "#cfd5f3", shade: "#dde2fb" },
  royal: { fill: "url(#dl-royal)", stroke: "#1a1148", pip: "#6f5fd6", shade: "#4b3fa6" },
};

const star = (cx: number, cy: number, r: number, inner = 0.45) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * inner : r;
    return `${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`;
  }).join(" ");
const heart = (cx: number, cy: number, s: number) =>
  `M${cx} ${cy + 4 * s} C${cx - 7 * s} ${cy - 1 * s} ${cx - 4 * s} ${cy - 6 * s} ${cx} ${cy - 2.2 * s} C${cx + 4 * s} ${cy - 6 * s} ${cx + 7 * s} ${cy - 1 * s} ${cx} ${cy + 4 * s}Z`;
const LX = 24, RX = 40, EY = 29;
const stroke = (w = 2.6) => ({ stroke: INK, strokeWidth: w, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" });

function Eyes({ k }: { k: string }): ReactNode {
  const both = (f: (x: number) => ReactNode) => <>{f(LX)}{f(RX)}</>;
  switch (k) {
    case "dot": return both((x) => <circle cx={x} cy={EY} r={3.4} fill={INK} />);
    case "glare": return both((x) => <circle cx={x} cy={EY + 1} r={3.1} fill={INK} />);
    case "wide": return both((x) => <g><circle cx={x} cy={EY} r={5.4} fill="#fff" stroke={INK} strokeWidth={1.9} /><circle cx={x} cy={EY} r={2.5} fill={INK} /></g>);
    case "wideUp": return both((x) => <g><circle cx={x} cy={EY} r={5.6} fill="#fff" stroke={INK} strokeWidth={1.9} /><circle cx={x} cy={EY - 2} r={2.7} fill={INK} /></g>);
    case "side": return both((x) => <g><circle cx={x} cy={EY} r={5.2} fill="#fff" stroke={INK} strokeWidth={1.9} /><circle cx={x + 2.3} cy={EY - 1.5} r={2.4} fill={INK} /></g>);
    case "happy": return <><path d="M19 31 Q24 23 29 31" {...stroke()} /><path d="M35 31 Q40 23 45 31" {...stroke()} /></>;
    case "closed": return <><path d="M19.5 29 Q24 33.5 28.5 29" {...stroke(2.4)} /><path d="M35.5 29 Q40 33.5 44.5 29" {...stroke(2.4)} /></>;
    case "lid": return both((x) => <path d={`M${x - 4.6} ${EY - 0.8} H${x + 4.6} A4.6 4.6 0 0 1 ${x - 4.6} ${EY - 0.8}Z`} fill={INK} />);
    case "wink": return <><path d="M19 31 Q24 23 29 31" {...stroke()} /><circle cx={RX} cy={EY} r={3.4} fill={INK} /></>;
    case "x": return both((x) => <path d={`M${x - 3.6} ${EY - 3.6} L${x + 3.6} ${EY + 3.6} M${x + 3.6} ${EY - 3.6} L${x - 3.6} ${EY + 3.6}`} {...stroke(2.4)} />);
    case "star": return both((x) => <polygon points={star(x, EY, 6.4)} fill="#ffcf3b" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" className="dl-twinkle" />);
    case "heart": return both((x) => <path d={heart(x, EY, 0.95)} fill="#ff5d83" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" className="dl-pulse" />);
    case "spiral": return both((x) => <path className="dl-spin" d={`M${x} ${EY} m0 -0.8 a1 1 0 0 1 1.6 0.8 a2.4 2.4 0 0 1 -4 1.2 a3.9 3.9 0 0 1 6.4 -2.6 a5.3 5.3 0 0 1 -8.6 4.6`} {...stroke(1.9)} />);
    case "sparkle": return both((x) => <g><circle cx={x} cy={EY} r={5.6} fill={INK} /><circle cx={x - 1.8} cy={EY - 2} r={2.1} fill="#fff" /><circle cx={x + 1.9} cy={EY + 2} r={1.1} fill="#fff" /><circle cx={x + 2.6} cy={EY - 1.2} r={0.7} fill="#fff" /></g>);
    case "teary": return both((x) => <g><circle cx={x} cy={EY + 0.5} r={5.4} fill={INK} /><circle cx={x - 1.8} cy={EY - 1.5} r={2} fill="#fff" /><path d={`M${x - 4.4} ${EY + 3.4} Q${x} ${EY + 6.6} ${x + 4.4} ${EY + 3.4}`} stroke="#8fd0ff" strokeWidth={1.6} fill="none" strokeLinecap="round" /></g>);
    case "flame": return both((x) => <path className="dl-flicker" d={`M${x} ${EY - 5.5} C${x + 5.5} ${EY - 1} ${x + 4.5} ${EY + 4.5} ${x} ${EY + 4.5} C${x - 4.5} ${EY + 4.5} ${x - 5.5} ${EY - 1} ${x} ${EY - 5.5}Z`} fill="#ff9a1f" stroke="#c4300f" strokeWidth={1.4} />);
    case "pinpoint": return both((x) => <circle cx={x} cy={EY} r={1.8} fill={INK} />);
    default: return null;
  }
}

function Brows({ k }: { k?: string }): ReactNode {
  if (k === "angry") return <><path d="M17.5 21.5 L29.5 26" {...stroke(2.8)} /><path d="M46.5 21.5 L34.5 26" {...stroke(2.8)} /></>;
  if (k === "worried") return <><path d="M18 26.5 L29.5 21.5" {...stroke(2.4)} /><path d="M46 26.5 L34.5 21.5" {...stroke(2.4)} /></>;
  if (k === "raised") return <><path d="M18.5 21 Q24 16.5 29.5 21" {...stroke(2.4)} /><path d="M34.5 21 Q40 16.5 45.5 21" {...stroke(2.4)} /></>;
  return null;
}

function Mouth({ k }: { k: string }): ReactNode {
  switch (k) {
    case "smile": return <path d="M26 40 Q32 47 38 40" {...stroke(2.6)} />;
    case "grin": return <path d="M24.5 38.5 Q32 51 39.5 38.5Z" fill="#8c2036" stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />;
    case "open": return <ellipse cx={32} cy={43} rx={3.6} ry={4.6} fill="#8c2036" stroke={INK} strokeWidth={2} />;
    case "bigopen": return <ellipse cx={32} cy={44} rx={5} ry={7} fill="#8c2036" stroke={INK} strokeWidth={2.2} />;
    case "tiny": return <ellipse cx={32} cy={43} rx={2.2} ry={2.8} fill="#8c2036" stroke={INK} strokeWidth={1.8} />;
    case "frown": return <path d="M26 45 Q32 38.5 38 45" {...stroke(2.5)} />;
    case "flat": return <path d="M27 42.5 H37" {...stroke(2.5)} />;
    case "wavy": return <path d="M24 42 q2.7 -3.6 5.3 0 t5.3 0 t5.3 0" {...stroke(2.4)} />;
    case "quiver": return <path d="M26 45 q1.6 -3 3.2 0 t3.2 0 t3.2 0 t3.2 0" {...stroke(2.3)} />;
    case "tongue": return <><path d="M29 42.5 v4.8 a3 3 0 0 0 6 0 v-4.8z" fill="#ff7b9c" stroke={INK} strokeWidth={1.8} strokeLinejoin="round" className="dl-tongue" /><path d="M25 40 Q32 46 39 40" {...stroke(2.6)} /></>;
    case "grit": return <g><rect x={25} y={38.5} width={14} height={7.5} rx={2.4} fill="#fff" stroke={INK} strokeWidth={2.1} /><path d="M29.5 38.8 V45.8 M34.5 38.8 V45.8 M25.4 42.3 H38.6" stroke={INK} strokeWidth={1.2} /></g>;
    case "omega": return <path d="M26.5 40 q2.9 5.4 5.5 0 q2.6 5.4 5.5 0" {...stroke(2.3)} />;
    case "smirk": return <path d="M26 43.5 Q33 44.5 38.5 38.5" {...stroke(2.5)} />;
    case "dip": return <path d="M27 44 Q32 41 37 44" {...stroke(2.4)} />;
    default: return null;
  }
}

/* ------------------------------------------------------------- props (extras) ------------------------------------------------------------- */
const Glove = ({ x, y, r = 5, rot = 0, cls }: { x: number; y: number; r?: number; rot?: number; cls?: string }) => (
  <ellipse cx={x} cy={y} rx={r} ry={r * 0.92} fill="#fff" stroke={INK} strokeWidth={2} transform={`rotate(${rot} ${x} ${y})`} className={cls} />
);
const Drop = ({ x, y, s = 1, fill = "#7cc7ff", cls }: { x: number; y: number; s?: number; fill?: string; cls?: string }) => (
  <path d={`M${x} ${y - 4 * s} C${x + 3.6 * s} ${y} ${x + 3.2 * s} ${y + 3.8 * s} ${x} ${y + 3.8 * s} C${x - 3.2 * s} ${y + 3.8 * s} ${x - 3.6 * s} ${y} ${x} ${y - 4 * s}Z`} fill={fill} stroke="#2a6fb0" strokeWidth={1.1} className={cls} />
);
const Star = ({ x, y, r = 3.4, fill = "#ffd43b", cls, d }: { x: number; y: number; r?: number; fill?: string; cls?: string; d?: string }) => (
  <polygon points={star(x, y, r)} fill={fill} stroke="#a86c00" strokeWidth={0.8} strokeLinejoin="round" className={cls} style={d ? { animationDelay: d } : undefined} />
);
const Puff = ({ x, y, r = 4, cls, fill = "#f4f6fb" }: { x: number; y: number; r?: number; cls?: string; fill?: string }) => (
  <g className={cls}><circle cx={x} cy={y} r={r} fill={fill} stroke="#9aa3b8" strokeWidth={1.1} /><circle cx={x + r * 0.9} cy={y + r * 0.3} r={r * 0.78} fill={fill} stroke="#9aa3b8" strokeWidth={1.1} /><circle cx={x + r * 0.7} cy={y} r={r * 0.7} fill={fill} /></g>
);
const Flame = ({ x, y, s = 1, cls, d }: { x: number; y: number; s?: number; cls?: string; d?: string }) => (
  <g className={cls} style={d ? { animationDelay: d } : undefined}>
    <path d={`M${x} ${y - 11 * s} C${x + 8 * s} ${y - 3 * s} ${x + 7 * s} ${y + 5 * s} ${x} ${y + 5 * s} C${x - 7 * s} ${y + 5 * s} ${x - 8 * s} ${y - 3 * s} ${x} ${y - 11 * s}Z`} fill="#ff7b1c" stroke="#c4300f" strokeWidth={1.2} />
    <path d={`M${x} ${y - 5 * s} C${x + 4 * s} ${y - 1 * s} ${x + 3.4 * s} ${y + 3 * s} ${x} ${y + 3 * s} C${x - 3.4 * s} ${y + 3 * s} ${x - 4 * s} ${y - 1 * s} ${x} ${y - 5 * s}Z`} fill="#ffd43b" />
  </g>
);
const Heart = ({ x, y, s = 0.7, fill = "#ff5d83", cls, d }: { x: number; y: number; s?: number; fill?: string; cls?: string; d?: string }) => (
  <path d={heart(x, y, s)} fill={fill} stroke="#b0204a" strokeWidth={0.9} strokeLinejoin="round" className={cls} style={d ? { animationDelay: d } : undefined} />
);
const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]], 2: [[0.28, 0.28], [0.72, 0.72]], 3: [[0.26, 0.26], [0.5, 0.5], [0.74, 0.74]],
  4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]], 5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.3, 0.24], [0.7, 0.24], [0.3, 0.5], [0.7, 0.5], [0.3, 0.76], [0.7, 0.76]],
};
/** A plain die showing `n` (props, scenes). */
const MiniDie = ({ x, y, s, n, fill = "#fff", pip = INK, stroke: st = INK, rot = 0, cls, d }: { x: number; y: number; s: number; n: number; fill?: string; pip?: string; stroke?: string; rot?: number; cls?: string; d?: string }) => (
  <g transform={`rotate(${rot} ${x + s / 2} ${y + s / 2})`} className={cls} style={d ? { animationDelay: d } : undefined}>
    <rect x={x} y={y} width={s} height={s} rx={s * 0.22} fill={fill} stroke={st} strokeWidth={Math.max(1.3, s * 0.07)} />
    {PIPS[n].map(([px, py], i) => <circle key={i} cx={x + px * s} cy={y + py * s} r={s * 0.085} fill={pip} />)}
  </g>
);

type Ex = () => ReactNode;
const EXTRAS: Record<string, Ex> = {
  blush: () => <><ellipse cx={17} cy={38} rx={4} ry={2.5} fill="#ff9db4" opacity={0.7} /><ellipse cx={47} cy={38} rx={4} ry={2.5} fill="#ff9db4" opacity={0.7} /></>,
  sweat: () => <Drop x={50} y={21} s={1.1} cls="dl-drip" />,
  sweatMany: () => <><Drop x={50} y={20} s={1.1} cls="dl-drip" /><Drop x={13} y={22} s={0.9} cls="dl-drip d2" /><Drop x={47} y={9} s={0.8} cls="dl-drip d3" /></>,
  tears: () => <><path d="M21 34 Q19.5 42 22 49" stroke="#7cc7ff" strokeWidth={2.6} fill="none" strokeLinecap="round" className="dl-stream" /><path d="M43 34 Q44.5 42 42 49" stroke="#7cc7ff" strokeWidth={2.6} fill="none" strokeLinecap="round" className="dl-stream d2" /><Drop x={21} y={52} s={0.9} cls="dl-drip" /><Drop x={43} y={52} s={0.9} cls="dl-drip d2" /></>,
  pray: () => <g className="dl-pray"><Glove x={29} y={52} r={5.6} rot={-24} /><Glove x={35} y={52} r={5.6} rot={24} /></g>,
  twinkles: () => <><Star x={52} y={14} r={4.2} cls="dl-twinkle" /><Star x={11} y={17} r={3} cls="dl-twinkle d2" /><Star x={55} y={34} r={2.4} cls="dl-twinkle d3" fill="#fff3a6" /></>,
  twinkleOne: () => <Star x={51} y={13} r={5} cls="dl-twinkle" />,
  armsUp: () => <g className="dl-armsup"><path d="M12 32 Q4 24 6 12" {...stroke(2.4)} /><path d="M52 32 Q60 24 58 12" {...stroke(2.4)} /><Glove x={6} y={10} r={5} cls="dl-wave" /><Glove x={58} y={10} r={5} cls="dl-wave d2" /></g>,
  confetti: () => <>{[[8, 6, "#ff6b6b"], [20, 3, "#ffd43b"], [44, 4, "#4dabf7"], [56, 8, "#69db7c"], [32, 2, "#f783ac"], [14, 14, "#9775fa"], [52, 18, "#ffa94d"]].map(([x, y, c], i) => <rect key={i} x={x as number} y={y as number} width={3} height={5} rx={0.8} fill={c as string} transform={`rotate(${i * 37} ${x} ${y})`} className={"dl-fall d" + (i % 4)} />)}</>,
  hearts: () => <><Heart x={50} y={13} s={0.9} cls="dl-rise" /><Heart x={13} y={18} s={0.7} cls="dl-rise d2" /><Heart x={56} y={29} s={0.55} cls="dl-rise d3" fill="#ff8fab" /></>,
  waveHand: () => <g className="dl-wavehand"><Glove x={56} y={30} r={5.4} rot={-10} /><path d="M52 40 L55 34" {...stroke(2)} /></g>,
  puff: () => <><Puff x={42} y={47} r={4.4} cls="dl-puff" /><Puff x={50} y={43} r={3.4} cls="dl-puff d2" /></>,
  steam: () => <><Puff x={12} y={8} r={3.8} cls="dl-steam" /><Puff x={46} y={6} r={4.4} cls="dl-steam d2" /><Puff x={26} y={3} r={3} cls="dl-steam d3" /></>,
  thinkBubble: () => <g className="dl-float"><circle cx={50} cy={20} r={1.6} fill="#fff" stroke="#8a93a8" strokeWidth={1} /><circle cx={54} cy={14} r={2.4} fill="#fff" stroke="#8a93a8" strokeWidth={1} /><ellipse cx={55} cy={6} rx={7.5} ry={5.6} fill="#fff" stroke="#8a93a8" strokeWidth={1.3} /><text x={55} y={9.3} textAnchor="middle" fontSize={9} fontWeight={800} fill="#4a5168">?</text></g>,
  chinHand: () => <g className="dl-chin"><Glove x={42} y={50} r={5} rot={20} /></g>,
  hourglass: () => <g className="dl-hourglass"><path d="M46 6 H58 M46 28 H58 M48 6 Q48 17 52 17 Q56 17 56 6 M48 28 Q48 17 52 17 Q56 17 56 28" {...stroke(1.8)} fill="#bfe4ff" /><path d="M50 26 Q52 20 54 26Z" fill="#f2c443" /><path d="M50.4 9 H53.6 L52 14Z" fill="#f2c443" className="dl-sand" /></g>,
  tapFoot: () => <g className="dl-tap"><ellipse cx={22} cy={59} rx={5.2} ry={2.6} fill="#fff" stroke={INK} strokeWidth={1.8} /><ellipse cx={42} cy={59} rx={5.2} ry={2.6} fill="#fff" stroke={INK} strokeWidth={1.8} className="dl-tap2" /></g>,
  stars: () => <><Star x={11} y={14} r={4} cls="dl-twinkle" /><Star x={54} y={12} r={4.6} cls="dl-twinkle d2" /><Star x={55} y={42} r={3} cls="dl-twinkle d3" /><Star x={9} y={44} r={2.6} cls="dl-twinkle" fill="#fff3a6" /></>,
  vHand: () => <g className="dl-vhand"><Glove x={54} y={42} r={5.2} rot={12} /><path d="M52 38 L49.5 28 M56.5 38 L59 28" stroke={INK} strokeWidth={5.2} strokeLinecap="round" /><path d="M52 38 L49.5 28 M56.5 38 L59 28" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" /></g>,
  shockLines: () => <g stroke={INK} strokeWidth={2.2} strokeLinecap="round" className="dl-shock"><path d="M6 8 L12 14 M32 2 V9 M58 8 L52 14 M3 30 H9 M61 30 H55" /></g>,
  orbitStars: () => <g className="dl-orbit"><Star x={32} y={6} r={3.2} /><Star x={13} y={12} r={2.8} /><Star x={51} y={12} r={2.8} /></g>,
  rainCloud: () => <g><g className="dl-cloudbob"><ellipse cx={32} cy={7} rx={17} ry={6.2} fill="#6c768f" stroke="#2f3547" strokeWidth={1.6} /><circle cx={23} cy={5} r={6.2} fill="#6c768f" stroke="#2f3547" strokeWidth={1.6} /><circle cx={36} cy={3} r={7.4} fill="#6c768f" stroke="#2f3547" strokeWidth={1.6} /><ellipse cx={32} cy={8} rx={14} ry={4.6} fill="#6c768f" /></g><path d="M22 13 v5 M32 14 v5 M42 13 v5" stroke="#7cc7ff" strokeWidth={2.2} strokeLinecap="round" className="dl-rain" /><path d="M27 15 v4 M37 16 v4" stroke="#7cc7ff" strokeWidth={2.2} strokeLinecap="round" className="dl-rain d2" /></g>,
  flexArms: () => <g className="dl-flex"><path d="M10 40 Q2 38 4 28 Q8 24 11 28" fill="#fff" stroke={INK} strokeWidth={2} strokeLinejoin="round" /><path d="M54 40 Q62 38 60 28 Q56 24 53 28" fill="#fff" stroke={INK} strokeWidth={2} strokeLinejoin="round" /><Glove x={6} y={25} r={4.6} /><Glove x={58} y={25} r={4.6} /></g>,
  glints: () => <><Star x={7} y={38} r={3} cls="dl-twinkle" fill="#fff" /><Star x={57} y={36} r={3.4} cls="dl-twinkle d2" fill="#fff" /></>,
  siren: () => <g><rect x={24} y={3} width={16} height={7} rx={2.4} fill="#7b8299" stroke={INK} strokeWidth={1.6} /><path d="M26 3 Q26 -3 32 -3 Q38 -3 38 3Z" transform="translate(0 1.5)" fill="#ff4d4d" stroke="#8a1010" strokeWidth={1.5} className="dl-siren" /><path d="M16 4 L11 1 M48 4 L53 1 M14 10 L8 10 M50 10 L56 10" stroke="#ff4d4d" strokeWidth={2.2} strokeLinecap="round" className="dl-siren-rays" /></g>,
  cracks: () => <g stroke={INK} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M32 9 L29 16 L34 20 L30 26" /><path d="M10 40 L16 43 L14 49" /></g>,
  pieces: () => <g>{[[8, 8, -30], [50, 5, 25], [4, 26, -50], [58, 24, 40], [30, 1, 8]].map(([x, y, r], i) => <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}><polygon points="0,0 6,1 3,6" fill="#fff" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" className={"dl-piece d" + (i % 3)} style={{ ["--px" as string]: `${((x as number) - 32) * 0.55}px`, ["--py" as string]: `${((y as number) - 32) * 0.55}px` }} /></g>)}</g>,
  lava: () => <g><path d="M30 10 L27 17 L33 22 L29 29" stroke="#ffd43b" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" className="dl-glow" /><path d="M12 42 L18 45 L15 52" stroke="#ffd43b" strokeWidth={2} fill="none" strokeLinecap="round" className="dl-glow d2" /><circle cx={50} cy={46} r={1.6} fill="#ffd43b" className="dl-rise" /><circle cx={14} cy={53} r={1.3} fill="#ffd43b" className="dl-rise d2" /></g>,
  pulse: () => <g fill="none" stroke="#ff5d83" strokeWidth={2}><rect x={5} y={5} width={54} height={54} rx={15} className="dl-ring" /><rect x={5} y={5} width={54} height={54} rx={15} className="dl-ring d2" /></g>,
  heartMini: () => <g className="dl-beat"><path d={heart(52, 53, 1.1)} fill="#ff4770" stroke="#8a1030" strokeWidth={1.3} strokeLinejoin="round" /></g>,
  medal: () => <g className="dl-medal"><path d="M24 50 L30 60 M40 50 L34 60" stroke="#d63c3c" strokeWidth={5} strokeLinecap="round" /><circle cx={32} cy={55} r={7.4} fill="url(#dl-gold)" stroke="#6b4a07" strokeWidth={1.8} /><polygon points={star(32, 55, 4)} fill="#fff6c6" stroke="#9a6d10" strokeWidth={0.8} /></g>,
  clapHands: () => <g className="dl-clap"><Glove x={26} y={54} r={5} rot={-30} /><Glove x={38} y={54} r={5} rot={30} /></g>,
  fistUp: () => <g className="dl-fist"><path d="M52 40 Q56 30 54 18" {...stroke(2.4)} /><rect x={49.5} y={9} width={10} height={10} rx={4} fill="#fff" stroke={INK} strokeWidth={2} /><path d="M52.8 11 V17 M56.2 11 V17" stroke={INK} strokeWidth={1.1} /></g>,
  auraFire: () => <g><Flame x={9} y={44} s={0.95} cls="dl-flame" /><Flame x={55} y={44} s={0.95} cls="dl-flame d2" /><Flame x={14} y={14} s={0.8} cls="dl-flame d3" /><Flame x={50} y={14} s={0.8} cls="dl-flame" d=".15s" /><Flame x={32} y={5} s={1.05} cls="dl-flame d2" /></g>,
  chevrons: () => <g stroke="#ffd43b" strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" className="dl-rise"><path d="M4 58 L8 53 L12 58" /><path d="M52 58 L56 53 L60 58" /></g>,
  ghostTail: () => <path d="M10 46 Q10 62 18 58 Q22 63 28 58 Q34 63 40 58 Q46 63 50 58 Q58 62 54 46" fill="#eef1ff" stroke="#6d74a8" strokeWidth={2.2} strokeLinejoin="round" className="dl-ghosttail" />,
  wisps: () => <g><circle cx={54} cy={12} r={3} fill="#9ad7ff" opacity={0.85} className="dl-rise" /><circle cx={10} cy={16} r={2.4} fill="#c3b6ff" opacity={0.85} className="dl-rise d2" /><circle cx={56} cy={34} r={1.8} fill="#9ad7ff" opacity={0.8} className="dl-rise d3" /></g>,
  hugArms: () => <g className="dl-hug"><path d="M10 40 Q-2 38 2 52 Q8 58 18 54" fill="none" stroke={INK} strokeWidth={4.6} strokeLinecap="round" /><path d="M54 40 Q66 38 62 52 Q56 58 46 54" fill="none" stroke={INK} strokeWidth={4.6} strokeLinecap="round" /><path d="M10 40 Q-2 38 2 52 Q8 58 18 54" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" /><path d="M54 40 Q66 38 62 52 Q56 58 46 54" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" /></g>,
  halo: () => <ellipse cx={32} cy={5} rx={11} ry={3.4} fill="none" stroke="#ffd43b" strokeWidth={3} className="dl-halo" />,
  wings: () => <g className="dl-wings"><path d="M10 34 Q-4 22 2 8 Q10 14 14 22Z" fill="#fff" stroke="#8a93a8" strokeWidth={1.6} strokeLinejoin="round" /><path d="M54 34 Q68 22 62 8 Q54 14 50 22Z" fill="#fff" stroke="#8a93a8" strokeWidth={1.6} strokeLinejoin="round" /></g>,
  clovers: () => <g><g className="dl-rise" fill="#4cc15d" stroke="#1f7a2c" strokeWidth={0.9}><circle cx={52} cy={46} r={2.4} /><circle cx={56} cy={46} r={2.4} /><circle cx={54} cy={43} r={2.4} /><circle cx={54} cy={49} r={2.4} /></g><g className="dl-rise d2" fill="#4cc15d" stroke="#1f7a2c" strokeWidth={0.9}><circle cx={10} cy={50} r={2} /><circle cx={13.4} cy={50} r={2} /><circle cx={11.7} cy={47.4} r={2} /><circle cx={11.7} cy={52.6} r={2} /></g></g>,
  boltBig: () => <g className="dl-bolt"><path d="M26 -2 L40 -2 L34 16 L46 16 L28 44 L34 24 L24 24Z" transform="translate(37 5) scale(.62)" fill="#ffe14d" stroke="#a37400" strokeWidth={2.6} strokeLinejoin="round" /><path d="M26 -2 L40 -2 L34 16 L46 16 L28 44 L34 24 L24 24Z" transform="translate(-9 12) scale(.5)" fill="#ffe14d" stroke="#a37400" strokeWidth={3} strokeLinejoin="round" /></g>,
  vs: () => <g className="dl-twinkle"><Star x={9} y={10} r={4.2} fill="#fff3a6" /><Star x={56} y={52} r={3.2} fill="#fff3a6" /></g>,
  crown: () => <g className="dl-crown"><path d="M18 14 L20 2 L26 9 L32 -1 L38 9 L44 2 L46 14Z" fill="url(#dl-gold)" stroke="#6b4a07" strokeWidth={1.8} strokeLinejoin="round" /><circle cx={20} cy={2} r={1.7} fill="#ff5d83" /><circle cx={32} cy={-1} r={1.9} fill="#4dabf7" /><circle cx={44} cy={2} r={1.7} fill="#ff5d83" /></g>,
  trophyMini: () => <g className="dl-trophy"><path d="M45 44 H59 V48 Q59 55 52 55 Q45 55 45 48Z" fill="url(#dl-gold)" stroke="#6b4a07" strokeWidth={1.5} /><path d="M52 55 V59 M47 60 H57" stroke="#6b4a07" strokeWidth={2} strokeLinecap="round" /><path d="M45 45 Q41 45 42 49 Q43 52 46 51 M59 45 Q63 45 62 49 Q61 52 58 51" fill="none" stroke="#6b4a07" strokeWidth={1.5} /></g>,
  fireworks: () => <g stroke="#ffd43b" strokeWidth={1.8} strokeLinecap="round" className="dl-burst"><path d="M10 10 v-5 M10 10 l-4 -3 M10 10 l4 -3 M10 10 l-5 1 M10 10 l5 1" /><path d="M55 14 v-5 M55 14 l-4 -3 M55 14 l4 -3 M55 14 l-5 1 M55 14 l5 1" stroke="#ff8fab" /></g>,
};

export type DieSpec = {
  body?: keyof typeof BODIES;
  eyes?: string;
  brows?: "angry" | "worried" | "raised";
  mouth?: string;
  /** Props drawn behind the body (auras, wings, tails). */
  behind?: string[];
  extras?: string[];
  /** Hide the two decorative corner pips (when the face needs the room). */
  noPips?: boolean;
  /** Extra class on the body group (`dl-bob`, `dl-tilt` … see die-art.css). */
  motion?: string;
};
export type SceneId = "yacht_row" | "golden_six" | "yacht_voyage" | "dice_galaxy";

const Defs = () => (
  <defs>
    <linearGradient id="dl-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff0a8" /><stop offset=".45" stopColor="#f2c443" /><stop offset="1" stopColor="#c98f12" /></linearGradient>
    <linearGradient id="dl-royal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8f7cff" /><stop offset="1" stopColor="#3a2fa0" /></linearGradient>
    <radialGradient id="dl-space" cx=".5" cy=".5" r=".6"><stop offset="0" stopColor="#7a5cff" /><stop offset=".55" stopColor="#2a1f6b" /><stop offset="1" stopColor="#0c0a2a" /></radialGradient>
    <linearGradient id="dl-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5ec8ff" /><stop offset="1" stopColor="#1b6fc2" /></linearGradient>
    <linearGradient id="dl-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd9a0" /><stop offset="1" stopColor="#ffb3a3" /></linearGradient>
  </defs>
);

/** Whole-picture scenes of the legendary and mythic emotes that are not a single face. */
function Scene({ id }: { id: SceneId }): ReactNode {
  if (id === "yacht_row")
    return (
      <g>
        <ellipse cx={32} cy={47} rx={28} ry={4} fill="#000" opacity={0.12} />
        {[0, 1, 2, 3, 4].map((i) => (
          <MiniDie key={i} x={3 + i * 11.6} y={20 + (i % 2 ? 3 : 0)} s={10.6} n={6} fill="#fff7d6" pip="#c4300f" cls="dl-rowdie" d={`${i * 0.12}s`} />
        ))}
        <path d="M6 12 L9 16 M32 8 V14 M58 12 L55 16" stroke="#ffd43b" strokeWidth={2.4} strokeLinecap="round" className="dl-burst" />
        <Star x={10} y={8} r={3.4} cls="dl-twinkle" /><Star x={54} y={7} r={4} cls="dl-twinkle d2" /><Star x={32} y={5} r={2.6} cls="dl-twinkle d3" fill="#fff3a6" />
        <rect x={4} y={44} width={56} height={9} rx={4.5} fill="#ffd43b" stroke="#a86c00" strokeWidth={1.6} />
        <text x={32} y={51.4} textAnchor="middle" fontSize={7.4} fontWeight={900} fill="#7a3d00" letterSpacing="0.5">YACHT!</text>
      </g>
    );
  if (id === "golden_six")
    return (
      <g>
        <g className="dl-goldspin">
          <rect x={10} y={10} width={44} height={44} rx={10} fill="url(#dl-gold)" stroke="#6b4a07" strokeWidth={2.6} />
          <rect x={14} y={14} width={36} height={14} rx={6} fill="#fff" opacity={0.28} />
          {PIPS[6].map(([px, py], i) => <circle key={i} cx={10 + px * 44} cy={10 + py * 44} r={4.1} fill="#5a3a02" />)}
          {PIPS[6].map(([px, py], i) => <circle key={"h" + i} cx={10 + px * 44 - 1.2} cy={10 + py * 44 - 1.3} r={1.1} fill="#f2c443" />)}
        </g>
        <path className="dl-shine" d="M14 54 L26 8 L34 8 L22 54Z" fill="#fff" opacity={0.0} />
        <Star x={8} y={10} r={4.4} cls="dl-twinkle" fill="#fff3a6" /><Star x={57} y={8} r={3.6} cls="dl-twinkle d2" fill="#fff3a6" /><Star x={56} y={55} r={4} cls="dl-twinkle d3" fill="#fff3a6" /><Star x={6} y={55} r={2.8} cls="dl-twinkle" fill="#fff3a6" />
      </g>
    );
  if (id === "yacht_voyage")
    return (
      <g>
        <rect x={0} y={0} width={64} height={64} rx={12} fill="url(#dl-sky)" />
        <circle cx={48} cy={20} r={8} fill="#fff1b8" className="dl-sun" /><circle cx={48} cy={20} r={5.6} fill="#ffd54a" />
        <path d="M14 14 q2 -3 4 0 q2 -3 4 0" {...stroke(1.4)} className="dl-bird" /><path d="M27 8 q1.6 -2.4 3.2 0 q1.6 -2.4 3.2 0" {...stroke(1.2)} className="dl-bird d2" />
        <g className="dl-boat">
          <path d="M31 8 V40" stroke="#6b4a2b" strokeWidth={2.2} strokeLinecap="round" />
          <path d="M32 9 Q50 26 50 38 H32Z" fill="#fff" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <path d="M30 14 Q16 26 14 38 H30Z" fill="#fff7e0" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          {[[40, 27], [44, 33], [37, 33]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={1.8} fill="#ff5a5a" />)}
          <circle cx={22} cy={31} r={1.8} fill="#ff5a5a" />
          <path d="M9 40 H55 Q52 50 44 50 H20 Q12 50 9 40Z" fill="#c4392e" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <path d="M12 44 H52" stroke="#fff" strokeWidth={1.6} />
          <polygon points="31,3 38,5.4 31,8" fill="#ffd43b" stroke={INK} strokeWidth={1} />
        </g>
        <path className="dl-wave1" d="M-4 49 q6 -5 12 0 t12 0 t12 0 t12 0 t12 0 t12 0 V64 H-4Z" fill="url(#dl-sea)" stroke="#1b6fc2" strokeWidth={1.2} />
        <path className="dl-wave2" d="M-10 55 q6 -5 12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 V64 H-10Z" fill="#2d86d9" opacity={0.9} />
        <circle cx={12} cy={47} r={1.5} fill="#fff" className="dl-rise" /><circle cx={52} cy={45} r={1.2} fill="#fff" className="dl-rise d2" />
      </g>
    );
  // dice_galaxy
  return (
    <g>
      <circle cx={32} cy={32} r={30} fill="url(#dl-space)" stroke="#0c0a2a" strokeWidth={1.4} />
      <g className="dl-galaxy" fill="none" strokeLinecap="round">
        <path d="M32 32 m0 -4 a4 4 0 0 1 4 4 a9 9 0 0 1 -9 9 a15 15 0 0 1 -15 -15 a21 21 0 0 1 21 -21" stroke="#c8b8ff" strokeWidth={2.2} opacity={0.9} />
        <path d="M32 32 m0 4 a4 4 0 0 1 -4 -4 a9 9 0 0 1 9 -9 a15 15 0 0 1 15 15 a21 21 0 0 1 -21 21" stroke="#8fd2ff" strokeWidth={2.2} opacity={0.9} />
      </g>
      <g className="dl-orbitdice"><MiniDie x={8} y={36} s={10} n={5} fill="#fff" rot={-15} /><MiniDie x={46} y={14} s={9} n={6} fill="#ffe9f1" pip="#c4306a" rot={20} /><MiniDie x={40} y={44} s={8} n={3} fill="#e8f7ff" pip="#1b6fc2" rot={-8} /></g>
      <circle cx={32} cy={32} r={4.2} fill="#fff6c6" className="dl-pulse" />
      {[[14, 14], [52, 10], [56, 42], [12, 54], [26, 6]].map(([x, y], i) => <Star key={i} x={x} y={y} r={2 + (i % 3) * 0.6} cls={"dl-twinkle d" + (i % 4)} fill="#fff6c6" />)}
    </g>
  );
}

export function DieArt({ spec, scene, className }: { spec?: DieSpec; scene?: SceneId; className?: string }) {
  const s = spec ?? {};
  const pal = BODIES[s.body ?? "white"];
  return (
    <svg className={"dl" + (className ? " " + className : "")} viewBox="0 0 64 64" width="1.2em" height="1.2em" aria-hidden="true" focusable="false" overflow="visible">
      <Defs />
      {scene ? (
        <Scene id={scene} />
      ) : (
        <>
          {s.behind?.map((k) => <g key={k}>{EXTRAS[k]?.()}</g>)}
          <g className={s.motion}>
            <rect x={9} y={9} width={46} height={46} rx={11} fill={pal.fill} stroke={pal.stroke} strokeWidth={2.8} />
            <path d="M14 14 Q32 7 50 14" stroke="#fff" strokeOpacity={0.5} strokeWidth={2.4} fill="none" strokeLinecap="round" />
            {!s.noPips && <><circle cx={15.5} cy={49} r={1.9} fill={pal.pip} /><circle cx={48.5} cy={49} r={1.9} fill={pal.pip} /></>}
            <Eyes k={s.eyes ?? "dot"} />
            <Brows k={s.brows} />
            <Mouth k={s.mouth ?? "smile"} />
          </g>
          {s.extras?.map((k) => <g key={k}>{EXTRAS[k]?.()}</g>)}
        </>
      )}
    </svg>
  );
}
export const knownExtras = (): string[] => Object.keys(EXTRAS);
