import { useMemo, useState } from "react";
import { createGame, type Game } from "../engine";
import { Scoreboard } from "../Scoreboard";
import { Spotlight } from "../ui/Spotlight";

/**
 * TUTORIAL-ACTION-1 (page 2 of the lesson): the real scoreboard, with the practice turn's 헥사 24점 already on it.
 * Each step lights one part of the sheet (upper six, bonus, lower six, total) and moves on when that part is tapped.
 * Nothing is recorded; the card is a local object.
 */
const STEPS = [
  { selector: '.scoreboard tr[data-category="sixes"]', text: "방금 기록한 24점이에요. 눌러 보세요." },
  { selector: ".scoreboard .bonus-row", text: "상단 합계 63점 이상이면 +35점. 눌러 보세요." },
  { selector: ".scoreboard .score-lower", text: "하단 6칸. 상단과 합쳐 12칸을 한 번씩 채워요. 눌러 보세요." },
  { selector: ".scoreboard .total-row", text: "12칸의 합이 총점이에요. 눌러 보세요." },
] as const;

export function ScoreTour({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const game = useMemo<Game>(() => {
    const g = createGame(1);
    return { ...g, rolls: 0, cards: [{ ...g.cards[0], sixes: 24 }, g.cards[1]] };
  }, []);
  const current = STEPS[step];
  return (
    <section className="onboarding-page onboarding-score-tour" aria-label="점수판 알아보기"
      onClickCapture={(event) => {
        if (!(event.target as Element).closest(current.selector)) return;
        if (step + 1 < STEPS.length) setStep(step + 1); else onDone();
      }}>
      <Scoreboard state={game} labels={["나", "상대"]} />
      <p className="sr-only" role="status">{current.text}</p>
      <Spotlight selectors={[current.selector]} text={current.text} step={`score-${step}`} />
    </section>
  );
}
