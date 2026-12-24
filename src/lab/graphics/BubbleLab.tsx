import { useEffect, useState } from "react";
import { ITEMS, lookAt } from "../../economy/live/catalog";
import { ChatMessage } from "../../play/ChatMessage";
import { SOCIAL_ITEMS } from "../../social/catalog";

const lines = () => { const c = SOCIAL_ITEMS.filter((i) => i.kind === "chat" && !i.discontinued).sort((a, b) => a.text.length - b.text.length); return [c[0], c[c.length >> 1], c[c.length - 1]]; };
const LINES = lines();
const BUBBLES = ITEMS.filter((i) => i.category === "bubble" && i.id !== "bubble.basic" && !i.retired);
const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function BubbleLab() {
  const [lv, setLv] = useState(3), [turn, setTurn] = useState(0);
  useEffect(() => { if (still()) return; const t = setInterval(() => { if (!document.hidden) setTurn((n) => n + 1); }, 4300); return () => clearInterval(t); }, []);
  return (
    <>
      <div className="row chips" role="group" aria-label="강화 단계">{[1, 2, 3].map((n) => <button key={n} type="button" aria-pressed={lv === n} data-blevel={n} onClick={() => setLv(n)}>Lv.{n}</button>)}</div>
      <div className="gfxm-bubbles" data-testid="gfxm-bubbles">
        {BUBBLES.map((it) => {
          const level = Math.min(lv, it.maxLevel);
          return <figure key={it.id}><figcaption>{it.name}{it.maxLevel > 1 ? <small> Lv.{level}</small> : null}</figcaption>
            <div><span key={turn}>{LINES.map((c) => <ChatMessage key={c.id} item={c} bubbleCss={lookAt(it, level).css ?? ""} effects={!still()} staticMode={still()} />)}</span></div>
          </figure>;
        })}
      </div>
    </>
  );
}
