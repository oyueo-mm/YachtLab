import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { RotateCcw, X } from "lucide-react";
import { ITEMS, isOnSale } from "../economy/live/catalog";
import { VIEWS, sideUrl, type DesignView, type Side } from "./design-views";
import { THEMES } from "./nextgfx/artpack-diag";
import { committedPacks } from "./nextgfx/artpack-loader";
import RECOMMENDED from "../../art-pipeline/recommendations.json";
import "./design-lab.css";

/**
 * DESIGN-REVIEW-1: one page to compare and play the live design (A) and the final B of every screen, with the dropped redesign (C) for reference, and the
 * art candidates of every board theme. Each side is the real screen in an isolated same-origin frame (src/design/frame.ts: own storage, no
 * server). Choosing here changes nothing for players.
 */
const SIDES: { id: Side; name: string }[] = [{ id: "a", name: "A 운영" }, { id: "b", name: "최종 B안" }, { id: "c", name: "C안 (참고)" }];
const SIZES = [
  { id: "phone", name: "세로 휴대폰", w: 390, h: 844 },
  { id: "land", name: "가로 휴대폰", w: 844, h: 390 },
  { id: "pc", name: "데스크톱", w: 1366, h: 768 },
  { id: "fit", name: "이 기기 화면", w: 0, h: 0 },
] as const;
type Size = (typeof SIZES)[number];
type Frame = { id: string; name: string; url: string };

const table = VIEWS.find((v) => v.id === "table")!;
const boards = ITEMS.filter((i) => i.category === "board" && isOnSale(i));
const dice = ITEMS.filter((i) => i.category === "dice" && isOnSale(i));
const GROUPS = [...new Set(VIEWS.map((v) => v.group))];
const themes = THEMES.map((t) => ({ ...t, packs: committedPacks(t.key).sort((a, b) => a.id.localeCompare(b.id)) })).filter((t) => t.packs.length > 0);
/** The art review's pick for a theme (art-pipeline/recommendations.json). An opinion shown next to the candidates, not a choice. */
const adviceOf = (key: string | null) => RECOMMENDED.themes.find((t) => t.theme === key);
const short = (label: string) => label.replace(/^r\d+-/, "");
const isPhone = () => matchMedia("(max-width: 760px), (max-height: 520px)").matches;

export default function DesignLab() {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="디자인 비교" className="design-lab">
      <h2>디자인 비교 <small>(현재 운영 · 최종 B안, 11개 보드판 테마 후보)</small></h2>
      <button type="button" className="primary" onClick={() => setOpen(true)}>비교 화면 열기</button>
      {open && <Compare onClose={() => setOpen(false)} />}
    </section>
  );
}

function Compare({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<DesignView>(VIEWS[0]);
  const [theme, setTheme] = useState<string | null>(null);
  const [look, setLook] = useState<Side>("a");
  const [size, setSize] = useState<Size>(() => SIZES[isPhone() ? 3 : 0]);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set(["c"]));
  const [one, setOne] = useState("b");
  const [board, setBoard] = useState("");
  const [die, setDie] = useState("");
  const [run, setRun] = useState(0);
  useEffect(() => { dialog.current?.showModal(); }, []);

  const frames: Frame[] = useMemo(() => {
    const at = themes.find((t) => t.key === theme);
    if (at) {
      const wear = { board: at.board, dice: die };
      return [
        { id: "now", name: "운영 보드판", url: sideUrl(location.pathname, table, look, { ...wear, slot: "1" })! },
        ...at.packs.map((p, n) => ({ id: p.id, name: `후보 ${short(p.label)}${p.label === adviceOf(at.key)?.pick ? " · 추천" : ""}`, url: sideUrl(location.pathname, table, look, { ...wear, pack: p.id, slot: String(n + 2) })! })),
      ];
    }
    const wear = view.id === "table" ? { board, dice: die } : {};
    return SIDES.flatMap((s, n) => { const url = sideUrl(location.pathname, view, s.id, { ...wear, slot: String(n + 1) }); return url ? [{ id: s.id, name: s.name, url }] : []; });
  }, [view, theme, look, board, die]);
  const single = size.id === "fit";
  const shown = single ? [frames.find((f) => f.id === one) ?? frames[0]] : frames.filter((f) => !hidden.has(f.id));
  const title = theme ? themes.find((t) => t.key === theme)!.name : view.name;
  const advice = adviceOf(theme);
  const toggle = (id: string) => setHidden((h) => { const n = new Set(h); if (!n.delete(id) && frames.filter((f) => !h.has(f.id)).length > 1) n.add(id); return n; });

  return (
    <dialog ref={dialog} className="design-compare" aria-label="디자인 비교 화면" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header className="dc-bar">
        <select aria-label="비교할 화면" value={theme ? `theme:${theme}` : view.id} onChange={(e) => {
          const v = e.target.value;
          if (v.startsWith("theme:")) setTheme(v.slice(6));
          else { setTheme(null); setView(VIEWS.find((x) => x.id === v)!); }
        }}>
          {GROUPS.map((g) => <optgroup key={g} label={g}>{VIEWS.filter((v) => v.group === g).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>)}
          <optgroup label="보드판 테마">{themes.map((t) => <option key={t.key} value={`theme:${t.key}`}>{t.name}</option>)}</optgroup>
        </select>
        <div className="dc-seg" role="group" aria-label="보여 줄 안">
          {frames.map((f) => <button key={f.id} type="button" aria-pressed={single ? shown[0].id === f.id : !hidden.has(f.id)} onClick={() => (single ? setOne(f.id) : toggle(f.id))}>{f.name}</button>)}
        </div>
        <div className="dc-seg dc-sizes" role="group" aria-label="화면 크기">
          {SIZES.map((s) => <button key={s.id} type="button" aria-pressed={size === s} onClick={() => setSize(s)}>{s.name}</button>)}
        </div>
        {(theme || view.id === "table") && <div className="dc-wear">
          {theme ? <Pick label="게임 화면 디자인" value={look} onChange={(v) => setLook(v as Side)} options={SIDES.map((s) => [s.id, s.name])} /> : <Pick label="보드판" value={board} onChange={setBoard} options={[["", "기본 보드판"], ...boards.map((b) => [b.id, b.name] as [string, string])]} />}
          <Pick label="주사위" value={die} onChange={setDie} options={[["", "기본 주사위"], ...dice.map((d) => [d.id, d.name] as [string, string])]} />
        </div>}
        <button type="button" className="dc-again" aria-label="처음부터 다시" title="처음부터 다시" onClick={() => setRun((n) => n + 1)}><RotateCcw size={18} aria-hidden="true" /></button>
        <button type="button" className="dc-close" aria-label="비교 닫기" onClick={onClose}><X size={22} aria-hidden="true" /></button>
        {advice && <p className="dc-advice"><b>{advice.pick ? `추천 후보 ${short(advice.pick)}${advice.level === "조건부" ? " (보완 필요)" : ""}` : "추천 후보 없음"}</b> {advice.reason}</p>}
      </header>
      <div className="dc-stage" data-size={size.id} data-many={shown.length > 1 || undefined} style={{ "--w": size.w, "--h": size.h, "--n": shown.length } as CSSProperties}>
        {shown.map((f) => (
          <figure key={f.id}>
            {!single && <figcaption>{f.name}</figcaption>}
            <div className="dc-frame"><iframe key={`${f.url}-${run}`} title={`${title} ${f.name}`} src={f.url} /></div>
          </figure>
        ))}
      </div>
    </dialog>
  );
}

function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: (readonly [string, string])[] }) {
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>;
}
