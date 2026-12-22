/** ADMIN-REPORT-1 report JSON types. Kept free of DOM-dependent imports so the Worker build can use them. */
export type ReportMetric = {
  id: string; section: string; group?: string; label: string; unit: string; value: number | null; status: string; basis: string;
  previous?: number | null; change?: number | null; changePct?: number | null; denominator?: number | null; since?: string | null; definition?: string; note?: string;
};
export type ReportJson = {
  schema: string; schemaVersion: number; generatedAt: string; generatedAtKst: string; timezone: string;
  period: { from: string; to: string; days: number }; previousPeriod: { from: string; to: string; days: number } | null; dataAsOf: string;
  audience?: { selected: string; note: string };
  sections: string[]; sectionLabels: Record<string, string>;
  collection: Record<string, unknown>; statusLegend: Record<string, string>; basisLegend: Record<string, string>; privacy: Record<string, unknown>;
  references: { definitions: string[]; campaignRegistry: string };
  groups: { id: string; section: string; title: string; definition: string }[]; metrics: ReportMetric[]; series: Record<string, { day: string; value: number | null; status: string }[]>;
};

