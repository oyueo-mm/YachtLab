import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { termText, type Term } from "./glossary";
import "./edu.css";
import { tr } from "../../i18n/tm";

/**
 * REVIEW-2 §8 용어 도움말 (REV-EDU, D-294). 지표 이름 옆의 작은 ? 버튼.
 * - 마우스(정밀 포인터): 올리면 보이고, 누르면 고정된다. 내리면(고정 안 했을 때) 닫힌다.
 * - 터치·키보드: 누르면 열고 다시 누르면 닫는다. Esc·바깥 누르기로 닫는다.
 * - 설명 창은 화면 밖으로 나가지 않게 아래/위·좌우를 맞춘다. 페이지를 막지 않는다.
 * 버튼의 접근 가능한 이름은 "<용어> 도움말", 열린 설명은 aria-describedby로 이어진다.
 */
export function TermHelp({ term, solo, className = "" }: { term: Term; solo: boolean; className?: string }) {
  const { title, body } = termText(term, solo);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<false | "hover" | "pinned">(false);
  const [place, setPlace] = useState<{ left: number; top: number; width: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const b = button.current?.getBoundingClientRect();
      if (!b) return;
      const vw = document.documentElement.clientWidth || window.innerWidth, vh = window.innerHeight;
      const width = Math.min(300, vw - 16);
      const h = pop.current?.offsetHeight ?? 120;
      const left = Math.min(vw - width - 8, Math.max(8, b.left + b.width / 2 - width / 2));
      const below = b.bottom + 6;
      const top = below + h + 8 <= vh ? below : Math.max(8, b.top - 6 - h);
      // never past the bottom edge (a very tall bubble scrolls inside itself: max-height in edu.css)
      setPlace({ left, top: Math.max(8, Math.min(top, vh - h - 8)), width });
    };
    update();
    // The first pass measures before the bubble has its final width; measure again once it is laid out
    // and whenever its size changes (text wrap, font load).
    const frame = window.requestAnimationFrame(update);
    const watch = typeof ResizeObserver === "function" && pop.current ? new ResizeObserver(update) : null;
    if (watch && pop.current) watch.observe(pop.current);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(frame);
      watch?.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Esc closes the help first; the review dialog stays open.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      button.current?.focus({ preventScroll: true });
    };
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!button.current?.contains(t) && !pop.current?.contains(t)) setOpen(false);
    };
    window.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [open]);

  const fine = () => typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches;
  return <span className={"term-help " + className} onMouseLeave={() => { if (open === "hover") setOpen(false); }}>
    <button ref={button} type="button" className="term-help-button" aria-label={tr("{title} 도움말", { title })} aria-expanded={!!open}
      aria-describedby={open ? id : undefined} data-term={term}
      onMouseEnter={() => { if (!open && fine()) setOpen("hover"); }}
      onClick={(e) => { e.stopPropagation(); setOpen(open === "pinned" ? false : "pinned"); }}>?</button>
    {open && <div ref={pop} id={id} role="tooltip" className="term-help-pop" data-term={term}
      style={place ? { left: place.left, top: place.top, width: place.width } : { visibility: "hidden", width: Math.min(300, window.innerWidth - 16) }}>
      <strong>{title}</strong>
      {body.map((p, i) => <p key={i}>{p}</p>)}
    </div>}
  </span>;
}
