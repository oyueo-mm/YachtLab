import { useEffect, useState, type CSSProperties } from "react";
import { itemById, lookAt } from "../../economy/live/catalog";
import { ChatMessage } from "../../play/ChatMessage";
import { SOCIAL_ITEMS } from "../../social/catalog";

const FILES = import.meta.glob<string>("./assets/bubble/*.webp", { query: "?url", import: "default", eager: true });
/** Speech bubbles as rendered frames (scripts/art3d/bubble): the corners keep their size, only the plain band between them follows the text. Themes with levels have one frame per level: bare, one ornament, both corners filled. */
export const BUBBLE_NEXT = ["mint", "sky", "lemon", "lavender", "peach", "cloud", "check", "dots", "frost", "neon", "sunset", "gold", "christmas", "aurora", "holo"];
const TILED = new Set(["holo", "check", "dots", "christmas"]);
const lines = () => { const c = SOCIAL_ITEMS.filter((i) => i.kind === "chat" && !i.discontinued).sort((a, b) => a.text.length - b.text.length); return [c[0], c[c.length >> 1], c[c.length - 1]]; };
const LINES = lines();
const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function BubbleLab() {
  const [lv, setLv] = useState(3), [turn, setTurn] = useState(0);
  useEffect(() => { if (still()) return; const t = setInterval(() => { if (!document.hidden) setTurn((n) => n + 1); }, 4300); return () => clearInterval(t); }, []);
  return (
    <>
      <div className="row chips" role="group" aria-label="강화 단계">{[1, 2, 3].map((n) => <button key={n} type="button" aria-pressed={lv === n} data-blevel={n} onClick={() => setLv(n)}>Lv.{n}</button>)}</div>
      <div className="gfxm-bubbles" data-testid="gfxm-bubbles">
        {BUBBLE_NEXT.map((id) => {
          const it = itemById("bubble." + id)!, level = Math.min(lv, it.maxLevel);
          const art = { "--bub": `url(${FILES[`./assets/bubble/${id}-${level}.webp`] ?? FILES[`./assets/bubble/${id}.webp`]})`, "--bub-fit": TILED.has(id) ? "round" : "stretch" } as CSSProperties;
          return <figure key={id}><figcaption>{it.name}{it.maxLevel > 1 ? <small> Lv.{level}</small> : null}</figcaption>
            <div><small>현재</small><span key={turn}>{LINES.map((c) => <ChatMessage key={c.id} item={c} bubbleCss={lookAt(it, level).css ?? ""} effects={!still()} staticMode={still()} />)}</span></div>
            <div><small>후보</small><span key={turn} style={art}>{LINES.map((c) => <ChatMessage key={c.id} item={c} bubbleCss={`bubnext bubnext-${id} bubnext-lv${level}`} effects={!still()} staticMode={still()} />)}</span></div>
          </figure>;
        })}
      </div>
    </>
  );
}
