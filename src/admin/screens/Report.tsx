import { useMemo, useState } from "react";
import { useAdminAction, useLoad, type Ctx } from "../core";
import { Badge, Button, Callout, Card, Checkbox, ErrorState, Loading, TextInput, PageHeader, PeriodPicker, Segmented, UpdatedAt, useToast } from "../ui/components";
import { usePeriod } from "../ui/period";
import { AudienceBar, useAudience } from "./audience";
import { compactReport, selectView, type ReportView } from "../report/shape";
import { pickSections, REPORT_SECTIONS, reportFileName, reportToCsv, toMarkdown, type ReportJson } from "../report/format";
import "./screens.css";

/**
 * ADMIN-REPORT-1: operator statistics as one aggregate report for ChatGPT / Claude. The operator previews exactly what
 * will be copied or downloaded; nothing is sent anywhere by the console (copy / file only). Data: GET /api/admin/report.
 */
type View = "markdown" | "json";
const save = (name: string, text: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

type TokenRow = { id: string; label: string; createdAt: number; expiresAt: number; revokedAt: number | null; lastUsed: number | null; uses: number; status: "active" | "revoked" | "expired" };
const day = (t: number | null) => (t ? new Date(t + 9 * 3600_000).toISOString().slice(0, 16).replace("T", " ") : "-");

/** STATS-TOKEN-1: owner-only management of read-only statistics tokens (aggregate report only). The secret is shown once and never stored. */
function StatsTokens({ ctx }: { ctx: Ctx }) {
  const { data, error, reload } = useLoad<{ tokens: TokenRow[]; limits: { max: number; maxDays: number; defaultDays: number; perDay: number; perMinute: number } }>(ctx, "/api/admin/stats-tokens");
  const [label, setLabel] = useState("cloud-analysis");
  const [days, setDays] = useState("30");
  const [shown, setShown] = useState<string | null>(null);
  const act = useAdminAction(`${label}|${days}`);
  const create = () => void act.run<{ token: string }>("/api/admin/stats-tokens", { label, days: Number(days) }, { success: "통계 토큰을 만들었어요", done: (r) => { setShown(r.token); reload(); } });
  const revoke = (id: string) => void act.run("/api/admin/stats-tokens/revoke", { id }, { success: "토큰을 폐기했어요", done: reload });
  const revokeAll = () => void act.run("/api/admin/stats-tokens/revoke-all", {}, { success: "모든 토큰을 폐기했어요", done: reload });
  return (
    <Card title="통계 읽기 토큰" description="클라우드 환경이 PC·브라우저 없이 집계 보고서만 읽는 토큰이에요. 개인정보·회원 정보·쓰기·다른 관리자 기능에는 닿지 않아요.">
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          <div className="ui-row ui-wrap ui-gap-3">
            <TextInput aria-label="토큰 이름" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
            <TextInput aria-label="유효 일수" inputMode="numeric" style={{ width: 80 }} value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} />
            <Button variant="primary" loading={act.busy} onClick={create}>토큰 만들기</Button>
            <Button onClick={revokeAll} disabled={act.busy || !data?.tokens.some((t) => t.status === "active")}>모두 폐기</Button>
          </div>
          <p className="ui-muted" style={{ marginTop: 8 }}>
            동시 {data?.limits.max ?? 3}개 · 최대 {data?.limits.maxDays ?? 90}일 · 토큰당 하루 {data?.limits.perDay ?? 200}회·분당 {data?.limits.perMinute ?? 12}회. 만들기·폐기는 패스키 확인이 필요해요.
          </p>
          {shown ? (
            <Callout tone="warn" title="지금 한 번만 보여요. 저장소·채팅·로그에 붙여 넣지 마세요.">
              <textarea readOnly aria-label="새 토큰" className="ui-input" style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 12 }} rows={2} value={shown} onFocus={(e) => e.currentTarget.select()} />
              <Button size="sm" onClick={() => setShown(null)}>숨기기</Button>
            </Callout>
          ) : null}
          <ul className="ui-list" style={{ marginTop: 8 }}>
            {(data?.tokens ?? []).map((t) => (
              <li key={t.id} className="ui-row ui-wrap ui-gap-2">
                <Badge tone={t.status === "active" ? "ok" : "neutral"}>{t.status === "active" ? "사용 중" : t.status === "revoked" ? "폐기됨" : "만료"}</Badge>
                <span>{t.label}</span>
                <span className="ui-muted">만료 {day(t.expiresAt)} · 마지막 사용 {day(t.lastUsed)} · {t.uses}회</span>
                {t.status === "active" ? <Button size="sm" onClick={() => revoke(t.id)} disabled={act.busy}>폐기</Button> : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

export function Report({ ctx }: { ctx: Ctx }) {
  const [period, setPeriod] = usePeriod();
  const [picked, setPicked] = useState<string[]>(REPORT_SECTIONS.map((s) => s.id));
  const [compare, setCompare] = useState(true);
  const [view, setView] = useState<View>("markdown");
  const [audience, setAudience] = useAudience();
  const [shape, setShape] = useState<ReportView>("full");
  const [compact, setCompact] = useState(true);
  const toast = useToast();
  const q = `/api/admin/report?from=${period.from}&to=${period.to}&compare=${compare ? 1 : 0}&sections=${picked.join(",")}&audience=${audience}`;
  const { data, error, loading, at, reload } = useLoad<ReportJson>(ctx, picked.length ? q : null);
  const shown = useMemo(() => (data ? selectView(pickSections(data, picked), shape) : null), [data, picked, shape]);
  const md = useMemo(() => (shown ? toMarkdown(shown) : ""), [shown]);
  const json = useMemo(() => (shown ? (compact ? JSON.stringify(compactReport(shown)) : JSON.stringify(shown, null, 2)) : ""), [shown, compact]);
  const toggle = (id: string, on: boolean) => setPicked((p) => (on ? REPORT_SECTIONS.map((s) => s.id).filter((x) => x === id || p.includes(x)) : p.filter((x) => x !== id)));
  const copy = async () => {
    try { await navigator.clipboard.writeText(md); toast({ tone: "ok", title: "AI 분석용 보고서를 복사했어요", body: "붙여 넣기 전에 아래 미리보기를 확인해 주세요." }); }
    catch { toast({ tone: "danger", title: "복사하지 못했어요", body: "브라우저가 클립보드 접근을 막았어요. 미리보기를 직접 선택해 복사해 주세요." }); }
  };
  const counts = shown ? shown.metrics.reduce((a, m) => ({ ...a, [m.status]: (a[m.status] ?? 0) + 1 }), {} as Record<string, number>) : {};
  return (
    <>
      <PageHeader title="통계 내보내기" description="운영 통계를 AI 분석용 보고서로 복사하거나 내려받아요. 집계 값만 담고, 복사·다운로드 외에 어디로도 보내지 않아요."
        meta={<UpdatedAt at={at} basis="KST 일 단위 · 0과 미수집·꺼짐을 구분해 표시" />}
        actions={<><PeriodPicker value={period} onChange={setPeriod} /><Button icon="refresh" loading={loading && !!data} onClick={reload}>다시 만들기</Button></>} />
      <Card title="포함할 구획" description="선택한 구획만 보고서에 들어가요.">
        <div className="ui-row ui-wrap ui-gap-3">
          {REPORT_SECTIONS.map((s) => <Checkbox key={s.id} checked={picked.includes(s.id)} onChange={(v) => toggle(s.id, v)} label={s.label} />)}
          <Checkbox checked={compare} onChange={setCompare} label="이전 기간과 비교" hint="같은 길이의 바로 앞 기간" />
        </div>
        <div className="ui-row ui-wrap ui-gap-3" style={{ marginTop: 12 }}>
          <AudienceBar value={audience} onChange={setAudience} />
          <Segmented<ReportView> label="내용" size="sm" value={shape} onChange={setShape} options={[{ value: "full", label: "전체" }, { value: "summary", label: "핵심 요약" }, { value: "changes", label: "변경분만" }]} />
          <Checkbox checked={compact} onChange={setCompact} label="JSON 압축(AI용)" hint="반복되는 정의·비고를 한 번만 싣고 일별 추이를 한 줄로" />
        </div>
      </Card>
      {ctx.admin.role === "owner" ? <StatsTokens ctx={ctx} /> : null}
      {!picked.length ? <Callout tone="warn" title="구획을 하나 이상 선택해 주세요." />
        : error && !data ? <ErrorState message={error} onRetry={reload} />
        : !shown ? <Loading rows={6} /> : (
          <Card title="미리보기" description="아래 내용이 그대로 복사·다운로드돼요. 외부 AI에 붙여 넣기 전에 확인하세요."
            actions={<>
              <Button variant="primary" icon="copy" onClick={() => void copy()}>AI 분석용 복사</Button>
              <Button icon="download" onClick={() => save(reportFileName(shown, "md"), md, "text/markdown;charset=utf-8")}>Markdown</Button>
              <Button icon="download" onClick={() => save(reportFileName(shown, "json"), json, "application/json")}>JSON</Button>
              <Button icon="download" onClick={() => save(reportFileName(shown, "csv"), reportToCsv(shown), "text/csv;charset=utf-8")}>CSV</Button>
            </>}>
            <div className="ui-row ui-wrap ui-gap-2" style={{ marginBottom: 12 }}>
              <Segmented<View> label="보기" size="sm" value={view} onChange={setView} options={[{ value: "markdown", label: "Markdown" }, { value: "json", label: "JSON" }]} />
              <Badge tone="ok">측정 {(counts.measured ?? 0) + (counts.zero ?? 0)}</Badge>
              <Badge tone="neutral">미수집 {counts.not_collected ?? 0}</Badge>
              <Badge tone="neutral">꺼짐 {counts.disabled ?? 0}</Badge>
              <Badge tone="warn">숨김 {counts.suppressed ?? 0}</Badge>
              <Badge tone="neutral">표본 부족 {counts.insufficient ?? 0}</Badge>
            </div>
            <textarea readOnly aria-label="보고서 미리보기" className="ui-input" style={{ width: "100%", minHeight: 360, fontFamily: "ui-monospace, monospace", fontSize: 12 }} value={view === "markdown" ? md : json} />
            <p className="ui-muted" style={{ marginTop: 8 }}>이메일·계정 식별값·IP·닉네임은 담지 않아요. 5 미만 소수 셀은 숨기고, 이 보고서는 공개 저장소에 올리지 마세요.</p>
          </Card>
        )}
    </>
  );
}
