import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp } from "lucide-react";
import { categories, names, score, type Category } from "./engine";
import { DieIcon } from "./Dice";
import { categoryGuideText as gt } from "./i18n/category-guide";
import { trackFeature } from "./analytics/play-stats";
import { STAT_FEATURES } from "./analytics/play-stats-contract";
import { tr } from "./i18n/tm";
import { live } from "./i18n/live";
import { designOn } from "./design/variant";
import { calc, highlighted } from "./play/rules-lesson";


export type HelpTopic = Category | "bonus";

type Entry = { title: string; text: string; example?: number[]; note?: string };
/** Short rule explanations. Example points are computed by the real engine (`score`), never typed by hand. */
export const helpEntries: Record<HelpTopic, Entry> = live(() => ({
  aces: { title: names.aces, text: tr("1이 나온 주사위의 눈을 모두 더해요."), example: [1, 1, 3, 1, 5] },
  deuces: { title: names.deuces, text: tr("2가 나온 주사위의 눈을 모두 더해요."), example: [2, 2, 2, 5, 6] },
  threes: { title: names.threes, text: tr("3이 나온 주사위의 눈을 모두 더해요."), example: [3, 3, 1, 3, 6] },
  fours: { title: names.fours, text: tr("4가 나온 주사위의 눈을 모두 더해요."), example: [4, 4, 4, 4, 2] },
  fives: { title: names.fives, text: tr("5가 나온 주사위의 눈을 모두 더해요."), example: [5, 5, 1, 2, 3] },
  sixes: { title: names.sixes, text: tr("6이 나온 주사위의 눈을 모두 더해요."), example: [6, 6, 6, 2, 1] },
  choice: { title: names.choice, text: tr("조건 없이 주사위 5개의 합계를 기록해요."), example: [6, 5, 4, 3, 6] },
  four: { title: names.four, text: tr("같은 눈이 4개 이상이면 주사위 5개의 합계, 아니면 0점이에요."), example: [5, 5, 5, 5, 2] },
  full: { title: names.full, text: tr("같은 눈 3개 + 같은 눈 2개면 주사위 5개의 합계, 아니면 0점이에요."), example: [3, 3, 3, 6, 6], note: tr("다섯 개가 모두 같은 눈은 풀 하우스가 아니에요.") },
  small: { title: names.small, text: tr("연속된 눈 4개(1-2-3-4, 2-3-4-5, 3-4-5-6)가 있으면 15점이에요."), example: [1, 2, 3, 4, 6] },
  large: { title: names.large, text: tr("연속된 눈 5개(1-2-3-4-5, 2-3-4-5-6)면 30점이에요."), example: [2, 3, 4, 5, 6] },
  yacht: { title: names.yacht, text: tr("주사위 5개가 모두 같은 눈이면 50점이에요."), example: [4, 4, 4, 4, 4] },
  bonus: {
    title: tr("상단 보너스"),
    text: tr("에이스~헥사(상단 6칸) 합계가 63점 이상이면 35점을 더 받아요."),
    note: tr("예: 각 눈을 3개씩 기록하면 3+6+9+12+15+18 = 63점으로 딱 달성해요."),
  },
}));

const HOVER_DELAY = 500;

/**
 * Info button + tooltip for a score category. Works the same in every score sheet:
 * - mouse: hover the category name/icon (`.category-cell`) for ~500 ms; the (?) is not shown on fine pointers
 *   (it stays in the tab order and appears on keyboard focus)
 * - touch: tap the (?) button; tap outside to close
 * - keyboard: focus the (?) button; Esc closes
 * The tooltip is placed in the nearest open <dialog> (top layer) or <body>, and is clamped to the viewport.
 */
export function CategoryHelp({ topic }: { topic: HelpTopic }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const id = useId();
  const entry = helpEntries[topic];
  useEffect(() => {
    const name = `help.${topic}`;
    if (open && (STAT_FEATURES as readonly string[]).includes(name)) trackFeature(name as (typeof STAT_FEATURES)[number]);
  }, [open, topic]);

  // Hover anywhere on the owning cell/row, mouse only.
  useEffect(() => {
    const host = button.current?.closest(".category-cell") ?? button.current?.parentElement;
    if (!host) return;
    const enter = (e: Event) => {
      if ((e as PointerEvent).pointerType !== "mouse") return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setOpen(true), HOVER_DELAY);
    };
    const leave = (e: Event) => {
      if ((e as PointerEvent).pointerType !== "mouse") return;
      window.clearTimeout(timer.current);
      if (document.activeElement !== button.current) setOpen(false);
    };
    host.addEventListener("pointerenter", enter);
    host.addEventListener("pointerleave", leave);
    return () => {
      host.removeEventListener("pointerenter", enter);
      host.removeEventListener("pointerleave", leave);
      window.clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation(); // do not also close a surrounding dialog
        setOpen(false);
      }
    };
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!button.current?.contains(t) && !tip.current?.contains(t)) setOpen(false);
    };
    const away = () => setOpen(false);
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", away);
    window.addEventListener("scroll", away, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", away);
      window.removeEventListener("scroll", away, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    const t = tip.current, b = button.current;
    if (!open || !t || !b) return;
    const anchor = (b.closest(".category-cell") ?? b).getBoundingClientRect();
    const box = t.getBoundingClientRect();
    const margin = 8;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    let left = Math.min(Math.max(margin, anchor.left), vw - box.width - margin);
    left = Math.max(margin, left);
    const above = anchor.top - box.height - 8;
    const below = anchor.bottom + 8;
    const top = above >= margin && (below + box.height > vh - margin || anchor.top > vh / 2) ? above : Math.min(below, Math.max(margin, vh - box.height - margin));
    t.style.left = `${Math.round(left)}px`;
    t.style.top = `${Math.round(top)}px`;
    t.dataset.placement = top === above ? "top" : "bottom";
  }, [open]);

  const points = entry.example ? score(entry.example, topic as Category) : null;
  const container = open ? (button.current?.closest("dialog") ?? document.body) : null;
  return (
    <>
      <button
        ref={button}
        type="button"
        className="category-help"
        aria-label={tr("{title} 설명", { title: entry.title })}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) setOpen(true);
        }}
        onBlur={() => setOpen(false)}
      >
        <CircleHelp size={13} aria-hidden="true" />
      </button>
      {open &&
        container &&
        createPortal(
          <div ref={tip} id={id} role="tooltip" className="category-tooltip" data-topic={topic}>
            <strong>{entry.title}</strong>
            <p>{entry.text}</p>
            {entry.example && (
              <div className="category-tooltip-example">
                <span className="category-tooltip-dice" aria-label={tr("예시 주사위 {p0}", { p0: entry.example.join(", ") })}>
                  {entry.example.map((v, i) => (
                    <DieIcon key={i} value={v} aria-hidden="true" />
                  ))}
                </span>
                <span>
                  → <b>{points}{tr("점")}</b>
                </span>
              </div>
            )}
            {entry.note && <small>{entry.note}</small>}
          </div>,
          container,
        )}
    </>
  );
}

const guideOrder: HelpTopic[] = [...categories, "bonus"];
const UPPER_TOPICS: HelpTopic[] = [...categories.slice(0, 6), "bonus"];
const LOWER_TOPICS: HelpTopic[] = categories.slice(6);

/**
 * 족보 목록 도움말: one button that lists every category (condition, example dice, example score) at once.
 * It lives in the score sheet header, so it is reachable where the per-row (?) is hidden (narrow/compact sheets)
 * and never touches the scoring controls. Opening or closing it changes no game state.
 */
export function CategoryGuide() {
  const bDesign = designOn("table");
  const [tab, setTab] = useState<"upper" | "lower">("upper");
  const [jump, setJump] = useState<HelpTopic | null>(null);
  const [needsJump, setNeedsJump] = useState(false);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    trackFeature("help.guide");
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }
    };
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!button.current?.contains(t) && !panel.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    const p = panel.current, b = button.current;
    if (!open || !p || !b) return;
    const a = b.getBoundingClientRect();
    const margin = 8;
    const vw = document.documentElement.clientWidth;
    const width = Math.min(340, vw - margin * 2);
    p.style.width = `${width}px`;
    p.style.left = `${Math.round(Math.min(Math.max(margin, a.left), vw - width - margin))}px`;
    p.style.top = `${Math.round(Math.min(a.bottom + 6, Math.max(margin, window.innerHeight - 160)))}px`;
    p.style.maxHeight = `${Math.max(160, window.innerHeight - parseInt(p.style.top, 10) - margin)}px`;
    p.querySelector<HTMLElement>("button, [tabindex]")?.focus({ preventScroll: true });
  }, [open]);

  // B: the jump chips only appear when the list is longer than the panel (otherwise they would just repeat the visible names).
  useLayoutEffect(() => {
    const p = panel.current;
    if (!open || !bDesign || !p) return;
    const chips = p.querySelector<HTMLElement>(".category-guide-jump");
    const chipsH = chips && chips.offsetParent !== null ? chips.offsetHeight + 6 : 0;
    const available = parseInt(p.style.maxHeight || "0", 10) || p.clientHeight;
    setNeedsJump(p.scrollHeight - chipsH > available + 1);
  }, [open, bDesign, tab]);

  const container = open ? (button.current?.closest("dialog") ?? document.body) : null;
  return (
    <>
      <button
        ref={button}
        type="button"
        className="category-guide-btn"
        aria-label={gt.buttonLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <CircleHelp size={14} aria-hidden="true" />
        <span>{gt.button}</span>
      </button>
      {open &&
        container &&
        createPortal(
          <div ref={panel} id={id} role="dialog" aria-label={gt.panel} className="category-guide" data-b={bDesign || undefined}>
            <div className="category-guide-head">
              <strong>{gt.panel}</strong>
              <button type="button" className="category-guide-close" aria-label={gt.close} onClick={() => setOpen(false)}>{gt.close}</button>
            </div>
            {bDesign && (
              <div className="category-guide-nav">
                <div className="category-guide-tabs" role="tablist" aria-label={gt.panel}>
                  {(["upper", "lower"] as const).map((t) => (
                    <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setJump(null); panel.current?.scrollTo({ top: 0 }); }}>{t === "upper" ? tr("상단") : tr("하단")}</button>
                  ))}
                </div>
                <div className="category-guide-jump" hidden={!needsJump}>
                  {(tab === "upper" ? UPPER_TOPICS : LOWER_TOPICS).map((topic) => (
                    <button key={topic} type="button" aria-pressed={jump === topic} aria-label={topic === "bonus" ? tr("상단 보너스") : undefined} onClick={() => { setJump(topic); document.getElementById(`${id}-${topic}`)?.scrollIntoView({ block: "start", behavior: "auto" }); }}>{topic === "bonus" ? "63" : names[topic as Category]}</button>
                  ))}
                </div>
              </div>
            )}
            <ul>
              {(bDesign ? (tab === "upper" ? UPPER_TOPICS : LOWER_TOPICS) : guideOrder).map((topic) => {
                const entry = helpEntries[topic];
                return (
                  <li key={topic} id={`${id}-${topic}`} data-upper={bDesign && tab === "upper" && topic !== "bonus" || undefined} data-jump={jump === topic || undefined}>
                    <div>
                      <strong>{entry.title}</strong>
                      <p>{entry.text}</p>
                    </div>
                    {entry.example && (bDesign ? (
                      <div className="category-tooltip-example category-guide-lined">
                        <span className="category-tooltip-dice" aria-label={gt.exampleDice(entry.example)}>
                          {entry.example.map((v, i) => <span key={i} className="category-guide-die" data-dim={!highlighted(entry.example!, topic as Category).includes(i) || undefined}><DieIcon value={v} aria-hidden="true" /></span>)}
                        </span>
                        <b className="category-guide-calc">{calc(entry.example, topic as Category)}</b>
                      </div>
                    ) : (
                      <div className="category-tooltip-example">
                        <span className="category-tooltip-dice" aria-label={gt.exampleDice(entry.example)}>
                          {entry.example.map((v, i) => <DieIcon key={i} value={v} aria-hidden="true" />)}
                        </span>
                        <span>→ <b>{gt.points(score(entry.example, topic as Category))}</b></span>
                      </div>
                    ))}
                  </li>
                );
              })}
            </ul>
          </div>,
          container,
        )}
    </>
  );
}
