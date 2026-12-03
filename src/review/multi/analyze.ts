import { t } from "../../i18n";
import { UPPER_CAP } from "../../research-v5/kernel";
import { TurnCache, evaluateStep, summarizeSeat, type Evaluated, type PmfSource } from "./review";
import { standings } from "./utility";
import type { MultiCurvePoint, MultiReport, MultiReviewMatch } from "./model";
import { multiReviewVersion } from "./model";

/** Most decisions a legal 4-seat match can hold (12 turns x 3 rolls x seats); a longer record is not a match. */
export const multiStepLimit = (seats: number) => 12 * 3 * seats;

/**
 * Grade every decision and build the report. `tick` runs between decisions so a worker can report progress and yield;
 * it may throw to cancel. Deterministic: same record and bank, same numbers.
 */
export async function analyzeMulti(match: MultiReviewMatch, bank: PmfSource, tick: (done: number, total: number) => Promise<void> | void = () => {}): Promise<MultiReport> {
  const n = match.players.length;
  if (match.steps.length > multiStepLimit(n)) throw Error(t("rm.err.badRecord"));
  const cache = new TurnCache();
  const rows: Evaluated[] = [];
  const curve: MultiCurvePoint[] = [];
  for (const start of match.starts) {
    const st = standings(start.seats.map((s) => ({ base: s.total, pmf: bank.get(s.mask, Math.min(UPPER_CAP, s.upper)) })));
    curve.push({ round: start.round, share: st.map((s) => s.share), rank: st.map((s) => s.expectedRank) });
  }
  for (const step of match.steps) {
    rows.push(evaluateStep(step, { metric: "share", bank }, cache));
    await tick(rows.length, match.steps.length);
  }
  const top = Math.max(...match.scores);
  const winners = match.winners.length ? match.winners : match.scores.flatMap((s, i) => (s === top ? [i] : []));
  curve.push({ round: 13, share: match.scores.map((_, i) => (winners.includes(i) ? 1 / winners.length : 0)), rank: rankOf(match.scores) });
  const seats = Array.from({ length: n }, (_, seat) => {
    const s = summarizeSeat(rows, seat);
    return { decisions: s.decisions, accuracy: s.accuracy, loss: s.loss, luck: s.luck, automatic: rows.filter((r) => r.step.seat === seat && r.step.automatic).length };
  });
  return { version: multiReviewVersion, seats, curve };
}

function rankOf(scores: number[]) {
  return scores.map((s) => {
    const above = scores.filter((o) => o > s).length, tied = scores.filter((o) => o === s).length;
    return above + (tied + 1) / 2;
  });
}
