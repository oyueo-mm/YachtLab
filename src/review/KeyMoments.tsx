import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Play } from "lucide-react";
import { DieIcon } from "../Dice";
import { grades } from "./quality";
import type { Assessment, ReviewMatch } from "./model";
import type { ReviewReport } from "./report";
import { signed, type Grade } from "./view-model";
import { momentBasis, momentCards, momentEmpty, momentTarget, momentTitles, type MomentCard, type MomentKind } from "./scene-model";
import { tr } from "../i18n/tm";

const kinds: MomentKind[] = ["good", "mistake", "lucky", "unlucky"];
// Kept for the existing selectors (`.mistakes button`) and tones.
const kindClass: Record<MomentKind, string> = { good: "good", mistake: "mistakes", lucky: "lucky", unlucky: "unlucky" };

export function GradeBadge({ grade, label = true }: { grade?: Grade; label?: boolean }) {
  if (!grade) return null;
  const { label: text, tone } = grades[grade];
  return <span className={"review-grade " + tone} title={text} aria-label={text}>{grade}{label && <small>{text}</small>}</span>;
}

/**
 * §5 key scenes: four types, one representative card each (the report's top entry), the rest folded below it.
 * A type with no entry shows a one-line note instead of a made-up card.
 */
export function KeyMoments({ match, report, values, seat, unit, open }: {
  match: ReviewMatch; report: ReviewReport; values: readonly Assessment[]; seat: number; unit: string;
  open: (index: number) => void;
}) {
  const cards = useMemo(() => momentCards(match, report, values, seat), [match, report, values, seat]);
  const [expanded, setExpanded] = useState<MomentKind | null>(null);
  const missing = kinds.filter((kind) => !cards[kind].length);
  return <div className="review-moment-grid review-scene-moments">
    {kinds.filter((kind) => cards[kind].length).map((kind) => {
      const [lead, ...rest] = cards[kind];
      const more = expanded === kind;
      return <div key={kind} className={"review-moment review-moment-card " + kindClass[kind]}>
        <h3>{momentTitles[kind]}</h3>
        <MomentBody card={lead} match={match} seat={seat} unit={unit} open={open} lead
          more={rest.length > 0 && <button type="button" className="review-moment-more" aria-expanded={more} onClick={() => setExpanded(more ? null : kind)}>
            {more ? tr("접기") : tr("{p0}개 더 보기", { p0: rest.length })} <ChevronDown size={14} aria-hidden="true" className={more ? "flip" : undefined} />
          </button>} />
        {more && <ol className="review-moment-rest">{rest.map((card, i) =>
          <li key={i}><MomentBody card={card} match={match} seat={seat} unit={unit} open={open} /></li>)}</ol>}
      </div>;
    })}
    {missing.length > 0 && <p className="review-muted review-moment-missing">{missing.map((kind) => momentEmpty[kind]).join(" ")}</p>}
  </div>;
}

function MomentBody({ card, match, seat, unit, open, lead = false, more }: {
  card: MomentCard; match: ReviewMatch; seat: number; unit: string; open: (index: number) => void; lead?: boolean; more?: ReactNode;
}) {
  const target = momentTarget(match, card, seat);
  const luck = card.kind === "lucky" || card.kind === "unlucky";
  const value = <span className={"review-moment-delta " + (luck ? card.delta > 0 ? "luck-plus" : "luck-minus" : card.kind)}>
    {luck ? signed(card.delta).replace("-", "−") : (card.delta > 0 ? "+" : "−") + Math.abs(card.delta).toFixed(2)}{unit}
    <small>{momentBasis[card.kind]}</small>
  </span>;
  const what = luck
    ? <span className="review-moment-line"><b>{card.round}{tr("라운드")}</b> {card.roll?.kind === "first" ? tr("첫 굴림") : tr("재굴림")}
      <span className="review-dice-line small" aria-label={tr("주사위 ") + card.roll?.dice.join(", ")}>{card.roll?.dice.map((eye, i) => <DieIcon key={i} value={eye} aria-hidden="true" />)}</span></span>
    : <>
      <span className="review-moment-line"><b>{card.round}{tr("라운드")}</b> <span className="review-moment-tag mine">{match.me === undefined && !match.solo ? tr("실제 선택") : tr("내 선택")}</span> {card.choice}</span>
      {card.recommended && <span className="review-moment-line suggest"><span className="review-moment-tag ai">{tr("AI 추천")}</span> {card.recommended}</span>}
    </>;
  const go = () => target !== null && open(target);
  // The lead card is one large target; folded rows are compact and the whole row opens the scene.
  if (!lead) return <button type="button" className="review-moment-row" disabled={target === null} onClick={go}>
    {!luck && <GradeBadge grade={card.grade} label={false} />}
    <span className="review-moment-text">{what}</span>
    <span className="review-row-meta">{value}</span>
  </button>;
  return <div className="review-moment-lead">
    {!luck && <GradeBadge grade={card.grade} />}
    <span className="review-moment-text">{what}</span>
    {value}
    <div className="review-moment-actions">
      {more}
      <button type="button" className="secondary review-moment-open" disabled={target === null} onClick={go}
        aria-label={tr("{p0} {round}라운드 장면 보기", { p0: momentTitles[card.kind], round: card.round })}><Play size={14} aria-hidden="true" /> {tr("장면 보기")}</button>
    </div>
  </div>;
}
