// MULTI-REVIEW-1: with two seats the prototype must reproduce the product's 1:1 review (v5-R model, estimate branch)
// on real online/AI match records. Compares per-option win credit, decision loss and dice luck.
//   npx tsx scripts/research-multi/review-parity.ts [games=20] [seed=1]
import { dpFutureValue } from "../../src/dp";
import { categories, total, upper } from "../../src/engine";
import { analyzeProductSituation, analyzeProductOpening } from "../../src/review/product-analysis";
import type { Position, ReviewMatch, Situation } from "../../src/review/model";
import { aiReplayGame, onlineGame } from "../../tests/helpers/review-decomposition";
import { loadBank } from "./review-lib";
import { TurnCache, evaluateStep, type PmfSource, type SeatState, type Step } from "../../src/research-multi/review";
import { standings } from "../../src/research-multi/utility";
import type { V5Config } from "../../src/research-v5/apex";
import kernel from "../../src/dp-kernel.json";

const [games = "20", seed0 = "1"] = process.argv.slice(2);
const { bank } = await loadBank();
const config: V5Config = { bank, dpValue: dpFutureValue, endgame: "none" };
const source: PmfSource = { get: (m, u) => bank.get(m, u) };

const seatOf = (card: Record<string, number | undefined>): SeatState => ({
  mask: categories.reduce((m, c, i) => m | (card[c] === undefined ? 1 << i : 0), 0), upper: upper(card as never), total: total(card as never),
});
const seatsOf = (p: Position): SeatState[] => p.cards.map((c) => seatOf(c as never));
const valuesOf = (p: Position) => p.dice.map((d) => d.value);

function toStep(s: Situation): Step {
  const p = s.before;
  const action: Step["action"] = s.action.type === "score"
    ? { type: "score", category: categories.indexOf(s.action.category) }
    : { type: "keep", values: p.dice.filter((d) => (s.action as { ids: number[] }).ids.includes(d.id)).map((d) => d.value) };
  return { seat: p.player, round: p.round, seats: seatsOf(p), dice: valuesOf(p), rollsDone: p.rolls as 1 | 2 | 3, action,
    ...(s.afterRoll ? { after: valuesOf(s.afterRoll) } : {}) };
}

const diffs = { option: [] as number[], loss: [] as number[], luck: [] as number[], first: [] as number[], pre: [] as number[], bestSame: 0, rows: 0, skippedExact: 0, exactLoss: [] as number[], exactLuck: [] as number[], exactBest: [] as number[] };
const matches: ReviewMatch[] = [];
for (let g = 0; g < Number(games); g++) {
  const s = Number(seed0) + g;
  matches.push(g % 2 ? aiReplayGame(s, [0.1, 0.1]) : onlineGame(s, [0.1, 0.15], "turns"));
}
const cache = new TurnCache();
for (const match of matches) {
  match.steps.forEach((situation, index) => {
    if (situation.automatic || situation.before.simultaneous) return;
    const row = analyzeProductSituation(situation, index, config);
    const mine = evaluateStep(toStep(situation), { metric: "share", bank: source }, cache);
    if (row.exactness === "exact") {
      // Final-turn window: the product solves the opponent's best reply exactly; the prototype keeps the DP Expert reply model.
      diffs.skippedExact++;
      const ex = Math.max(...row.options.map((o) => o.winCredit ?? -1));
      diffs.exactLoss.push(Math.abs(mine.loss * 100 - Math.max(0, ex - (row.actual.winCredit ?? 0)) * 100));
      if (row.winLuck !== undefined && mine.rerollLuck !== undefined) diffs.exactLuck.push(Math.abs(mine.rerollLuck - row.winLuck) * 100);
      const mineChoice = JSON.stringify(mine.best.choice);
      const exactBest = row.options.reduce((a, b) => ((b.winCredit ?? -1) > (a.winCredit ?? -1) ? b : a));
      diffs.exactBest.push(Number(exactBest.action.type === "score" ? mine.best.choice.type === "score" && mine.best.choice.category === categories.indexOf((exactBest.action as { category: never }).category) : mineChoice.length > 0 && mine.best.choice.type === "keep"));
      return;
    }
    const productBest = Math.max(...row.options.map((o) => o.winCredit ?? -1));
    // per-option comparison by choice label
    for (const o of row.options) {
      if (o.winCredit === undefined) continue;
      const wanted = o.action.type === "score" ? null : situation.before.dice.filter((d) => (o.action as { ids: number[] }).ids.includes(d.id)).map((d) => d.value).sort().join("");
      const choice = mine.options.find((m) => o.action.type === "score"
        ? m.choice.type === "score" && m.choice.category === categories.indexOf((o.action as { category: never }).category)
        : m.choice.type === "keep" && (kernel.states[m.choice.kept] as number[]).join("") === wanted);
      if (choice) diffs.option.push(Math.abs(choice.value - o.winCredit) * 100);
    }
    diffs.rows++;
    const productLoss = Math.max(0, productBest - (row.actual.winCredit ?? 0)) * 100;
    diffs.loss.push(Math.abs(mine.loss * 100 - productLoss));
    if (row.winLuck !== undefined && mine.rerollLuck !== undefined) diffs.luck.push(Math.abs(mine.rerollLuck - row.winLuck) * 100);
    if (row.firstWinLuck !== undefined && mine.firstLuck !== undefined) diffs.first.push(Math.abs(mine.firstLuck - row.firstWinLuck) * 100);
    if (row.preRollValue !== undefined && mine.preRoll !== undefined) diffs.pre.push(Math.abs(mine.preRoll - row.preRollValue) * 100);
    const mineBest = mine.best.value;
    if (Math.abs(mineBest - productBest) < 1e-4) diffs.bestSame++;
  });
}
void analyzeProductOpening; void standings;
const stat = (v: number[]) => ({ n: v.length, mean: +(v.reduce((a, b) => a + b, 0) / (v.length || 1)).toFixed(5), max: +Math.max(0, ...v).toFixed(5) });
console.log(JSON.stringify({ games: Number(games), exactWindowVsDpReplyModel: { rows: diffs.exactLoss.length, lossAbsDiff: stat(diffs.exactLoss), luckAbsDiff: stat(diffs.exactLuck), sameBestKind: stat(diffs.exactBest) }, situationsCompared: diffs.rows, skippedExactEndgame: diffs.skippedExact,
  bestValueEqual: diffs.bestSame, absDiffPercentagePoints: { optionValue: stat(diffs.option), loss: stat(diffs.loss), rerollLuck: stat(diffs.luck), firstLuck: stat(diffs.first), preRoll: stat(diffs.pre) } }, null, 1));
