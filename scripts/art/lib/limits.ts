import type { GenResult, ProviderCaps, RunRecord, RunsFile } from "./types";

/**
 * ART-PIPELINE-1: hard limits on how much a run may generate and spend. The limits file is committed (art-pipeline/limits.json) and read at the
 * start of every run; the counters come from the run history (art-packs/<theme>/runs.json) so there is no second ledger to keep in step.
 * Paid providers are refused unless the limits file gives a budget > 0 AND the environment carries the explicit approval flag: a free quota can
 * never turn into a bill by a configuration slip.
 */
export type Limits = {
  maxImagesPerRun: number;
  maxImagesPerDay: number;
  maxRetriesPerAsset: number;
  /** Pictures scoring below this (0..1) are improved by retrying with the failed checks added to the prompt. 0 = off. */
  qualityTarget: number;
  /** A candidate under this measured score (or one whose render check found problems) is not put into the lab. Objective problems only; taste is the OWNER's. */
  publishMinScore: number;
  /** Retries spent only on improvement (not on hard failures) in one run, so quality chasing cannot eat the whole image budget. */
  maxImproveRetriesPerRun: number;
  maxUsdPerRun: number;
  maxUsdPerDay: number;
  maxNeuronsPerDay: number;
  candidatesPerRun: number;
  seedsPerDirection: number;
  judge: { enabled: boolean; maxCallsPerRun: number; model: string };
  budget: { candidateMB: number; themeMB: number; textureMB: number };
};

export const DEFAULT_LIMITS: Limits = {
  maxImagesPerRun: 80,
  maxImagesPerDay: 150,
  maxRetriesPerAsset: 2,
  qualityTarget: 0.75,
  publishMinScore: 0.65,
  maxImproveRetriesPerRun: 12,
  maxUsdPerRun: 0,
  maxUsdPerDay: 0,
  maxNeuronsPerDay: 9000,
  candidatesPerRun: 3,
  seedsPerDirection: 2,
  judge: { enabled: false, maxCallsPerRun: 12, model: "claude-haiku-5-5" },
  budget: { candidateMB: 8, themeMB: 40, textureMB: 48 },
};

export function parseLimits(raw: unknown): Limits {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<Limits>;
  const n = (v: unknown, d: number, lo = 0, hi = 1e9) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const j = (o.judge ?? {}) as Partial<Limits["judge"]>;
  const b = (o.budget ?? {}) as Partial<Limits["budget"]>;
  return {
    maxImagesPerRun: n(o.maxImagesPerRun, DEFAULT_LIMITS.maxImagesPerRun, 1, 500),
    maxImagesPerDay: n(o.maxImagesPerDay, DEFAULT_LIMITS.maxImagesPerDay, 1, 2000),
    maxRetriesPerAsset: n(o.maxRetriesPerAsset, DEFAULT_LIMITS.maxRetriesPerAsset, 0, 5),
    qualityTarget: n(o.qualityTarget, DEFAULT_LIMITS.qualityTarget, 0, 1),
    publishMinScore: n(o.publishMinScore, DEFAULT_LIMITS.publishMinScore, 0, 1),
    maxImproveRetriesPerRun: n(o.maxImproveRetriesPerRun, DEFAULT_LIMITS.maxImproveRetriesPerRun, 0, 100),
    maxUsdPerRun: n(o.maxUsdPerRun, 0),
    maxUsdPerDay: n(o.maxUsdPerDay, 0),
    maxNeuronsPerDay: n(o.maxNeuronsPerDay, DEFAULT_LIMITS.maxNeuronsPerDay, 0, 1e7),
    candidatesPerRun: n(o.candidatesPerRun, DEFAULT_LIMITS.candidatesPerRun, 1, 6),
    seedsPerDirection: n(o.seedsPerDirection, DEFAULT_LIMITS.seedsPerDirection, 1, 6),
    judge: { enabled: j.enabled === true, maxCallsPerRun: n(j.maxCallsPerRun, 12, 0, 100), model: typeof j.model === "string" && j.model ? j.model : DEFAULT_LIMITS.judge.model },
    budget: { candidateMB: n(b.candidateMB, 8, 1, 100), themeMB: n(b.themeMB, 40, 1, 500), textureMB: n(b.textureMB, 48, 1, 500) },
  };
}

/**
 * What this UTC day already used, summed over every theme's run history. Workers AI's free quota resets at 00:00 UTC, so the ledger counts from the
 * start of the UTC day rather than a sliding 24 hours (which would hold a stopped run back for hours after the quota is fresh).
 */
export function usedToday(files: RunsFile[], now: number): { images: number; neurons: number; usd: number } {
  const d = new Date(now), since = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  let images = 0, neurons = 0, usd = 0;
  for (const f of files) for (const r of f.runs) {
    if (Date.parse(r.at) >= since) { images += r.counts.generated + r.counts.retries; neurons += r.neurons; usd += r.usd; }
  }
  return { images, neurons, usd };
}

export class LimitError extends Error {}
/** The provider itself refused: its free allocation is used up (HTTP 429). Not a local limit, so the run stops at once and nothing is charged for the refused call. */
export class QuotaExhaustedError extends LimitError {}

/** Counts one run's generation calls against the limits; every call goes through `charge` before the provider is asked. */
export class Meter {
  generated = 0;
  retries = 0;
  failed = 0;
  judgeCalls = 0;
  neurons = 0;
  usd = 0;
  constructor(readonly limits: Limits, private readonly before: { images: number; neurons: number; usd: number }) {}

  /** Throws LimitError when one more call would pass a limit. `estimate` is the cost estimate of the call. */
  charge(caps: ProviderCaps, rawEstimate: { neurons: number; usd: number }, isRetry: boolean) {
    const L = this.limits;
    // a free-quota call is measured in neurons only: its dollar equivalent is not spending (nothing is billed inside the quota), so it never meets the usd limits
    const estimate = { neurons: rawEstimate.neurons, usd: caps.paid ? rawEstimate.usd : 0 };
    if (caps.paid) {
      if (L.maxUsdPerRun <= 0 || L.maxUsdPerDay <= 0) throw new LimitError(`Provider ${caps.id} is paid but the limits file allows no spending (maxUsdPerRun/maxUsdPerDay = 0). Paid use needs the OWNER's approval.`);
      if (process.env.ART_PIPELINE_PAID_APPROVED !== "1") throw new LimitError(`Provider ${caps.id} is paid: set ART_PIPELINE_PAID_APPROVED=1 only after the OWNER approved the spending.`);
    }
    const n = this.generated + this.retries;
    if (n + 1 > L.maxImagesPerRun) throw new LimitError(`Run limit reached: ${L.maxImagesPerRun} images.`);
    if (this.before.images + n + 1 > L.maxImagesPerDay) throw new LimitError(`Daily limit reached: ${L.maxImagesPerDay} images in 24 hours.`);
    if (caps.billing === "free-quota" && this.before.neurons + this.neurons + estimate.neurons > L.maxNeuronsPerDay) throw new LimitError(`Free quota guard: ${L.maxNeuronsPerDay} neurons in 24 hours would be passed.`);
    if (this.usd + estimate.usd > L.maxUsdPerRun) throw new LimitError(`Run spending limit reached ($${L.maxUsdPerRun}).`);
    if (this.before.usd + this.usd + estimate.usd > L.maxUsdPerDay) throw new LimitError(`Daily spending limit reached ($${L.maxUsdPerDay}).`);
    if (isRetry) this.retries++; else this.generated++;
    this.neurons += estimate.neurons;
    this.usd += estimate.usd;
  }

  /** The provider refused the call (no picture was made, nothing was billed): take the charge back. */
  refund(caps: ProviderCaps, rawEstimate: { neurons: number; usd: number }, isRetry: boolean) {
    if (isRetry) this.retries = Math.max(0, this.retries - 1); else this.generated = Math.max(0, this.generated - 1);
    this.neurons = Math.max(0, this.neurons - rawEstimate.neurons);
    this.usd = Math.max(0, this.usd - (caps.paid ? rawEstimate.usd : 0));
  }

  /** The provider answered with its own usage figure: replace the estimate. */
  settle(caps: ProviderCaps, estimate: { neurons: number; usd: number }, actual: Pick<GenResult, "neurons" | "usd">) {
    this.neurons += actual.neurons - estimate.neurons;
    this.usd += caps.paid ? actual.usd - estimate.usd : 0;
  }

  record(): Pick<RunRecord, "counts" | "neurons" | "usd"> {
    return { counts: { generated: this.generated, retries: this.retries, failed: this.failed, judgeCalls: this.judgeCalls }, neurons: Math.round(this.neurons * 100) / 100, usd: Math.round(this.usd * 1e6) / 1e6 };
  }
}
