// AI-MULTI-1 light rank-aware policy (JS reference for mobile cost and porting).
// Same algorithm as training/multi/multi.c policies gwin/grank/gmix: one-turn exact search inside the turn,
// leaf = E[utility(own final, opponents' finals)], every future score ~ Normal(mean = DP table V, var = DP variance table).
// Inputs are injected (no imports) so the file runs unchanged in Node and in a browser page.
// Policies see only scorecards and the current dice; nothing reads the dice RNG (D-004).
export function createRankLight({ kernel, V, VAR }) {
  const SMAX = 400;
  const { children, holds, points, probabilities } = kernel;
  const maxUpperLeft = (mask) => { let m = 0; for (let c = 0; c < 6; c++) if (mask & (1 << c)) m += 5 * (c + 1); return m; };
  const canonU = (mask, u) => (u < 63 && u + maxUpperLeft(mask) < 63 ? 63 : u);
  const bonus = (u, c, p) => (c < 6 && u < 63 && u + p >= 63 ? 35 : 0);
  const nextU = (u, c, p) => (c < 6 ? Math.min(63, u + p) : u);
  // erfc with relative error < 1.2e-7 (Numerical Recipes erfcc)
  function erfc(x) {
    const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r;
  }
  const phi = (x) => 0.5 * erfc(-x / Math.SQRT2);
  function normalPmf(mu, variance, out) {
    out.fill(0);
    const sd = Math.sqrt(Math.max(0, variance));
    if (sd < 1e-9) { out[Math.round(mu)] = 1; return out; }
    const lo = Math.max(0, Math.floor(mu - 8 * sd)), hi = Math.min(SMAX - 1, Math.ceil(mu + 8 * sd));
    let tot = 0, prev = phi((lo - 0.5 - mu) / sd);
    for (let x = lo; x <= hi; x++) { const cur = phi((x + 0.5 - mu) / sd); out[x] = cur - prev; tot += out[x]; prev = cur; }
    for (let x = lo; x <= hi; x++) out[x] /= tot;
    return out;
  }
  const finalPmf = (p, out) => {
    if (p.mask === 0) { out.fill(0); out[p.total] = 1; return out; }
    const s = p.mask * 64 + p.u; return normalPmf(p.total + V[s], VAR[s], out);
  };
  // util: "win" = P(sole first); "rank" = -E[players above]; "mix" = P(sole first) - 0.1 E[players above]
  function utilityCurve(util, opponents) {
    const G = new Float64Array(SMAX), less = [], gt = [], tmp = new Float64Array(SMAX);
    for (const o of opponents) {
      finalPmf(o, tmp);
      const l = new Float64Array(SMAX), g = new Float64Array(SMAX); let c = 0;
      for (let x = 0; x < SMAX; x++) { l[x] = c; c += tmp[x]; g[x] = Math.max(0, 1 - c); }
      less.push(l); gt.push(g);
    }
    for (let x = 0; x < SMAX; x++) {
      let w = 1, a = 0;
      for (let j = 0; j < less.length; j++) { w *= less[j][x]; a += gt[j][x]; }
      G[x] = util === "win" ? w : util === "rank" ? -a : w - 0.1 * a;
    }
    return G;
  }
  function chance(full) {
    const e = new Float64Array(462);
    for (let d = 0; d < 252; d++) e[210 + d] = full[d];
    for (let h = 209; h >= 0; h--) { const ch = children[h]; e[h] = (e[ch[0]] + e[ch[1]] + e[ch[2]] + e[ch[3]] + e[ch[4]] + e[ch[5]]) / 6; }
    return e;
  }
  /** Turn plan for `me` against `opponents` (all {mask,u,total}; mask = open categories, u = upper capped at 63). */
  function plan(me, opponents, util = "win") {
    const G = utilityCurve(util, opponents), fut = new Float64Array(SMAX);
    const memo = new Map();
    const stop = new Float64Array(252), cat = new Int8Array(252);
    for (let d = 0; d < 252; d++) {
      let best = -Infinity, bc = -1;
      for (let c = 0; c < 12; c++) {
        if (!(me.mask & (1 << c))) continue;
        const p = points[d][c], key = c * 64 + p;
        let v = memo.get(key);
        if (v === undefined) {
          const cm = me.mask ^ (1 << c), cu = canonU(cm, nextU(me.u, c, p)), inc = p + bonus(me.u, c, p), s = me.total + inc;
          if (cm === 0) v = G[s];
          else {
            const st = cm * 64 + cu; normalPmf(V[st], VAR[st], fut);
            v = 0; for (let f = 0; f + s < SMAX; f++) if (fut[f]) v += fut[f] * G[s + f];
          }
          v += 1e-9 * (inc + V[cm * 64 + cu]);
          memo.set(key, v);
        }
        if (v > best) { best = v; bc = c; }
      }
      stop[d] = best; cat[d] = bc;
    }
    const step = (values) => {
      const e = chance(values), v = new Float64Array(252), pick = new Int16Array(252);
      for (let d = 0; d < 252; d++) {
        let b = stop[d], bp = -1;
        for (const h of holds[d]) { if (h >= 210) continue; if (e[h] > b) { b = e[h]; bp = h; } }
        v[d] = b; pick[d] = bp;
      }
      return { e, v, pick };
    };
    const one = step(stop), two = step(one.v);
    let value = 0; for (let d = 0; d < 252; d++) value += probabilities[d] * two.v[d];
    return { cat, p1: one.pick, p2: two.pick, value };
  }
  return { plan, canonU };
}
