import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Download, Pause, Play, SkipBack, SkipForward, Trash2, Upload, X } from "lucide-react";
import { bonus13, categories13, total13, upper13, yahtzeeBonus13, type Category13 } from "./rules/yahtzee13";
import { downloadReplay13, parseReplay13, seek13, validateReplay13, type Replay13 } from "./rules/replay13";
import { deleteReplay13, listReplays13 } from "./rules/replay13-storage";
import { tr } from "./i18n/tm";

const labelsOf = (): Record<Category13, string> => ({
  aces: tr("에이스 (1)"), deuces: tr("듀스 (2)"), threes: tr("트리플 (3)"), fours: tr("쿼드 (4)"), fives: tr("펜타 (5)"), sixes: tr("헥사 (6)"),
  three: tr("쓰리 오브 어 카인드"), four: tr("포 오브 어 카인드"), full: tr("풀 하우스 (25)"), small: tr("스몰 스트레이트 (30)"),
  large: tr("라지 스트레이트 (40)"), yahtzee: tr("야추 (50)"), chance: tr("찬스"),
});

/** 13칸(YachtLab-13-v1) 기보 복기: 행동 단위로 앞뒤로 움직이며 주사위와 점수판을 본다. 12칸 기보 보기와 별개다. */
export default function Replay13Viewer({ replay, onClose }: { replay: Replay13; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState(() => validateReplay13(replay));
  const [index, setIndex] = useState(view.actions.length);
  const [playing, setPlaying] = useState(false);
  const [saved, setSaved] = useState<Replay13[]>([]);
  const [error, setError] = useState("");
  const state = useMemo(() => seek13(view, index), [view, index]);
  const names = view.metadata.players;
  const nameOf = labelsOf();
  const last = view.actions[index - 1];
  const actor = index > 0 ? seek13(view, index - 1).player : 0; // who made the last action (the state already shows the next seat)
  const go = (n: number) => { setPlaying(false); setIndex(Math.min(view.actions.length, Math.max(0, n))); };
  useEffect(() => {
    const prior = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => { dialog.current?.close(); prior?.focus(); };
  }, []);
  useEffect(() => {
    if (!playing || document.hidden) return;
    if (index >= view.actions.length) { setPlaying(false); return; }
    const timer = window.setTimeout(() => setIndex((i) => Math.min(view.actions.length, i + 1)), 350);
    return () => window.clearTimeout(timer);
  }, [playing, index, view]);
  const open = (r: Replay13) => { setView(validateReplay13(r)); setIndex(0); setPlaying(false); setError(""); };
  const guard = async (fn: () => Promise<void>) => { setError(""); try { await fn(); } catch { setError(tr("기보를 열 수 없어요.")); } };
  const what = !last ? tr("경기 시작")
    : last.type === "roll" ? state.rolls + tr("번째 굴림")
    : last.type === "hold" ? last.ids.length + tr("개 주사위 고정")
    : last.type === "order" ? tr("주사위 순서 변경")
    : nameOf[last.category] + tr(" 기록");
  const top = state.done ? Math.max(...state.cards.map(total13)) : 0;
  return (
    <dialog ref={dialog} className="replay-modal multi-replay-modal g13-replay" aria-label={tr("13칸 기보")} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="replay-heading">
        <h2>{tr("13칸 기보 ·")} {names.length}{tr("인전")}</h2>
        <button className="icon-button" aria-label={tr("기보 닫기")} onClick={onClose}><X size={19} /></button>
      </div>
      <div className="multi-replay-actions">
        <button className="secondary" onClick={() => { try { downloadReplay13(view); setError(""); } catch { setError(tr("기보를 내보낼 수 없어요.")); } }}><Download size={15} /> {tr("JSON 내보내기")}</button>
        <label className="secondary multi-import"><Upload size={15} /> {tr("JSON 불러오기")}
          <input type="file" accept=".json,application/json" aria-label={tr("기보 JSON 불러오기")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void guard(async () => open(parseReplay13(await f.text()))); }} />
        </label>
        <button className="text-button" onClick={() => void guard(async () => setSaved(await listReplays13()))}>{tr("저장된 기보")}</button>
      </div>
      {saved.length > 0 && (
        <div className="multi-saved-list">
          {saved.map((r) => (
            <div key={r.metadata.id} className="multi-saved-row">
              <span>{r.metadata.name} · {r.metadata.players.length}{tr("명")}</span>
              <button className="text-button" onClick={() => open(r)}>{tr("열기")}</button>
              <button className="text-button" onClick={() => void guard(async () => { await deleteReplay13(r.metadata.id); setSaved(await listReplays13()); })}><Trash2 size={13} /> {tr("삭제")}</button>
            </div>
          ))}
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="replay-position">
        {state.round}{tr("라운드 ·")} {names[actor]} · {what}
        <span>{index} / {view.actions.length}{tr("수")}</span>
      </div>
      <div className="multi-replay-timeline">
        <input aria-label={tr("기보 타임라인")} type="range" min={0} max={view.actions.length || 1} value={index} onChange={(e) => go(Number(e.target.value))} disabled={view.actions.length === 0} />
        <div className="multi-replay-controls">
          <button className="secondary" aria-label={tr("기보 처음")} onClick={() => go(0)} disabled={index === 0}><SkipBack size={15} /></button>
          <button className="secondary" aria-label={tr("기보 이전")} onClick={() => go(index - 1)} disabled={index === 0}>{tr("이전")}</button>
          <button className="primary" aria-label={playing ? tr("기보 일시정지") : tr("기보 재생")} onClick={() => { if (index >= view.actions.length) setIndex(0); setPlaying((v) => !v); }} disabled={view.actions.length === 0}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
          <button className="secondary" aria-label={tr("기보 다음")} onClick={() => go(index + 1)} disabled={index === view.actions.length}>{tr("다음")}</button>
          <button className="secondary" aria-label={tr("기보 마지막")} onClick={() => go(view.actions.length)} disabled={index === view.actions.length}><SkipForward size={15} /></button>
        </div>
      </div>
      <div className="g13-replay-dice" aria-label={tr("기보 주사위")}>
        {state.rolls > 0 ? state.dice.map((d) => <b key={d.id} className={d.held ? "held" : ""}>{d.value}</b>) : <span>{tr("굴리기 전")}</span>}
        <small>{tr("굴림")} {state.rolls}/3</small>
      </div>
      <div className="g13-scores">
        <table className="g13-table">
          <thead><tr><th>{tr("카테고리")}</th>{names.map((n, i) => <th key={i} className={!state.done && state.player === i ? "current" : ""} title={n}>{n}</th>)}</tr></thead>
          <tbody>
            {categories13.map((c, row) => (
              <Fragment key={c}>
                {row === 6 && <tr className="g13-sub"><th>{tr("상단 합계 · 63점 이상 +35")}</th>{state.cards.map((card, i) => <td key={i}>{upper13(card)}/63{bonus13(card) ? " +35" : ""}</td>)}</tr>}
                <tr><th scope="row">{nameOf[c]}</th>{state.cards.map((card, i) => <td key={i} className={card[c] !== undefined ? "g13-done" : ""}>{card[c] ?? "—"}</td>)}</tr>
              </Fragment>
            ))}
            <tr className="g13-sub"><th>{tr("야추 보너스")}</th>{state.cards.map((card, i) => <td key={i}>{yahtzeeBonus13(card) ? "+" + yahtzeeBonus13(card) : "—"}</td>)}</tr>
            <tr className="g13-total"><th>{tr("총점")}</th>{state.cards.map((card, i) => <td key={i} className={state.done && total13(card) === top ? "win" : ""}>{total13(card)}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </dialog>
  );
}
