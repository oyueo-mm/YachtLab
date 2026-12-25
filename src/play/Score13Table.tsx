import { Fragment } from "react";
import { bonus13, categories13, total13, upper13, yahtzeeBonus13, type Card13, type Category13 } from "../rules/yahtzee13";
import { tr } from "../i18n/tm";

const labels = (): Record<Category13, string> => ({
  aces: tr("에이스 (1)"), deuces: tr("듀스 (2)"), threes: tr("트리플 (3)"), fours: tr("쿼드 (4)"), fives: tr("펜타 (5)"), sixes: tr("헥사 (6)"),
  three: tr("쓰리 오브 어 카인드"), four: tr("포 오브 어 카인드"), full: tr("풀 하우스 (25)"), small: tr("스몰 스트레이트 (30)"),
  large: tr("라지 스트레이트 (40)"), yahtzee: tr("야추 (50)"), chance: tr("찬스"),
});

/**
 * 13칸 점수표(로컬 대전·온라인 방 공용). 점수·선택 가능 여부는 부르는 쪽이 정한다:
 * `preview`는 지금 차례인 사람(`current`)의 빈 칸에 보일 점수이고, 없으면 누를 수 있는 칸이 없다.
 */
export default function Score13Table({ names, cards, current, done, preview, onPick }: {
  names: readonly string[];
  cards: readonly Card13[];
  /** Column of the player on turn (no highlight when null or the game is over). */
  current: number | null;
  done: boolean;
  preview?: (category: Category13) => { points: number; ok: boolean };
  onPick: (category: Category13) => void;
}) {
  const nameOf = labels();
  const top = done ? Math.max(...cards.map(total13)) : 0;
  return (
    <div className="g13-scores">
      <table className="g13-table">
        <thead>
          <tr><th>{tr("카테고리")}</th>{names.map((n, i) => <th key={i} className={!done && current === i ? "current" : ""} title={n}>{n}</th>)}</tr>
        </thead>
        <tbody>
          {categories13.map((c, row) => (
            <Fragment key={c}>
              {row === 6 && <tr key="upper" className="g13-sub"><th>{tr("상단 합계 · 63점 이상 +35")}</th>{cards.map((card, i) => <td key={i}>{upper13(card)}/63{bonus13(card) ? " +35" : ""}</td>)}</tr>}
              <tr key={c}>
                <th scope="row">{nameOf[c]}</th>
                {cards.map((card, i) => {
                  const recorded = card[c];
                  if (recorded !== undefined) return <td key={i} className="g13-done">{recorded}</td>;
                  if (i !== current || !preview) return <td key={i}>—</td>;
                  const { points, ok } = preview(c);
                  return (
                    <td key={i}>
                      <button type="button" className="g13-pick" data-category={c} disabled={!ok} aria-label={nameOf[c] + " " + points + tr("점 기록")} onClick={() => onPick(c)}>{points}</button>
                    </td>
                  );
                })}
              </tr>
            </Fragment>
          ))}
          <tr className="g13-sub"><th>{tr("야추 보너스")}</th>{cards.map((card, i) => <td key={i}>{yahtzeeBonus13(card) ? "+" + yahtzeeBonus13(card) : "—"}</td>)}</tr>
          <tr className="g13-total"><th>{tr("총점")}</th>{cards.map((card, i) => <td key={i} className={done && total13(card) === top ? "win" : ""}>{total13(card)}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}
