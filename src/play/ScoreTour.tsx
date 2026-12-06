import { useMemo, useState } from "react";
import { t } from "../i18n";
import { createGame, type Game } from "../engine";
import { Scoreboard } from "../Scoreboard";
import { Spotlight } from "../ui/Spotlight";

/**
 * TUTORIAL-ACTION-1 (page 2 of the lesson): the real scoreboard, with the practice turn's 헥사 24점 already on it.
 * Each step lights one part of the sheet (upper six, bonus, lower six, total) and moves on when that part is tapped.
 * Nothing is recorded; the card is a local object.
 */
const STEPS = [
  { selector: '.scoreboard tr[data-category="sixes"]', key: "tour.sixes" },
  { selector: ".scoreboard .bonus-row", key: "tour.bonus" },
  { selector: ".scoreboard .score-lower", key: "tour.lower" },
  { selector: ".scoreboard .total-row", key: "tour.total" },
] as const;

export function ScoreTour({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const game = useMemo<Game>(() => {
    const g = createGame(1);
    return { ...g, rolls: 0, cards: [{ ...g.cards[0], sixes: 24 }, g.cards[1]] };
  }, []);
  const current = STEPS[step];
  return (
    <section className="onboarding-page onboarding-score-tour" aria-label={t("tour.label")}
      onClickCapture={(event) => {
        if (!(event.target as Element).closest(current.selector)) return;
        if (step + 1 < STEPS.length) setStep(step + 1); else onDone();
      }}>
      <Scoreboard state={game} labels={[t("tour.you"), t("tour.opponent")]} />
      <p className="sr-only" role="status">{t(current.key)}</p>
      <Spotlight selectors={[current.selector]} text={t(current.key)} step={`score-${step}`} />
    </section>
  );
}
