import { categories, names, score, total, upper } from "../engine";
import { fullIdx, diceOf } from "./turn";
import { FutureModel } from "./future";
import { actionValues, bestSet, legalActions, posMask, posU, profileAction, WinDistributions, type ActionProfile, type Pos } from "./position";
import { bonusCounterfactual, closeCounterfactuals, drivers } from "./attribution";
import { eyo, particle, ro } from "./util";
import { EndgameWin } from "../daily/puzzles/solver";
import type { Category } from "../engine";

/**
 * Claim-based explanation of one decision. Every claim is built from exact numbers of the shared engine and carries
 * its evidence and the checks it passed. A claim that cannot be backed by computation is never produced — the
 * explainer returns fewer claims (possibly none) rather than a vague sentence. Wording rules:
 *   - "accounting" claims say where a gap comes from (an arithmetic split), never that something CAUSES the decision;
 *   - only "counterfactual" claims use "if … then the best would be …", and only after the model was re-solved;
 *   - every probability states its continuation policy (see ASSUMPTIONS).
 */
export type ClaimKind = "accounting" | "bonus" | "spread" | "reach" | "counterfactual" | "cell" | "need" | "win-tradeoff" | "switch-point";
export type Claim = {
  id: string;
  kind: ClaimKind;
  text: string;
  /** Raw numbers behind the sentence (unrounded). */
  evidence: Record<string, number | string | boolean>;
  /** Names of the self-checks that passed (identity sums, re-solved ranking, …). A claim is only emitted when all passed. */
  checks: string[];
};
export type Insight = { claims: Claim[]; assumptions: string[]; rejected: { kind: ClaimKind; reason: string }[]; ms: number };

export const ASSUMPTIONS = {
  expected: "이후 모든 차례를 기대 최종점수 DP(공정한 독립 주사위)로 최선을 다해 진행한다고 가정한 정확 계산이에요.",
  win: "이후 모든 차례를 승리 확률 최대화로 진행한다고 가정한 정확 계산이에요(무승부는 ½).",
};

export type Thresholds = {
  /** Smallest share of the value gap a category must explain to be named. */
  driverShare: number;
  /** Smallest probability shift (absolute) to call a difference real. */
  probShift: number;
  /** Minimum bonus-probability difference worth a sentence. */
  bonusShift: number;
  /** Minimum absolute difference of standard deviations (points). */
  sdShift: number;
};
export const DEFAULT_THRESHOLDS: Thresholds = { driverShare: 0.35, probShift: 0.04, bonusShift: 0.03, sdShift: 2 };

const f1 = (x: number) => x.toFixed(1);
const pts = (x: number) => `${f1(x)}점`;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
/** Difference of two displayed (rounded) numbers, so printed arithmetic always adds up. */
const dShown = (a: number, b: number) => +(+f1(a) - +f1(b)).toFixed(1);
const dShownPct = (a: number, b: number) => +(+(a * 100).toFixed(1) - +(b * 100).toFixed(1)).toFixed(1);

export function shortLabel(key: string): string {
  if (key.startsWith("s:")) return `${names[key.slice(2) as Category]} 기록`;
  const faces = key.slice(2).split("");
  return faces.length ? `${faces.join("·")} 고정` : "모두 다시 굴리기";
}
const catName = (i: number) => names[categories[i]];

const TARGETS: { cat: Category; name: string }[] = [
  { cat: "yacht", name: "요트" }, { cat: "large", name: "라지 스트레이트" }, { cat: "small", name: "스몰 스트레이트" },
  { cat: "full", name: "풀 하우스" }, { cat: "four", name: "포커" },
];
const reachProb = (p: ActionProfile, cat: Category) => {
  if (!p.endDice) return 0;
  let s = 0;
  for (let d = 0; d < 252; d++) if (p.endDice[d] && score(diceOf(d), cat) > 0) s += p.endDice[d];
  return s;
};

/** Explain an expected-score decision (turn puzzle). `bestKeys` = optimal action keys; runner-up = next best action. */
export function explainExpected(model: FutureModel, pos: Pos, cfg: Thresholds = DEFAULT_THRESHOLDS, opts: { counterfactuals?: boolean } = {}): Insight {
  const t0 = performance.now();
  const values = actionValues(model, pos);
  const best = bestSet(values);
  const claims: Claim[] = [];
  const rejected: Insight["rejected"] = [];
  const reject = (kind: ClaimKind, reason: string) => rejected.push({ kind, reason });
  const runner = values.find((v) => !best.includes(v.key));
  if (!runner) return { claims, assumptions: [ASSUMPTIONS.expected], rejected: [{ kind: "accounting", reason: "no alternative action" }], ms: performance.now() - t0 };
  const A = profileAction(model, pos, best[0], { pmf: false }), B = profileAction(model, pos, runner.key, { pmf: false });
  const mask = posMask(pos), u = posU(pos);
  const nameA = shortLabel(A.key), nameB = shortLabel(B.key);
  const gap = A.q - B.q;
  const aScore = A.key.startsWith("s:"), bScore = B.key.startsWith("s:");

  /* ---- 1. accounting ---- */
  if (aScore && bScore) {
    const ta = A.turn[0], tb = B.turn[0];
    const imA = ta.value - model.state(mask ^ (1 << ta.c), Math.min(63, ta.c < 6 ? u + ta.p : u)).mean; // points + bonus
    const imB = tb.value - model.state(mask ^ (1 << tb.c), Math.min(63, tb.c < 6 ? u + tb.p : u)).mean;
    const futA = ta.value - imA, futB = tb.value - imB;
    const dIm = imA - imB, dFut = futA - futB;
    const okSum = Math.abs(dIm + dFut - gap) < 1e-9;
    if (okSum && dIm * dFut < 0 && Math.abs(dIm) >= 0.5 && Math.abs(dFut) >= 0.5) {
      const imLead = dIm > 0 ? nameA : nameB, futLead = dIm > 0 ? nameB : nameA;
      claims.push({
        id: "acc-score", kind: "accounting",
        text: `지금 얻는 점수는 “${imLead}”${particle(imLead, "이", "가")} 앞서요(“${nameA}” ${f1(imA)}점, “${nameB}” ${f1(imB)}점). 하지만 남는 칸의 기대점수는 “${futLead}”${particle(futLead, "이", "가")} 앞서요(“${nameA}” 뒤 ${f1(futA)}점, “${nameB}” 뒤 ${f1(futB)}점). 합치면 “${nameA}”${particle(nameA, "이", "가")} ${f1(gap)}점 앞서요.`,
        evidence: { gap, immediateA: imA, immediateB: imB, futureA: futA, futureB: futB },
        checks: ["split sums to gap (1e-9)", "opposite signs"],
      });
    } else reject("accounting", okSum ? "no trade-off between immediate and future value" : "split does not add up");
  } else {
    const { drivers: ds, residual } = drivers(A, B);
    if (Math.abs(residual) > 1e-9) reject("accounting", `driver split residual ${residual}`);
    else if (gap > 1e-6) {
      const top = ds.filter((d) => Math.abs(d.contribution) / gap >= cfg.driverShare && Math.abs(d.probA - d.probB) >= cfg.probShift && d.contribution > 0).slice(0, 2);
      if (top.length) {
        const parts = top.map((d) => `${catName(d.c)} 칸으로 끝날 확률이 ${pct(d.probA)}(“${nameB}”${particle(nameB, "은", "는")} ${pct(d.probB)})`);
        claims.push({
          id: "acc-keep", kind: "accounting",
          text: `“${nameA}”${particle(nameA, "이", "가")} 앞서는 차이(${f1(gap)}점)의 대부분은 ${parts.join(", ")}라는 점에서 나와요.`,
          evidence: { gap, ...Object.fromEntries(top.flatMap((d, i) => [[`c${i}`, catName(d.c)], [`share${i}`, d.contribution / gap], [`probA${i}`, d.probA], [`probB${i}`, d.probB]])) },
          checks: ["driver split sums to gap (1e-9)", "share ≥ threshold", "probability shift ≥ threshold"],
        });
      } else reject("accounting", "no single category explains enough of the gap");
    } else reject("accounting", "gap too small");
  }

  /* ---- 2. bonus probability ---- */
  const upperOpen = (mask & 63) !== 0 && u < 63;
  if (upperOpen) {
    const dB = A.pBonus - B.pBonus;
    if (Math.abs(dB) >= cfg.bonusShift)
      claims.push({
        id: "bonus", kind: "bonus",
        text: `상단 보너스(63점 이상 +35)를 받을 확률은 “${nameA}” 뒤 ${pct(A.pBonus)}, “${nameB}” 뒤 ${pct(B.pBonus)}예요(${dShownPct(A.pBonus, B.pBonus) >= 0 ? "+" : ""}${dShownPct(A.pBonus, B.pBonus)}%p).`,
        evidence: { pBonusA: A.pBonus, pBonusB: B.pBonus }, checks: ["exact bonus probability"],
      });
    else reject("bonus", "bonus probabilities nearly equal");
  }

  /* ---- 3. spread ---- */
  if (Math.abs(A.sd - B.sd) >= cfg.sdShift)
    claims.push({
      id: "spread", kind: "spread",
      text: `최종 점수의 흔들림(표준편차)은 “${nameA}” 뒤 ${pts(A.sd)}, “${nameB}” 뒤 ${pts(B.sd)}${eyo(pts(B.sd))}. 정답 쪽이 ${A.sd < B.sd ? "더 안정적이에요" : "점수 폭이 더 넓어요"}(평균 차이는 ${f1(gap)}점).`,
      evidence: { sdA: A.sd, sdB: B.sd }, checks: ["exact second moment"],
    });
  else reject("spread", "standard deviations nearly equal");

  /* ---- 4. reach probabilities (keep actions only) ---- */
  if (!aScore || !bScore) {
    const rows = TARGETS.filter((t) => pos.card[t.cat] === undefined)
      .map((t) => ({ t, pa: reachProb(A, t.cat), pb: reachProb(B, t.cat) }))
      .filter((r) => Math.abs(r.pa - r.pb) >= 0.08)
      .sort((x, y) => Math.abs(y.pa - y.pb) - Math.abs(x.pa - x.pb));
    const r = rows[0];
    if (r)
      claims.push({
        id: "reach", kind: "reach",
        text: `기록하기 직전의 주사위가 ${r.t.name}${particle(r.t.name, "을", "를")} 이룰 확률은 “${nameA}” 뒤 ${pct(r.pa)}, “${nameB}” 뒤 ${pct(r.pb)}예요.`,
        evidence: { target: r.t.name, reachA: r.pa, reachB: r.pb }, checks: ["exact end-dice distribution"],
      });
    else reject("reach", "no target differs by ≥ 8%p");
  }

  /* ---- 5. cell value (sacrifice records) ---- */
  if (aScore && A.turn[0].c >= 6) {
    // lower cells only: closing one never moves the upper sum, so "worth of keeping it open" compares cleanly with the points taken
    const c = A.turn[0].c, p = A.turn[0].p;
    const cell = model.state(mask, u).mean - model.state(mask ^ (1 << c), u).mean;
    if (cell - p >= 2)
      claims.push({
        id: "cell", kind: "cell",
        text: `${catName(c)} 칸은 남겨 두면 평균 ${pts(cell)}을 더 벌어 주는 칸인데, 지금은 ${p}점뿐이에요. 그래도 “${nameB}”보다 낫다는 계산이에요.`,
        evidence: { cellValue: cell, points: p }, checks: ["table difference F(mask,u) − F(mask∖c,u)"],
      });
    else reject("cell", "cell not worth more than the recorded points");
  } else if (aScore) {
    reject("cell", "upper cell: recording also moves the bonus, see the bonus claim");
  }

  /* ---- 6. counterfactuals ---- */
  if (opts.counterfactuals !== false) {
    if (upperOpen) {
      const cf = bonusCounterfactual(pos, best);
      if (cf.changed)
        claims.push({
          id: "cf-bonus", kind: "counterfactual",
          text: `만약 상단 보너스가 없다면 최선은 “${shortLabel(cf.best[0])}”${ro(shortLabel(cf.best[0]))} 바뀌어요. 이 선택은 상단 보너스 기대에 달려 있어요.`,
          evidence: { newBest: cf.best.join(",") }, checks: ["model re-solved with bonus = 0", "best action set changed"],
        });
      else reject("counterfactual", "bonus is not decisive");
    }
    const closes = closeCounterfactuals(model, pos, best).filter((c) => c.changed);
    for (const cf of closes.slice(0, 1))
      claims.push({
        id: "cf-close-" + cf.category, kind: "counterfactual",
        text: `만약 ${catName(cf.category!)} 칸이 이미 0점으로 닫혀 있었다면 최선은 “${shortLabel(cf.best[0])}”${ro(shortLabel(cf.best[0]))} 바뀌어요. 이 선택은 그 칸이 비어 있다는 점에 달려 있어요.`,
        evidence: { closed: catName(cf.category!), newBest: cf.best.join(",") }, checks: ["same position with the cell closed re-ranked", "best action set changed"],
      });
    if (!closes.length) reject("counterfactual", "no single cell closure changes the decision");
  }

  return { claims, assumptions: [ASSUMPTIONS.expected], rejected, ms: performance.now() - t0 };
}

const MAX_POINTS: Record<Category, number> = { aces: 5, deuces: 10, threes: 15, fours: 20, fives: 25, sixes: 30, choice: 30, four: 30, full: 25, small: 15, large: 30, yacht: 50 };

/** Explain a win-probability decision against an opponent who has finished with `opponentTotal`. */
export function explainWin(model: FutureModel, pos: Pos, opponentTotal: number, winValues: { key: string; value: number }[], evValues: { key: string; value: number }[] | undefined, cfg: Thresholds = DEFAULT_THRESHOLDS): Insight {
  const t0 = performance.now();
  const claims: Claim[] = [];
  const rejected: Insight["rejected"] = [];
  const reject = (kind: ClaimKind, reason: string) => rejected.push({ kind, reason });
  const best = bestSet(winValues);
  const runner = winValues.find((v) => !best.includes(v.key));
  const dist = new WinDistributions(opponentTotal, model.rules);
  const have = total(pos.card);
  const open = categories.filter((c) => pos.card[c] === undefined);

  /* need */
  const need = opponentTotal + 1 - have;
  const maxLeft = open.reduce((s, c) => s + MAX_POINTS[c], 0) + (upper(pos.card) < 63 && open.some((c) => categories.indexOf(c) < 6) ? 35 : 0);
  claims.push({
    id: "need", kind: "need",
    text: `이기려면 남은 ${open.length}칸에서 ${need}점 이상이 필요해요(${need - 1}점이면 무승부, 남은 칸의 이론상 최대 ${maxLeft}점).`,
    evidence: { need, maxLeft, have, opponentTotal }, checks: ["card arithmetic"],
  });
  if (!runner) return { claims, assumptions: [ASSUMPTIONS.win], rejected, ms: performance.now() - t0 };
  const A = dist.profile(pos, best[0]), B = dist.profile(pos, runner.key);
  const okA = Math.abs(A.win - winValues.find((v) => v.key === A.key)!.value) < 1e-5, okB = Math.abs(B.win - runner.value) < 1e-5;
  if (!okA || !okB) { reject("win-tradeoff", "distribution does not reproduce the exact win value"); return { claims, assumptions: [ASSUMPTIONS.win], rejected, ms: performance.now() - t0 }; }
  const nameA = shortLabel(A.key), nameB = shortLabel(B.key);

  /* trade-off between mean and win */
  if (Math.abs(A.mean - B.mean) >= 1 || Math.abs(A.sd - B.sd) >= cfg.sdShift) {
    const meanLower = A.mean < B.mean - 0.5;
    claims.push({
      id: "win-tradeoff", kind: "win-tradeoff",
      text: `“${nameA}” 뒤 이길 확률은 ${pct(A.win)}, “${nameB}” 뒤는 ${pct(B.win)}예요. 평균 최종점수는 ${pts(A.mean)} 대 ${pts(B.mean)}, 흔들림(표준편차)은 ${pts(A.sd)} 대 ${pts(B.sd)}예요.` +
        (meanLower ? " 평균은 낮아도 상대 점수를 넘길 가능성이 더 높은 쪽을 고르는 것이 승리 확률 최대화예요." : ""),
      evidence: { winA: A.win, winB: B.win, meanA: A.mean, meanB: B.mean, sdA: A.sd, sdB: B.sd, pWinA: A.pWin, pTieA: A.pTie },
      checks: ["distribution reproduces the exact win value (1e-5)"],
    });
  } else reject("win-tradeoff", "means and spreads nearly equal");

  /* expected-score best vs win best */
  if (evValues) {
    const evBest = bestSet(evValues);
    if (!evBest.some((k) => best.includes(k)) && !(evBest[0] === runner.key && claims.some((c) => c.id === "win-tradeoff"))) {
      const E = dist.profile(pos, evBest[0]);
      claims.push({
        id: "win-vs-ev", kind: "win-tradeoff",
        text: `평균 점수만 보면 “${shortLabel(E.key)}”이 좋아 보여요(이후 승리 확률 최대화로 이어 가도 평균 ${pts(E.mean)}). 하지만 이길 확률은 ${pct(E.win)}로, 정답보다 ${f1(Math.abs(dShownPct(A.win, E.win)))}%p 낮아요.`,
        evidence: { evBest: E.key, evWin: E.win, evMean: E.mean, winA: A.win },
        checks: ["distribution reproduces exact win value"],
      });
    }
  }

  /* switch point: smallest opponent change that flips the answer */
  for (let delta = 1; delta <= 25; delta++) {
    let found: { T: number; best: string } | null = null;
    for (const sign of [-1, 1]) {
      const T = opponentTotal + sign * delta;
      if (T < 0) continue;
      const s = new EndgameWin(T).values(pos.card, pos.dice, pos.rollsLeft);
      const b = bestSet(s);
      if (!b.some((k) => best.includes(k))) { found = { T, best: b[0] }; break; }
    }
    if (found) {
      claims.push({
        id: "switch", kind: "switch-point",
        text: `상대 점수가 ${opponentTotal}점이 아니라 ${found.T}점이었다면 최선이 “${shortLabel(found.best)}”${ro(shortLabel(found.best))} 바뀌어요.`,
        evidence: { delta, T: found.T, newBest: found.best }, checks: ["win values re-solved for the other opponent total", "best action set changed"],
      });
      break;
    }
  }
  if (!claims.some((c) => c.kind === "switch-point")) reject("switch-point", "answer stable for opponent total ±25");
  return { claims, assumptions: [ASSUMPTIONS.win], rejected, ms: performance.now() - t0 };
}

export { legalActions, fullIdx };
