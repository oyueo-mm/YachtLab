import manifest from "../../dp-manifest.json";
import { dpFutureValue } from "../../dp";
import { available, categories, names, score, total, upper, type Card, type Category } from "../../engine";
import { DAILY_RULES } from "../calendar";
import { mulberry32 } from "./generate";
import { DuelSolver, sideOf, turnOf } from "./duel-solver";
import { bestKeys, EndgameWin, expectedValues } from "./solver";
import { EPS, KIND_NAMES, type DuelBank, LEVEL_NAMES, isDuelKind, keepKey, scoreKey, type Puzzle, type PuzzleBank, type PuzzleKind, type PuzzleLevel, type PuzzlePosition, type ValuedAction } from "./types";
import { tr } from "../../i18n/tm";

/**
 * DAILY-PUZZLE-PVP-1 — puzzles from a real 1:1 position in which BOTH players still have open categories.
 *
 * The answer key is an exact two-sided solve (duel-solver.ts, "minimax": both players maximise their own
 * win-score rate P(win)+½P(draw), nothing about the opponent is assumed). It is cross-checked with an
 * assumption-based solve (the opponent plays DP Expert). A candidate ships only when both models agree on the
 * answer with a clear margin ("robust"); positions whose best action depends on the opponent model are counted
 * and dropped, never used for a rewarded puzzle. The late game only (≤ MAX_OPEN open categories each), where the
 * solve is exact; earlier positions need approximation and are not shipped.
 */
export const DUEL_GENERATOR_VERSION = "pvp1-duel@2";
export const MAX_OPEN = 4;
const MIN_GAP = 0.008; // best action beats the best non-optimal action by ≥ 0.8 percentage points (win-score rate)
const MIN_ROBUST_GAP = 0.002; // and still by ≥ 0.2 points when the opponent is assumed to play DP Expert
const MIN_VALUE = 0.04, MAX_VALUE = 0.96;
/** |projected final-total difference| beyond which the position is (practically) decided, per my open categories. Calibrated in PUZZLE-PVP-1. */
const PRESCREEN: Record<number, number> = { 1: 50, 2: 50, 3: 65, 4: 90 };

type Rng = () => number;
const die = (rng: Rng) => 1 + Math.floor(rng() * 6);
const fmt = (v: number, d = 2) => v.toFixed(d);
const pct = (v: number) => (v * 100).toFixed(1) + "%";
const pp = (v: number) => (v * 100).toFixed(1) + "%p";

/** The solver instances live as long as a worker process; their memo is exact and independent of the puzzle. */
export type DuelTrace = { open: number; seat: number; projDiff: number; value: number; gap: number };
export class DuelContext {
  /** Optional observer (calibration of the pre-screen); never affects results. */
  trace?: (row: DuelTrace) => void;
  /** Optional observer of every solved position before any filter (rank-stability study); never affects results. */
  observe?: (row: { open: number; seat: number; M: ValuedAction[]; D: ValuedAction[]; EV: ValuedAction[] }) => void;
  readonly minimax: [DuelSolver, DuelSolver] = [new DuelSolver("minimax", 0), new DuelSolver("minimax", 1)];
  readonly dpOpp: [DuelSolver, DuelSolver] = [new DuelSolver("dp-opponent", 0), new DuelSolver("dp-opponent", 1)];
  readonly noBonus: [DuelSolver, DuelSolver] = [new DuelSolver("minimax", 0, 0), new DuelSolver("minimax", 1, 0)];
  /** Same exact solve as `minimax` but also carrying P(draw); only used to finalise shipped puzzles. */
  readonly withDraw: [DuelSolver, DuelSolver] = [new DuelSolver("minimax", 0, 35, true), new DuelSolver("minimax", 1, 35, true)];
  /** The memo grows with every position; it is only a cache, so dropping it never changes a value. */
  trim(limit = 2_500_000) {
    for (const s of [...this.minimax, ...this.dpOpp, ...this.noBonus, ...this.withDraw]) if (s.cacheSize > limit) s.clear();
  }
}

/* ---------------------------------------------------------------- legality ---------------------------------------------------------------- */
const achievable: Record<string, Set<number>> = (() => {
  const out: Record<string, Set<number>> = {};
  for (const c of categories) out[c] = new Set<number>();
  const rec = (d: number[]) => {
    if (d.length === 5) {
      for (const c of categories) out[c].add(score(d, c));
      return;
    }
    for (let f = 1; f <= 6; f++) rec([...d, f]);
  };
  rec([]);
  return out;
})();

/**
 * Structural legality of a duel position: every recorded score is a value that category can actually score, the
 * open-category counts match a legal turn order (seat 0 moves first each round), dice and rolls are in range.
 * Positions come from simulated legal play, so this is a second, independent line of defence (and a test target).
 */
export function duelPositionErrors(p: PuzzlePosition): string[] {
  const errs: string[] = [];
  const opp = p.opponent;
  if (!opp?.card || !p.duel) return ["not a duel position"];
  if (opp.finished) errs.push("opponent must still be playing");
  for (const [who, card] of [["me", p.card], ["opp", opp.card]] as const)
    for (const c of categories) {
      const v = card[c];
      if (v !== undefined && !achievable[c].has(v)) errs.push(`${who}.${c}=${v} is not a score that category can produce`);
    }
  const nMe = available(p.card).length, nOpp = available(opp.card).length;
  if (nMe < 1 || nOpp < 0) errs.push("no open category for me");
  try {
    if (turnOf(nMe, nOpp, p.duel.youFirst ? 0 : 1) !== "me") errs.push("not my turn at these counts");
  } catch (e) {
    errs.push((e as Error).message);
  }
  if (p.duel.youFirst ? nMe !== nOpp : nMe !== nOpp + 1) errs.push("youFirst does not match the open counts");
  if (p.dice.length !== 5 || p.dice.some((v) => !Number.isInteger(v) || v < 1 || v > 6)) errs.push("dice must be five faces 1..6");
  if (!Number.isInteger(p.rollsLeft) || p.rollsLeft < 0 || p.rollsLeft > 2) errs.push("rollsLeft must be 0..2");
  if (p.round !== 13 - nMe) errs.push("round does not match my open categories");
  if (opp.total !== total(opp.card)) errs.push("opponent total does not match the card");
  return errs;
}

/* ---------------------------------------------------------------- rules of thumb ---------------------------------------------------------------- */
function greedyKey(card: Card, dice: number[]): string {
  const u = upper(card);
  let best: Category = available(card)[0], bestPts = -1;
  for (const c of available(card)) {
    const i = categories.indexOf(c);
    const p = score(dice, c) + (i < 6 && u < 63 && u + score(dice, c) >= 63 ? 35 : 0);
    if (p > bestPts) [best, bestPts] = [c, p];
  }
  return scoreKey(best);
}
function mostCommonKeep(dice: number[]): string {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  dice.forEach((v) => counts[v]++);
  let face = 6;
  for (let f = 6; f >= 1; f--) if (counts[f] > counts[face]) face = f;
  return keepKey(Array(counts[face]).fill(face));
}

/* ---------------------------------------------------------------- candidate ---------------------------------------------------------------- */
export type DuelStats = Record<string, number>;
const tick = (stats: DuelStats | undefined, key: string): null => {
  if (stats) stats[key] = (stats[key] ?? 0) + 1;
  return null;
};
/** First explanation line. `draw` (P(draw) of the best action) is known only after finalisation. */
const answerLine = (labels: string[], value: number, draw: number | null) =>
  tr("정답: {p0} — 승리 확률 {p1}", { p0: labels.join(" / "), p1: pct(value) }) + (draw === null ? "." : tr(" (이길 확률 {p0} + 비길 확률 {p1}의 절반).", { p0: pct(value - draw / 2), p1: pct(draw) }));
const round6 = (a: ValuedAction[]) => a.map((v) => ({ key: v.key, label: v.label, value: +v.value.toFixed(6) }));

/** Evaluate one rolled position. Returns a puzzle candidate, or null (and counts why in `stats`). */
export function duelCandidate(ctx: DuelContext, seat: 0 | 1, myCard: Card, oppCard: Card, dice: number[], rollsLeft: number, source: string, stats?: DuelStats): Puzzle | null {
  const me = sideOf(myCard), opp = sideOf(oppCard);
  const nMe = available(myCard).length, nOpp = available(oppCard).length;
  const position: PuzzlePosition = { card: { ...myCard }, dice: [...dice], rollsLeft, round: 13 - nMe, opponent: { total: opp.s, finished: false, card: { ...oppCard } }, duel: { youFirst: seat === 0 } };
  const errs = duelPositionErrors(position);
  if (errs.length) throw Error("generated an illegal duel position: " + errs.join("; "));
  // cheap pre-screen: far-ahead / far-behind positions are decided; skip the exact solve
  const projDiff = total(myCard) + dpFutureValue(me.mask, me.u) - (opp.s + dpFutureValue(opp.mask, opp.u));
  if (Math.abs(projDiff) > PRESCREEN[nMe]) return tick(stats, "drop:prescreen-decided");
  const M = ctx.minimax[seat].values(myCard, oppCard, dice, rollsLeft);
  ctx.trace?.({ open: nMe, seat, projDiff, value: M[0].value, gap: M.length > 1 ? M[0].value - M[1].value : 0 });
  if (ctx.observe) ctx.observe({ open: nMe, seat, M, D: ctx.dpOpp[seat].values(myCard, oppCard, dice, rollsLeft), EV: expectedValues(myCard, dice, rollsLeft) });
  if (M.length < 3) return tick(stats, "drop:forced");
  const best = bestKeys(M);
  const rest = M.filter((v) => !best.includes(v.key));
  if (!rest.length || best.length > 3) return tick(stats, "drop:all-optimal");
  const gap = M[0].value - rest[0].value;
  if (M[0].value < MIN_VALUE || M[0].value > MAX_VALUE) return tick(stats, "drop:decided");
  if (gap < MIN_GAP) return tick(stats, "drop:too-close");
  // ---- model robustness: the same positions with the opponent assumed to play DP Expert
  const D = ctx.dpOpp[seat].values(myCard, oppCard, dice, rollsLeft);
  const dOf = (k: string) => D.find((v) => v.key === k)!.value;
  const dTop = D[0].value;
  const agrees = best.every((k) => dOf(k) >= dTop - EPS);
  const dGap = dTop - Math.max(...rest.map((v) => dOf(v.key)));
  if (!agrees || dGap < MIN_ROBUST_GAP) return tick(stats, "drop:model-dependent");
  const bestInD = dTop;
  // ---- the solitaire optimum (what DP Expert would play) and simple rules of thumb
  const EV = expectedValues(myCard, dice, rollsLeft);
  const evBest = bestKeys(EV);
  const evRight = evBest.some((k) => best.includes(k));
  const naive = [greedyKey(myCard, dice), ...(rollsLeft > 0 ? [mostCommonKeep(dice)] : [])];
  const naiveRight = naive.some((k) => best.includes(k));
  const tags: string[] = [];
  if (!evRight) tags.push("ev-differs");
  const status = M[0].value >= 0.62 ? "ahead" : M[0].value <= 0.38 ? "behind" : "close";
  tags.push(status);
  // ---- exact counterfactuals (never "correlation as cause")
  const upperOpenMe = (me.mask & 63) !== 0 && me.u < 63, upperOpenOpp = (opp.mask & 63) !== 0 && opp.u < 63;
  let bonusDecisive = false;
  if (upperOpenMe || upperOpenOpp) {
    const nb = ctx.noBonus[seat].values(myCard, oppCard, dice, rollsLeft);
    const nbBest = bestKeys(nb);
    bonusDecisive = !(nbBest.length === best.length && nbBest.every((k) => best.includes(k)));
    if (bonusDecisive) tags.push("bonus-decisive");
  }
  let oppAware = false;
  if (nMe <= 3 && nOpp >= 1) {
    // collapse the opponent's remaining play into one finished total (his expected final total) and solve the old way
    const projected = Math.round(opp.s + dpFutureValue(opp.mask, opp.u));
    const flat = new EndgameWin(projected).values(myCard, dice, rollsLeft);
    const flatBest = bestKeys(flat);
    oppAware = !(flatBest.length === best.length && flatBest.every((k) => best.includes(k)));
    if (oppAware) tags.push("opponent-aware");
  }
  // ---- kind
  const kind: PuzzleKind = bonusDecisive ? "duelBonus" : !evRight ? "duelSplit" : oppAware ? "duelOpp" : status === "ahead" ? "duelLead" : status === "behind" ? "duelChase" : "duelClose";
  const level: PuzzleLevel = !evRight ? (gap >= 0.03 ? "normal" : "advanced") : naiveRight && gap >= 0.05 ? "intro" : gap >= 0.02 ? "normal" : "advanced";
  if (nMe >= 4 && level === "intro") return tick(stats, "drop:intro-needs-fewer-open"); // an easy puzzle must be simple to read
  const top = M[0];
  const labels = (keys: string[]) => M.filter((v) => keys.includes(v.key)).map((v) => v.label);
  const second = rest[0];
  const lines = [
    answerLine(labels(best), top.value, null),
    ...(best.length > 1 ? [tr("최적 행동이 {p0}개예요. 어느 것을 골라도 정답이에요.", { p0: best.length })] : []),
    tr("다음으로 좋은 {label}: {p1} (−{p2}).", { label: second.label, p1: pct(second.value), p2: pp(gap) }),
    tr("양쪽이 모두 끝까지 승리 확률을 최대로 두는 정확 계산이에요. 상대가 기대점수만 보고 두는(DP Expert) 경우로 다시 계산해도 최선은 같아요(그 경우 승리 확률 {p0}).", { p0: pct(bestInD) }),
  ];
  if (!evRight) {
    const evTop = M.find((v) => v.key === evBest[0])!;
    lines.push(tr("기대 최종점수만 보면 \"{label}\"이 가장 좋지만(기대 {p1}점), 승리 확률은 {p2}로 {p3} 낮아요.", { label: evTop.label, p1: fmt(EV[0].value), p2: pct(evTop.value), p3: pp(top.value - evTop.value) }));
    lines.push(status === "ahead" ? tr("앞설 때는 평균 점수보다 '리드를 지키는' 안정적인 선택이 유리해요.") : status === "behind" ? tr("뒤질 때는 평균보다 '역전할 가능성'이 큰 선택이 유리해요.") : tr("접전에서는 평균 점수와 승리 확률이 갈릴 수 있어요."));
  } else lines.push(tr("이 장면에서는 기대점수 최적 행동과 승리 확률 최적 행동이 같아요."));
  if (bonusDecisive) lines.push(tr("상단 보너스(+35)가 없다고 가정하면 최선의 행동이 달라져요(정확 계산). 이 장면은 보너스가 승부를 가르는 상황이에요."));
  if (oppAware) lines.push(tr("상대의 남은 칸을 '예상 점수 하나'로 줄여 계산하면 답이 달라져요(정확 계산). 상대가 어떤 칸을 남겼는지가 중요한 장면이에요."));
  lines.push(tr("현재 나 {p0}점, 상대 {s}점. 남은 칸 — 나: {p2} / 상대: {p3}.", { p0: total(myCard), s: opp.s, p2: available(myCard).map((c) => names[c]).join(", "), p3: available(oppCard).map((c) => names[c]).join(", ") }));
  const model = tr("양쪽 최적 대응 정확 승리 확률(무승부 ½, 남은 칸 4개 이하 역진 귀납, 공정한 독립 주사위)");
  const fingerprint = ["duel", seat, [...dice].sort().join(""), rollsLeft, categories.map((c) => myCard[c] ?? "-").join(","), categories.map((c) => oppCard[c] ?? "-").join(",")].join("|");
  return {
    id: "", level, kind, objective: "win", title: `${KIND_NAMES[kind]} · ${LEVEL_NAMES[level]}`,
    prompt: tr("상대와 점수를 겨루는 중이에요. {p0} 이길 확률을 가장 높이는 행동은?", { p0: seat === 0 ? tr("이번 라운드는 내가 먼저 둬요.") : tr("상대가 이번 라운드를 먼저 마쳤어요.") }),
    position, method: "exact", source,
    key: { best, values: round6(M), unit: "%", explanation: lines, expected: round6(EV), model, duel: { draw: {}, vsDpExpert: round6(D), tags } },
    fingerprint,
  };
}

/**
 * Re-solve a shipped puzzle with P(draw) carried along and fill the draw split. Also a consistency check: the
 * draw-tracking solve must reproduce the stored win-score rates (two independent code paths of the same recursion).
 */
export function finalizeDuelPuzzle(ctx: DuelContext, p: Puzzle): Puzzle {
  const pos = p.position!, seat: 0 | 1 = pos.duel!.youFirst ? 0 : 1;
  const M = ctx.withDraw[seat].values(pos.card, pos.opponent!.card!, pos.dice, pos.rollsLeft);
  if (M.length !== p.key.values.length) throw Error(`finalize ${p.fingerprint}: action count changed`);
  for (const v of M) {
    const stored = p.key.values.find((x) => x.key === v.key);
    if (!stored || Math.abs(stored.value - v.value) > 1e-6) throw Error(`finalize ${p.fingerprint}: value mismatch for ${v.key}`);
  }
  const draw = Object.fromEntries(M.map((v) => [v.key, +v.draw.toFixed(6)]));
  const bestLabels = M.filter((v) => p.key.best.includes(v.key)).map((v) => v.label);
  const explanation = [answerLine(bestLabels, M[0].value, M[0].draw), ...p.key.explanation.slice(1)];
  ctx.trim();
  return { ...p, key: { ...p.key, explanation, duel: { ...p.key.duel!, draw } } };
}

/* ---------------------------------------------------------------- position sources ---------------------------------------------------------------- */
function noisyTurn(rng: Rng, card: Card, skill: number, onDecision?: (dice: number[], rollsLeft: number) => void) {
  let dice = [die(rng), die(rng), die(rng), die(rng), die(rng)];
  for (let rollsLeft = 2; ; rollsLeft--) {
    onDecision?.(dice, rollsLeft);
    const values = expectedValues(card, dice, rollsLeft);
    const pick = rng() < skill ? values[0] : values[Math.min(values.length - 1, Math.floor(rng() * Math.min(6, values.length)))];
    if (pick.key.startsWith("s:")) {
      const c = pick.key.slice(2) as Category;
      card[c] = score(dice, c);
      return;
    }
    const kept = pick.key.slice(2).split("").filter(Boolean).map(Number);
    dice = [...kept, ...Array.from({ length: 5 - kept.length }, () => die(rng))];
  }
}

export type DuelOptions = { seed: number; games: number; maxOpenWeights: [number, number, number]; /** PUZZLE-SEAL-1: unpredictable source instead of the seeded one. */ rng?: () => number };
export const DEFAULT_DUEL_OPTIONS: DuelOptions = { seed: 20261202, games: 4000, maxOpenWeights: [0.2, 0.4, 0.4] };

/** One simulated legal game up to a target turn of mine; yields every rolled decision of that turn. */
export function duelGame(ctx: DuelContext, o: DuelOptions, g: number, stats?: DuelStats): Puzzle[] {
  const rng = o.rng ?? mulberry32((o.seed ^ Math.imul(g + 1, 0x9e3779b1)) >>> 0);
  const w = o.maxOpenWeights, r = rng();
  const open = r < w[0] ? 2 : r < w[0] + w[1] ? 3 : 4; // my open categories at the decision turn
  const seat: 0 | 1 = rng() < 0.5 ? 0 : 1;
  const skill: [number, number] = [0.45 + rng() * 0.5, 0.45 + rng() * 0.5];
  const cards: [Card, Card] = [{}, {}];
  const out: Puzzle[] = [];
  for (let guard = 0; guard < 30; guard++) {
    for (const p of [0, 1] as const) {
      const mine = p === seat;
      if (mine && available(cards[p]).length === open) {
        const decisions: [number[], number][] = [];
        const card = { ...cards[p] };
        noisyTurn(rng, card, skill[p], (dice, rollsLeft) => decisions.push([[...dice], rollsLeft]));
        for (const [dice, rollsLeft] of decisions) {
          if (rng() > 0.6) continue;
          tick(stats, "positions");
          const c = duelCandidate(ctx, seat, cards[p], cards[1 - p], dice, rollsLeft, `generated:duel#${g}`, stats);
          if (c) out.push(c);
        }
        ctx.trim();
        return out;
      }
      noisyTurn(rng, cards[p], skill[p]);
    }
  }
  throw Error("duel game did not reach the target turn");
}

export function collectDuelCandidates(o: DuelOptions, from: number, to: number, stats?: DuelStats): Puzzle[] {
  const ctx = new DuelContext();
  const seen = new Set<string>();
  const all: Puzzle[] = [];
  for (let g = from; g < to; g++)
    for (const c of duelGame(ctx, o, g, stats)) {
      if (seen.has(c.fingerprint)) continue;
      seen.add(c.fingerprint);
      all.push(c);
    }
  return all;
}

/* ---------------------------------------------------------------- bank overlay ---------------------------------------------------------------- */
/**
 * The duel overlay keeps the shipped bank untouched: for every scheduled date `from` or later, the slots whose
 * original kind is "comeback" or "protect" (the two finished-opponent flavours that duels extend) are replaced
 * by a duel puzzle of the SAME level. The day still has three puzzles, the same rewards, the same free tries.
 */
export const REPLACED_KINDS: readonly PuzzleKind[] = ["comeback", "protect"];
export const duelId = (date: string, level: PuzzleLevel) => `${date}-${level}-duel`;

export function buildDuelBank(main: PuzzleBank, candidates: Puzzle[], o: { seed: number; from: string; mainBankFingerprint: string; rng?: () => number }): DuelBank {
  const rng = o.rng ?? mulberry32(o.seed ^ 0x2545f491);
  const order = candidates.map((c, i) => ({ c, r: rng(), i })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.c);
  const pools = new Map<string, Puzzle[]>();
  for (const c of order) {
    if (!isDuelKind(c.kind)) continue;
    const k = c.level + "/" + c.kind;
    if (!pools.has(k)) pools.set(k, []);
    pools.get(k)!.push(c);
  }
  const used = new Set<Puzzle>();
  const kindOrder: PuzzleKind[] = ["duelLead", "duelChase", "duelSplit", "duelClose", "duelBonus", "duelOpp"];
  let rot = 0;
  const take = (level: PuzzleLevel): Puzzle | null => {
    // rotate through the duel kinds; if a pool for this level/kind is empty use the next kind that has one
    for (let i = 0; i < kindOrder.length; i++) {
      const kind = kindOrder[(rot + i) % kindOrder.length];
      const hit = pools.get(level + "/" + kind)?.find((c) => !used.has(c));
      if (hit) {
        rot = (rot + i + 1) % kindOrder.length;
        return hit;
      }
    }
    return null;
  };
  const schedule: Record<string, string[]> = {};
  const puzzles: Record<string, Puzzle> = {};
  for (const date of Object.keys(main.schedule).sort()) {
    if (date < o.from) continue;
    const ids = main.schedule[date];
    let changed = false;
    const next = ids.map((id) => {
      const orig = main.puzzles[id];
      if (!REPLACED_KINDS.includes(orig.kind)) return id;
      const c = take(orig.level);
      if (!c) return id; // not enough duel puzzles of this level: keep the original, never leave a gap
      used.add(c);
      const nid = duelId(date, orig.level);
      puzzles[nid] = { ...c, id: nid };
      changed = true;
      return nid;
    });
    if (changed) schedule[date] = next;
  }
  return {
    format: 1, rules: DAILY_RULES,
    generator: { version: DUEL_GENERATOR_VERSION, seed: o.seed, dpSha256: manifest.sha256, generatedFrom: "scripts/daily/generate-duel-puzzles.ts", mainBankFingerprint: o.mainBankFingerprint },
    from: o.from, schedule, puzzles,
  };
}

export function duelBankStats(bank: DuelBank) {
  const list = Object.values(bank.puzzles);
  const by = (f: (p: Puzzle) => string) => list.reduce<Record<string, number>>((m, p) => ((m[f(p)] = (m[f(p)] ?? 0) + 1), m), {});
  return {
    puzzles: list.length, days: Object.keys(bank.schedule).length, byLevel: by((p) => p.level), byKind: by((p) => p.kind),
    byOpen: by((p) => String(available(p.position!.card).length)), bySeat: by((p) => (p.position!.duel!.youFirst ? "first" : "second")),
    multipleOptimal: list.filter((p) => p.key.best.length > 1).length,
  };
}
