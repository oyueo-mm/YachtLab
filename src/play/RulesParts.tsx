import { useState } from "react";
import { Check, Lock, X } from "lucide-react";
import { DieIcon } from "../Dice";
import { categories, names, score, type Category } from "../engine";
import { tr } from "../i18n/tm";
import { UPPER, asDice, highlighted, type Example } from "./rules-lesson";
import { comboDiceIds } from "../combo";

/** A row of dice. `on` = the ids that make the combination (the rest are dimmed); `kept` marks chosen dice (keep practice). */
export function DiceStrip({ values, on, onToggle, picked, label }: { values: number[]; on?: number[]; onToggle?: (id: number) => void; picked?: number[]; label?: string }) {
  return (
    <span className="rl-dice" role="group" aria-label={label ?? tr("주사위 {p0}", { p0: values.join(", ") })}>
      {values.map((value, id) => {
        const state = picked?.includes(id) ? "kept" : on === undefined ? undefined : on.includes(id) ? "on" : "off";
        const die = <DieIcon value={value} aria-hidden="true" />;
        return onToggle
          ? <button key={id} type="button" className="rl-die" data-state={state} aria-pressed={picked?.includes(id) ?? false} aria-label={tr("주사위 {p0}", { p0: value })} onClick={() => onToggle(id)}>{die}</button>
          : <span key={id} className="rl-die" data-state={state}>{die}</span>;
      })}
    </span>
  );
}

/** The score sheet applied to one roll: each row shows what the roll would score. Tapping a row lights the dice behind it. */
export function ScoreRows({ dice, rows, selected, onSelect, filled = {} }: { dice: number[]; rows: readonly Category[]; selected?: Category | null; onSelect?: (category: Category) => void; filled?: Partial<Record<Category, number>> }) {
  return (
    <ul className="rl-sheet" aria-label={tr("점수판")}>
      {rows.map((category) => {
        const locked = filled[category] !== undefined;
        const points = score(dice, category);
        return (
          <li key={category}>
            <button type="button" className="rl-row" data-selected={selected === category || undefined} data-zero={(!locked && points === 0) || undefined} data-locked={locked || undefined}
              aria-pressed={selected === category} onClick={() => onSelect?.(category)}>
              <span>{names[category]}</span>
              <b>{locked ? <><Lock size={12} aria-hidden="true" /> {filled[category]}</> : points}</b>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** One example roll: dice with the combination lit, the arithmetic and a one-line reason. */
export function ExampleLine({ example, category, ok }: { example: Example; category: Category; ok: boolean }) {
  const points = score(example.dice, category);
  const lit = ok ? comboDiceIds(asDice(example.dice), category) : undefined;
  return (
    <li className="rl-example" data-ok={ok}>
      <span className="rl-mark" aria-hidden="true">{ok ? <Check size={16} /> : <X size={16} />}</span>
      <DiceStrip values={example.dice} on={lit} />
      <span className="rl-points">{points}{tr("점")}</span>
      <p>{example.note}</p>
    </li>
  );
}

export const upperRows = UPPER;
export const allRows = categories;
export { highlighted };

/** Stage 2 second pane: how many of each face reach 63. */
export function BonusDemo() {
  const [per, setPer] = useState(3);
  const sums = UPPER.map((_, i) => (i + 1) * per);
  const total = sums.reduce((a, b) => a + b, 0);
  const reached = total >= 63;
  return (
    <div className="rl-bonus">
      <div className="rl-segment" role="group" aria-label={tr("각 눈의 개수")}>
        {[2, 3, 4].map((n) => <button key={n} type="button" aria-pressed={per === n} onClick={() => setPer(n)}>{tr("각 눈 {p0}개씩", { p0: n })}</button>)}
      </div>
      <div className="rl-bonus-cols">
        {UPPER.map((category, i) => (
          <div key={category} className="rl-bonus-col">
            <span className="rl-bonus-dice">{Array.from({ length: per }, (_, k) => <DieIcon key={k} value={i + 1} aria-hidden="true" />)}</span>
            <b>{sums[i]}</b>
          </div>
        ))}
      </div>
      <div className="rl-bonus-bar" role="progressbar" aria-label={tr("상단 보너스 진행도")} aria-valuemin={0} aria-valuemax={63} aria-valuenow={Math.min(63, total)}><i style={{ width: `${Math.min(100, (total / 63) * 100)}%` }} /></div>
      <p className="rl-bonus-sum" data-reached={reached || undefined}>
        {sums.join(" + ")} = <b>{total}</b>{tr("점")} · {reached ? tr("63점 이상이라 보너스 +35점!") : tr("{p0}점이 모자라서 보너스가 없어요.", { p0: 63 - total })}
      </p>
    </div>
  );
}
