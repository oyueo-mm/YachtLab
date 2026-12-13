import type { RunsFile } from "./types";

/**
 * ART-PIPELINE-1: neuron use by model, size and asset, from the per-call log in runs.json. The numbers are the pipeline's own ESTIMATES (price page
 * figures times the calibration factors in providers.ts); Cloudflare's dashboard total is the truth. `calibration` compares the two: give the dashboard
 * figure for a model and it prints the factor that would make the estimate match.
 */
export type UsageRow = { key: string; calls: number; retries: number; errors: number; neurons: number };

export function usageReport(files: RunsFile[], by: "model" | "size" | "asset"): UsageRow[] {
  const rows = new Map<string, UsageRow>();
  for (const f of files) for (const r of f.runs) for (const [model, w, h, refs, tag, n, outcome] of r.calls ?? []) {
    const key = by === "model" ? model : by === "size" ? `${model} ${w}x${h}${refs ? ` +${refs}ref` : ""}` : tag.replace(/-\d+$/, "");
    const row = rows.get(key) ?? { key, calls: 0, retries: 0, errors: 0, neurons: 0 };
    row.calls++; row.neurons += n;
    if (outcome === "retry") row.retries++;
    if (outcome === "error") row.errors++;
    rows.set(key, row);
  }
  return [...rows.values()].map((r) => ({ ...r, neurons: Math.round(r.neurons) })).sort((a, b) => b.neurons - a.neurons);
}

/** Factor that moves a model's estimate onto the dashboard figure (null when the log has no calls of that model). */
export function calibration(files: RunsFile[], model: string, dashboardNeurons: number): number | null {
  const est = usageReport(files, "model").find((r) => r.key === model)?.neurons ?? 0;
  return est > 0 ? Math.round((dashboardNeurons / est) * 100) / 100 : null;
}
