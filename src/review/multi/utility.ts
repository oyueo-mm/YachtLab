// MULTI-REVIEW-1 (research prototype): how good is a final score for one seat, given the other seats'
// final-score distributions (independent: separate dice, each continuing as DP Expert).
//
// Metrics (all "larger is better" for the optimiser):
//   share  tie-shared win credit: 1 for sole first place, 1/k for a k-way tie for first, 0 otherwise.
//          Sums to 1 over seats, equals the 1:1 win credit (win 1, tie 0.5) for two seats.
//   sole   P(sole first place); a tie for first counts 0 (the online win definition: a shared first is a draw).
//   half   P(sole first) + 0.5 P(shared first)  (the 1:1 convention applied literally; does not sum to 1 for N>2)
//   rank   -E[rank] with the average rank over ties.
export const SCORE_MAX = 340;
export type Metric = "share" | "sole" | "half" | "rank";
export const metrics: Metric[] = ["share", "sole", "half", "rank"];

/** A seat's final score distribution: total + future gain `pmf[g]`. */
export type FinalDist = { base: number; pmf: ArrayLike<number> };

/** Absolute probability mass `p[y]`, strictly-below `below[y] = P(Y < y)` and `atMost[y]` for y in 0..SCORE_MAX. */
function tables(d: FinalDist) {
  const p = new Float64Array(SCORE_MAX + 2), below = new Float64Array(SCORE_MAX + 2);
  for (let g = 0; g < d.pmf.length; g++) {
    const y = d.base + g;
    if (y >= 0 && y <= SCORE_MAX) p[y] += d.pmf[g];
  }
  let acc = 0;
  for (let y = 0; y <= SCORE_MAX + 1; y++) { below[y] = acc; acc += p[y]; }
  return { p, below };
}

/** Utility of finishing with total X (index X) against independent opponents. */
export function opponentUtility(opponents: FinalDist[], metric: Metric, out = new Float64Array(SCORE_MAX + 1)): Float64Array {
  const t = opponents.map(tables);
  const n = opponents.length;
  const poly = new Float64Array(n + 1);
  for (let x = 0; x <= SCORE_MAX; x++) {
    if (metric === "rank") {
      let rank = 1;
      for (const { p, below } of t) rank += 1 - below[x] - p[x] + 0.5 * p[x];
      out[x] = -rank;
      continue;
    }
    // poly[j] = P(no opponent above X and exactly j opponents tie X)
    poly.fill(0); poly[0] = 1;
    let used = 0;
    for (const { p, below } of t) {
      for (let j = used + 1; j >= 0; j--) poly[j] = poly[j] * below[x] + (j > 0 ? poly[j - 1] * p[x] : 0);
      used++;
    }
    if (metric === "sole") out[x] = poly[0];
    else if (metric === "share") { let s = 0; for (let j = 0; j <= n; j++) s += poly[j] / (j + 1); out[x] = s; }
    else { let tied = 0; for (let j = 1; j <= n; j++) tied += poly[j]; out[x] = poly[0] + 0.5 * tied; }
  }
  return out;
}

/** E[u(base + G)] for a future-gain distribution. */
export function expectUtility(u: Float64Array, base: number, pmf: ArrayLike<number>): number {
  let s = 0;
  for (let g = 0; g < pmf.length; g++) {
    const x = base + g;
    s += pmf[g] * u[x > SCORE_MAX ? SCORE_MAX : x < 0 ? 0 : x];
  }
  return s;
}

/** Standing of every seat when all seats continue as DP Expert from their current cards. */
export type SeatStanding = { seat: number; sole: number; shared: number; share: number; expectedRank: number; rank: number[]; mean: number; sd: number };
export function standings(seats: FinalDist[]): SeatStanding[] {
  const n = seats.length;
  const t = seats.map(tables);
  return seats.map((d, s): SeatStanding => {
    const rank = new Float64Array(n);
    let sole = 0, shared = 0, share = 0, er = 0, mean = 0, m2 = 0;
    for (let g = 0; g < d.pmf.length; g++) {
      const w = d.pmf[g];
      if (!w) continue;
      const x = d.base + g;
      mean += w * x; m2 += w * x * x;
      // joint law of (#above, #tied) over independent opponents
      let state = new Float64Array(n * n); state[0] = 1;
      let seen = 0;
      for (let o = 0; o < n; o++) {
        if (o === s) continue;
        const { p, below } = t[o];
        const next = new Float64Array(n * n);
        const lt = x > SCORE_MAX ? 1 : below[x], eq = x > SCORE_MAX ? 0 : p[x], gt = Math.max(0, 1 - lt - eq);
        for (let a = 0; a <= seen; a++) for (let j = 0; a + j <= seen; j++) {
          const m = state[a * n + j];
          if (!m) continue;
          next[a * n + j] += m * lt;
          next[(a + 1) * n + j] += m * gt;
          next[a * n + j + 1] += m * eq;
        }
        state = next; seen++;
      }
      for (let a = 0; a < n; a++) for (let j = 0; a + j < n; j++) {
        const m = state[a * n + j] * w;
        if (!m) continue;
        rank[a] += m; // competition rank = 1 + #above
        if (a === 0) { if (j === 0) sole += m; else shared += m; share += m / (j + 1); }
        er += m * (1 + a + j / 2);
      }
    }
    return { seat: s, sole, shared, share, expectedRank: er, rank: [...rank], mean, sd: Math.sqrt(Math.max(0, m2 - mean * mean)) };
  });
}
