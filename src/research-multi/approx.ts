// MULTI-REVIEW-1 (research prototype): cheaper stand-ins for the exact PMF bank, to measure how much accuracy they cost.
import { UPPER_CAP } from "../research-v5/kernel";
import type { PmfSource } from "../review/multi/review";

const popcount = (m: number) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
const erf = (x: number) => { // Abramowitz-Stegun 7.1.26, |error| < 1.5e-7
  const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
};
const Phi = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

/** Mean and variance of a PMF. */
export function moments(p: ArrayLike<number>) {
  let m = 0, m2 = 0;
  for (let g = 0; g < p.length; g++) { m += g * p[g]; m2 += g * g * p[g]; }
  return { mean: m, variance: Math.max(0, m2 - m * m) };
}

/** Moment-matched discretised normal over g >= 0 (what a 1 MB mean+variance table could give). */
export class GaussianPmf implements PmfSource {
  private cache = new Map<number, Float64Array>();
  constructor(private exact: PmfSource) {}
  get(mask: number, upper: number) {
    const key = mask * 64 + Math.min(UPPER_CAP, upper);
    let hit = this.cache.get(key);
    if (!hit) {
      const { mean, variance } = moments(this.exact.get(mask, upper));
      const sd = Math.sqrt(variance);
      if (sd < 1e-9) { hit = new Float64Array(Math.round(mean) + 1); hit[Math.round(mean)] = 1; }
      else {
        const len = Math.ceil(mean + 6 * sd) + 1;
        hit = new Float64Array(len);
        let total = 0;
        for (let g = 0; g < len; g++) { hit[g] = Phi((g + 0.5 - mean) / sd) - Phi((g - 0.5 - mean) / sd); total += hit[g]; }
        for (let g = 0; g < len; g++) hit[g] /= total;
      }
      this.cache.set(key, hit);
    }
    return hit;
  }
}

/** Exact PMF when at most `k` categories remain (a small bank), Gaussian otherwise. */
export class LastKPmf implements PmfSource {
  private gauss: GaussianPmf;
  constructor(private exact: PmfSource, readonly k: number) { this.gauss = new GaussianPmf(exact); }
  get(mask: number, upper: number) { return popcount(mask) <= this.k ? this.exact.get(mask, upper) : this.gauss.get(mask, upper); }
}
