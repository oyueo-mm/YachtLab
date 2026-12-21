/**
 * ADMIN-REPORT-1: renders the aggregate report (GET /api/admin/report, schema yachtdicelab.admin-report v1) as
 * Markdown for an AI assistant, or CSV. Pure — the same JSON the server sent is what the operator previews, copies
 * and downloads. A null value is never printed as 0: it carries its status word (미수집·꺼짐·숨김·표본 부족).
 */
import { toCsv } from "../ui/format";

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

export const REPORT_SECTIONS = [
  { id: "users", label: "이용자" }, { id: "games", label: "게임" }, { id: "economy", label: "경제" }, { id: "gacha", label: "뽑기" },
  { id: "shop", label: "상점·상품" }, { id: "growth", label: "홍보·성장" }, { id: "behavior", label: "이용 행동·온보딩" }, { id: "ops", label: "운영" },
] as const;

const STATUS_WORD: Record<string, string> = { not_collected: "미수집", disabled: "수집 꺼짐", suppressed: "숨김(소수)", insufficient: "표본 부족" };
const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function fmtValue(m: Pick<ReportMetric, "value" | "unit" | "status">, v: number | null | undefined = m.value): string {
  if (v === null || v === undefined) return STATUS_WORD[m.status] ?? "—";
  if (m.unit === "ratio") return `${nf.format(Math.round(v * 10_000) / 100)}%`;
  return nf.format(v) + (m.status === "zero" ? " (실제 0)" : "");
}
const fmtChange = (m: ReportMetric) => (m.change === undefined || m.change === null ? "" : m.unit === "ratio" ? `${m.change >= 0 ? "+" : ""}${nf.format(Math.round(m.change * 10_000) / 100)}%p` : `${m.change >= 0 ? "+" : ""}${nf.format(m.change)}${m.changePct !== null && m.changePct !== undefined ? ` (${m.changePct >= 0 ? "+" : ""}${nf.format(Math.round(m.changePct * 1000) / 10)}%)` : ""}`);
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

/** Subset of a report for the sections the operator ticked (the server already filters; this also drops unticked groups). */
export function pickSections(r: ReportJson, ids: string[]): ReportJson {
  const keep = new Set(ids);
  return { ...r, sections: r.sections.filter((s) => keep.has(s)), metrics: r.metrics.filter((m) => keep.has(m.section)), groups: r.groups.filter((g) => keep.has(g.section)) };
}

export function toMarkdown(r: ReportJson): string {
  const L: string[] = [];
  const cur = r.period, prev = r.previousPeriod;
  L.push(`# YachtDiceLab 운영 통계 보고서`, "");
  L.push("> 이 보고서는 서비스 운영자가 관리자 화면에서 만든 **집계 통계**입니다. 개인 식별 정보는 없습니다. 아래 \"읽는 법\"의 상태 구분을 지켜 분석해 주세요. 특히 **미수집·수집 꺼짐은 0이 아닙니다.** 값이 없는 항목으로 결론을 내리지 말고, 필요한 추가 데이터가 있으면 알려 주세요.", "");
  L.push(`- 스키마: ${r.schema} v${r.schemaVersion}`);
  L.push(`- 생성: ${r.generatedAtKst} (KST) / ${r.generatedAt} (UTC)`);
  L.push(`- 조회 기간: ${cur.from} ~ ${cur.to} (${cur.days}일, KST 일 단위)`);
  L.push(`- 비교 기간: ${prev ? `${prev.from} ~ ${prev.to} (${prev.days}일)` : "없음"}`);
  L.push(`- 데이터 기준 시각: ${r.dataAsOf}`);
  L.push(`- 포함 구획: ${r.sections.map((s) => r.sectionLabels[s] ?? s).join(", ")}`, "");
  L.push("## 읽는 법", "", "**상태**", ...Object.entries(r.statusLegend).map(([k, v]) => `- \`${k}\`: ${v}`), "", "**근거(basis)**", ...Object.entries(r.basisLegend).filter(([k]) => k !== "none").map(([k, v]) => `- \`${k}\`: ${v}`), "");
  L.push("## 데이터 수집 범위", "", "```json", JSON.stringify(r.collection, null, 2), "```", "");
  L.push("## 개인정보·집계 원칙", "", "```json", JSON.stringify(r.privacy, null, 2), "```", "");
  L.push("## 지표 정의 문서", "", ...r.references.definitions.map((d) => `- ${d}`), `- 캠페인 코드 등록부: ${r.references.campaignRegistry}`, "");
  const groupTitle = new Map(r.groups.map((g) => [g.id, g]));
  for (const s of r.sections) {
    L.push(`## ${r.sectionLabels[s] ?? s}`, "");
    const ms = r.metrics.filter((m) => m.section === s);
    const solo = ms.filter((m) => !m.group);
    const row = (m: ReportMetric) => `| ${cell(m.label)} | ${cell(fmtValue(m))} | ${prev ? cell(m.previous !== undefined ? fmtValue(m, m.previous) : "") : ""} | ${cell(fmtChange(m))} | ${m.status} | ${m.basis === "none" ? "" : m.basis} | ${cell([m.definition, m.denominator != null ? `분모 ${nf.format(m.denominator)}` : "", m.since ? `집계 시작 ${m.since}` : "", m.note].filter(Boolean).join(" · "))} |`;
    const head = ["| 지표 | 값 | 이전 기간 | 변화 | 상태 | 근거 | 정의·비고 |", "|---|---|---|---|---|---|---|"];
    if (solo.length) L.push(...head, ...solo.map(row), "");
    for (const g of [...new Set(ms.filter((m) => m.group).map((m) => m.group!))]) {
      const info = groupTitle.get(g);
      L.push(`### ${info?.title ?? g}`, "", info ? `${info.definition}` : "", "", ...head, ...ms.filter((m) => m.group === g).map(row), "");
    }
  }
  const sk = Object.entries(r.series);
  if (sk.length) {
    L.push("## 일별 추이", "");
    for (const [k, pts] of sk) L.push(`- \`${k}\`: ${pts.map((p) => `${p.day.slice(5)}=${p.value === null ? (p.status === "suppressed" ? "숨김" : "-") : p.value}`).join(" ")}`);
    L.push("");
  }
  L.push("---", "이 보고서는 집계 데이터이며 비공개 운영 정보입니다. 공개 저장소·게시판에 붙여 넣지 마세요.", "");
  return L.join("\n");
}

export function reportToCsv(r: ReportJson): string {
  const cols = ["section", "group", "id", "label", "value", "unit", "status", "basis", "previous", "change", "change_pct", "denominator", "since", "definition", "note"];
  return toCsv(cols, r.metrics.map((m) => [m.section, m.group ?? "", m.id, m.label, m.value, m.unit, m.status, m.basis, m.previous ?? "", m.change ?? "", m.changePct ?? "", m.denominator ?? "", m.since ?? "", m.definition ?? "", m.note ?? ""]));
}

export const reportFileName = (r: ReportJson, ext: string) => `yachtdicelab-report_${r.period.from}_${r.period.to}.${ext}`;
