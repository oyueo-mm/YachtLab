/**
 * ADMIN-4G 커뮤니티 관리 (OWNER spec §12): 신고·제재, 이의제기, 사용자 제안.
 * Status tabs with queue counts, list → detail drawer, sanction history with clear 무기한/기간 states, processing
 * history, and a confirmation before final decisions. Sanction rules, permission checks and approval flows are the
 * server's and unchanged (제재는 초안 → 승인, 무기한 정지는 승인 때 입력, 인용은 sanctions.write 필요).
 * Member-written text renders as React text nodes only. Writes go through useAdminAction (D-496).
 */
import { useEffect, useState, type ReactNode } from "react";
import { SanctionForm } from "./Users";
import { useAdminAction, useLoad, type Ctx } from "../core";
import {
  Badge, Button, Callout, Card, Checkbox, ConfirmDialog, CopyButton, DataTable, DateTimeInput, Drawer, EmptyState, ErrorState, Field, FilterBar, FormGrid,
  KeyValue, Loading, NumberInput, PageHeader, Pagination, Row, SearchInput, Segmented, Select, Stack, StatusBadge, Tabs, TextArea, TextInput, UpdatedAt,
  type Column, type StatusMap,
} from "../ui/components";
import { dateTime, num } from "../ui/format";
import { useZone } from "../ui/prefs";

const PAGE = 50;
const DAY = 86_400_000;

/* ----------------------------------------------------------------- vocabularies ----------------------------------------------------------------- */

const REPORT_STATUS: StatusMap = { open: ["접수", "info"], reviewing: ["검토 중", "warn"], resolved: ["조치 완료", "ok"], dismissed: ["기각", "neutral"] };
const REPORT_REASON: Record<string, string> = { cheating: "부정행위", abusive_name: "부적절한 닉네임", harassment: "괴롭힘·욕설", spam: "스팸·도배", inappropriate_post: "부적절한 게시글", other: "기타" };
const SANCTION_KIND: Record<string, string> = { warning: "경고", nickname_reset: "닉네임 초기화", restrict: "이용 제한", suspend: "이용 정지" };
const SANCTION_STATUS: StatusMap = { active: ["적용 중", "danger"], done: ["처리됨", "neutral"], lifted: ["해제", "ok"], expired: ["기간 만료", "neutral"] };
const APPEAL_STATUS: StatusMap = { submitted: ["접수", "info"], reviewing: ["검토 중", "warn"], accepted: ["인용", "ok"], rejected: ["기각", "neutral"] };
export const SG_STATUS = { received: "접수", reviewing: "검토 중", adopted: "채택", in_progress: "개발 중", done: "구현 완료", on_hold: "보류", declined: "미채택" } as const;
export const SG_CATEGORY = { feature: "신규 기능", uiux: "UI/UX 개선", item: "상품 아이디어", mode: "게임 모드", bug: "버그 제보", etc: "기타 건의", security: "보안 취약점(비공개)", privacy: "개인정보·민감 문의(비공개)" } as const;
const SG_TONE: StatusMap = { received: ["접수", "info"], reviewing: ["검토 중", "warn"], adopted: ["채택", "accent"], in_progress: ["개발 중", "accent"], done: ["구현 완료", "ok"], on_hold: ["보류", "neutral"], declined: ["미채택", "neutral"] };

type Sanction = { id: string; user_id: string; kind: string; reason: string; starts_at: number; until: number | null; status: string; report_id?: string | null; lifted_at?: number | null; lift_reason?: string | null };

/** Sanction period in words: 무기한 / 기간(남은 일수) / 즉시 처리(경고·닉네임 초기화). */
export function sanctionPeriod(s: Pick<Sanction, "kind" | "starts_at" | "until" | "status">, zone: "kst" | "utc", now = Date.now()): { text: string; tone: "danger" | "warn" | "neutral" } {
  if (s.kind === "warning" || s.kind === "nickname_reset") return { text: "즉시 처리", tone: "neutral" };
  if (s.until === null) return { text: "무기한", tone: s.status === "active" ? "danger" : "neutral" };
  const left = s.until - now;
  if (s.status === "active" && left > 0) return { text: `${dateTime(s.until, zone)}까지 · ${num(Math.ceil(left / DAY))}일 남음`, tone: "warn" };
  return { text: `${dateTime(s.until, zone)}까지`, tone: "neutral" };
}
const sanctionStatus = (s: Pick<Sanction, "status" | "until">, now = Date.now()) => (s.status === "active" && s.until !== null && s.until <= now ? "expired" : s.status);

/** Member id with copy and a jump to 사용자 관리 (no nickname on these rows: the id tells same-name accounts apart). */
function Member({ ctx, id, label }: { ctx: Ctx; id: string; label?: ReactNode }) {
  return (
    <Row wrap={false}>
      {label && <span>{label}</span>}
      <code>{id}</code><CopyButton value={id} label="회원 ID 복사" />
      {ctx.can("users") && <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); ctx.go("users", id); }}>회원 보기</Button>}
    </Row>
  );
}
const Failed = ({ msg }: { msg: string }) => (msg.startsWith("⚠") ? <Callout tone="danger" title="처리하지 않았어요">{msg.slice(2)}</Callout> : null);
const Passkey = ({ on }: { on: boolean }) => (on ? <Callout tone="info" title="패스키 확인 중">확인이 끝나면 같은 처리를 이어서 해요. 취소하면 아무것도 바뀌지 않아요.</Callout> : null);

/* --------------------------------------------------------------------- reports --------------------------------------------------------------------- */

type Report = { id: string; reporter: string; target_type: string; target_id: string; reason: string; detail: string; match_id: string | null; status: string; note?: string; created_at: number; updated_at?: number };

export function Reports({ ctx }: { ctx: Ctx }) {
  const [view, setView] = useState<"reports" | "sanctions">("reports");
  return (
    <>
      <PageHeader title="신고·제재" description="신고를 검토하고 필요하면 제재 초안을 만들어요. 경고는 바로 적용되고, 그 밖의 제재는 '승인 대기'에서 승인해야 적용돼요." />
      <Segmented label="보기" value={view} onChange={setView} options={[{ value: "reports", label: "신고" }, { value: "sanctions", label: "제재 이력" }]} />
      {view === "reports" ? <ReportList ctx={ctx} /> : <SanctionList ctx={ctx} />}
    </>
  );
}

const REPORT_TABS = [["open", "접수"], ["reviewing", "검토 중"], ["resolved", "조치 완료"], ["dismissed", "기각"], ["", "전체"]] as const;
function ReportList({ ctx }: { ctx: Ctx }) {
  const zone = useZone();
  const [status, setStatus] = useState<string>("open");
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, loading, at, reload } = useLoad<{ reports: Report[] }>(ctx, `/api/admin/reports?status=${status}&page=${page}`);
  const rows = data?.reports ?? null;
  const needle = q.trim().toLowerCase();
  const shown = needle ? rows?.filter((r) => [r.target_id, r.reporter, r.detail, REPORT_REASON[r.reason] ?? r.reason, dateTime(r.created_at, zone)].some((x) => String(x ?? "").toLowerCase().includes(needle))) ?? null : rows;
  const c = ctx.counts.reports;
  const cols: Column<Report>[] = [
    { key: "at", header: "접수", nowrap: true, render: (r) => dateTime(r.created_at, zone), sort: (r) => r.created_at },
    { key: "target", header: "대상", render: (r) => <Row wrap={false}><Badge>{r.target_type === "user" ? "회원" : "제안글"}</Badge><code>{r.target_id}</code></Row> },
    { key: "reason", header: "유형", render: (r) => REPORT_REASON[r.reason] ?? r.reason, sort: (r) => r.reason },
    { key: "detail", header: "내용", hideBelow: "md", render: (r) => (r.detail ? r.detail.slice(0, 60) + (r.detail.length > 60 ? "…" : "") : <span className="ui-muted">(내용 없음)</span>) },
    { key: "status", header: "상태", render: (r) => <StatusBadge status={r.status} map={REPORT_STATUS} /> },
    { key: "a", header: <span className="sr-only">작업</span>, align: "right", render: (r) => <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setOpen(r.id); }}>검토</Button> },
  ];
  return (
    <Card title="신고 목록" description={<UpdatedAt at={at} basis="최신순 50건씩 · 검색은 지금 페이지 안에서" />} actions={<Button size="sm" icon="refresh" onClick={reload}>새로고침</Button>}>
      <Stack gap={3}>
        <Tabs label="신고 상태" value={status} onChange={(v) => { setStatus(v); setPage(0); }} tabs={REPORT_TABS.map(([v, l]) => ({ value: v, label: l, count: v === "open" ? c?.n : undefined, more: v === "open" && c?.more }))} />
        <FilterBar><SearchInput value={q} onChange={setQ} label="회원 ID·내용·날짜 검색" placeholder="회원 ID·내용·날짜" /></FilterBar>
        {error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable caption="신고" columns={cols} rows={shown} loading={loading} rowKey={(r) => r.id} onRowClick={(r) => setOpen(r.id)} selected={open}
            empty={needle ? "검색에 맞는 신고가 이 페이지에 없어요." : status === "open" ? "새로 접수된 신고가 없어요." : "해당하는 신고가 없어요."} />
        )}
        <Pagination page={page} pageSize={PAGE} hasNext={(rows?.length ?? 0) >= PAGE} onPage={setPage} />
      </Stack>
      {open && <ReportDetail ctx={ctx} id={open} onClose={() => { setOpen(null); reload(); }} />}
    </Card>
  );
}

export function ReportDetail({ ctx, id, onClose }: { ctx: Ctx; id: string; onClose: () => void }) {
  const zone = useZone();
  const { data, error, loading, reload } = useLoad<{ report: Report; evidence: Record<string, unknown> | null; suggestion: { title: string; body: string } | null; history: Sanction[] }>(ctx, `/api/admin/reports/${id}`);
  const [note, setNote] = useState<string | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const act = useAdminAction({ id, note, ask });
  const r = data?.report;
  useEffect(() => { if (r && note === null) setNote(r.note ?? ""); }, [r, note]);
  const write = ctx.admin.permissions.includes("reports.write");
  const setStatus = (s: string) => void act.run(`/api/admin/reports/${id}`, { status: s, note: note ?? "" }, {
    success: `신고를 '${REPORT_STATUS[s][0]}'(으)로 바꿨어요.`,
    done: () => { setAsk(null); reload(); },
  });
  const ev = data?.evidence;
  const evText = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : typeof v === "number" ? num(v) : String(v));
  return (
    <Drawer open onClose={onClose} width="lg" title="신고 검토" subtitle={<code>{id}</code>}>
      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !r ? <Loading /> : r && (
        <Stack gap={4}>
          <Row><StatusBadge status={r.status} map={REPORT_STATUS} /><Badge>{REPORT_REASON[r.reason] ?? r.reason}</Badge></Row>
          <KeyValue cols={1} items={[
            ["대상", r.target_type === "user" ? <Member ctx={ctx} id={r.target_id} /> : <span>제안글 <code>{r.target_id}</code></span>],
            ["신고자", <Member key="rep" ctx={ctx} id={r.reporter} />],
            ["접수", dateTime(r.created_at, zone)],
            ["경기 ID", r.match_id ? <code key="m">{r.match_id}</code> : "첨부 없음"],
          ]} />
          <Stack gap={2}>
            <strong>신고 내용</strong>
            <p className="ui-pre">{r.detail || "(상세 없음)"}</p>
          </Stack>
          <Stack gap={2}>
            <strong>증거</strong>
            {r.match_id ? ev ? (
              <KeyValue cols={2} items={[["종료 시각", dateTime(ev.endedAt as number, zone)], ["모드", evText(ev.mode)], ["점수", evText(ev.score)], ["결과", evText(ev.outcome)], ["상대", evText(ev.opponent)], ["종료 사유", evText(ev.endReason)]]} />
            ) : <p className="ui-muted">신고자 계정에서 이 경기의 서버 검증 기록을 찾지 못했어요. 채팅 원문은 서버에 저장되지 않아요.</p> : <p className="ui-muted">첨부된 경기 없음</p>}
            {data?.suggestion && <><span className="ui-hint">신고된 제안글</span><p className="ui-pre">{data.suggestion.title}{"\n"}{data.suggestion.body}</p></>}
          </Stack>
          {r.target_type === "user" && (
            <Stack gap={2}>
              <strong>대상의 제재 이력</strong>
              <SanctionTable ctx={ctx} rows={data?.history ?? []} member={false} />
            </Stack>
          )}
          {write && (
            <Card title="처리">
              <Stack gap={3}>
                <Field label="처리 메모(내부 기록, 회원에게 보이지 않아요)" optional><TextArea rows={3} maxLength={1000} value={note ?? ""} onChange={(e) => setNote(e.target.value)} /></Field>
                <Passkey on={act.step === "passkey"} />
                <Failed msg={act.msg} />
                <Row>
                  <Button disabled={!ctx.admin.writes || act.busy || r.status === "reviewing"} onClick={() => setStatus("reviewing")}>검토 중으로</Button>
                  <Button variant="primary" disabled={!ctx.admin.writes || act.busy || r.status === "resolved"} onClick={() => setAsk("resolved")}>조치 완료</Button>
                  <Button disabled={!ctx.admin.writes || act.busy || r.status === "dismissed"} onClick={() => setAsk("dismissed")}>기각</Button>
                </Row>
                <p className="ui-hint">제재 초안이 승인되어 실행되면 연결된 신고는 자동으로 '조치 완료'가 돼요.</p>
              </Stack>
            </Card>
          )}
          {r.target_type === "user" && <SanctionForm ctx={ctx} userId={r.target_id} reportId={id} />}
          <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} busy={act.busy} onConfirm={() => ask && setStatus(ask)}
            title={ask === "resolved" ? "신고를 조치 완료로 처리할까요?" : "신고를 기각할까요?"} confirmLabel={ask === "resolved" ? "조치 완료" : "기각"}
            body={<p className="ui-muted">{ask === "resolved" ? "제재 없이 조치 완료로 닫아요. 제재가 필요하면 아래 제재 양식에서 초안을 만드세요." : "조치할 사유가 없다고 보고 닫아요."} 처리 메모가 함께 저장돼요.</p>} />
        </Stack>
      )}
    </Drawer>
  );
}

function SanctionTable({ ctx, rows, member = true, loading }: { ctx: Ctx; rows: Sanction[] | null; member?: boolean; loading?: boolean }) {
  const zone = useZone();
  const now = Date.now();
  const cols: Column<Sanction>[] = [
    ...(member ? [{ key: "u", header: "회원", render: (s: Sanction) => <Member ctx={ctx} id={s.user_id} /> }] : []),
    { key: "kind", header: "종류", nowrap: true, render: (s) => SANCTION_KIND[s.kind] ?? s.kind },
    { key: "period", header: "기간", render: (s) => { const p = sanctionPeriod(s, zone, now); return p.tone === "neutral" ? <span className="num">{p.text}</span> : <Badge tone={p.tone}>{p.text}</Badge>; } },
    { key: "reason", header: "사유", hideBelow: "md", render: (s) => s.reason },
    { key: "start", header: "시작", nowrap: true, hideBelow: "lg", render: (s) => dateTime(s.starts_at, zone), sort: (s) => s.starts_at },
    { key: "status", header: "상태", render: (s) => <Stack gap={2}><StatusBadge status={sanctionStatus(s, now)} map={SANCTION_STATUS} />{s.status === "lifted" && s.lift_reason && <small className="ui-muted">{s.lift_reason}</small>}</Stack> },
  ];
  return <DataTable caption="제재 이력" dense columns={cols} rows={rows} loading={loading} rowKey={(s) => s.id} empty="제재 이력이 없어요." />;
}

const SANCTION_TABS = [["active", "적용 중"], ["lifted", "해제"], ["done", "즉시 처리"], ["", "전체"]] as const;
function SanctionList({ ctx }: { ctx: Ctx }) {
  const [status, setStatus] = useState<string>("active");
  const [page, setPage] = useState(0);
  const [user, setUser] = useState("");
  const [applied, setApplied] = useState("");
  const { data, error, loading, at, reload } = useLoad<{ sanctions: Sanction[] }>(ctx, `/api/admin/sanctions?${new URLSearchParams({ status, page: String(page), ...(applied ? { userId: applied } : {}) })}`);
  const valid = /^u_[A-Za-z0-9_-]{22}$/.test(user.trim());
  return (
    <Card title="제재 이력" description={<UpdatedAt at={at} basis="시작 최신순 50건씩 · 기간이 지난 적용 중 제재는 '기간 만료'로 보여요" />} actions={<Button size="sm" icon="refresh" onClick={reload}>새로고침</Button>}>
      <Stack gap={3}>
        <Tabs label="제재 상태" value={status} onChange={(v) => { setStatus(v); setPage(0); }} tabs={SANCTION_TABS.map(([v, l]) => ({ value: v, label: l }))} />
        <FilterBar><Row>
          <SearchInput value={user} onChange={setUser} label="회원 ID로 찾기" placeholder="회원 ID(u_…)" onSubmit={(v) => { if (!v || /^u_[A-Za-z0-9_-]{22}$/.test(v)) { setApplied(v); setPage(0); } }} />
          {applied && <Button size="sm" variant="ghost" onClick={() => { setUser(""); setApplied(""); setPage(0); }}>전체 회원</Button>}
        </Row></FilterBar>
        {user.trim() && !valid && <p className="ui-hint">회원 ID 전체(u_로 시작하는 24자)를 입력하고 Enter를 누르세요.</p>}
        {error ? <ErrorState message={error} onRetry={reload} /> : <SanctionTable ctx={ctx} rows={data?.sanctions ?? null} loading={loading} />}
        <Pagination page={page} pageSize={PAGE} hasNext={(data?.sanctions.length ?? 0) >= PAGE} onPage={setPage} />
        <p className="ui-hint">제재 해제는 회원 상세(사용자 관리)에서, 이의제기 인용은 '이의제기'에서 해요.</p>
      </Stack>
    </Card>
  );
}

/* --------------------------------------------------------------------- appeals --------------------------------------------------------------------- */

type Appeal = { id: string; sanction_id: string; user_id: string; text: string; status: string; answer: string; created_at: number; updated_at: number; sanction_kind: string; sanction_reason: string; sanction_status: string };
const APPEAL_TABS = [["submitted", "접수"], ["reviewing", "검토 중"], ["accepted", "인용"], ["rejected", "기각"], ["", "전체"]] as const;

export function Appeals({ ctx }: { ctx: Ctx }) {
  const zone = useZone();
  const [status, setStatus] = useState<string>("submitted");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<Appeal | null>(null);
  const { data, error, loading, at, reload } = useLoad<{ appeals: Appeal[] }>(ctx, `/api/admin/appeals?status=${status}&page=${page}`);
  const rows = data?.appeals ?? null;
  const c = ctx.counts.appeals;
  const cols: Column<Appeal>[] = [
    { key: "at", header: "접수", nowrap: true, render: (a) => dateTime(a.created_at, zone), sort: (a) => a.created_at },
    { key: "u", header: "회원", render: (a) => <code>{a.user_id}</code> },
    { key: "s", header: "대상 제재", render: (a) => <Row wrap={false}>{SANCTION_KIND[a.sanction_kind] ?? a.sanction_kind}<StatusBadge status={a.sanction_status} map={SANCTION_STATUS} /></Row> },
    { key: "t", header: "내용", hideBelow: "md", render: (a) => a.text.slice(0, 60) + (a.text.length > 60 ? "…" : "") },
    { key: "st", header: "상태", render: (a) => <StatusBadge status={a.status} map={APPEAL_STATUS} /> },
    { key: "a", header: <span className="sr-only">작업</span>, align: "right", render: (a) => <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setOpen(a); }}>검토</Button> },
  ];
  return (
    <>
      <PageHeader title="이의제기" description="제재에 대한 회원의 이의제기예요. 인용하면 제재가 해제되고, 인용·기각 결과는 답변과 함께 회원 보관함으로 알려요."
        meta={<UpdatedAt at={at} basis="최신순 50건씩" />} actions={<Button icon="refresh" onClick={reload}>새로고침</Button>} />
      <Card>
        <Stack gap={3}>
          <Tabs label="이의제기 상태" value={status} onChange={(v) => { setStatus(v); setPage(0); }} tabs={APPEAL_TABS.map(([v, l]) => ({ value: v, label: l, count: v === "submitted" ? c?.n : undefined, more: v === "submitted" && c?.more }))} />
          {error ? <ErrorState message={error} onRetry={reload} /> : (
            <DataTable caption="이의제기" columns={cols} rows={rows} loading={loading} rowKey={(a) => a.id} onRowClick={setOpen} selected={open?.id ?? null}
              empty={status === "submitted" ? "새 이의제기가 없어요." : "해당하는 이의제기가 없어요."} />
          )}
          <Pagination page={page} pageSize={PAGE} hasNext={(rows?.length ?? 0) >= PAGE} onPage={setPage} />
        </Stack>
      </Card>
      {open && <AppealDetail ctx={ctx} a={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); reload(); }} />}
    </>
  );
}

function AppealDetail({ ctx, a, onClose, onDone }: { ctx: Ctx; a: Appeal; onClose: () => void; onDone: () => void }) {
  const zone = useZone();
  const [answer, setAnswer] = useState(a.answer ?? "");
  const [ask, setAsk] = useState<"accepted" | "rejected" | null>(null);
  const act = useAdminAction({ id: a.id, answer, ask });
  const write = ctx.admin.permissions.includes("reports.write");
  const canLift = ctx.admin.permissions.includes("sanctions.write");
  const final = a.status === "accepted" || a.status === "rejected";
  const short = answer.trim().length < 4;
  const run = (status: string) => void act.run<{ lifted?: boolean }>(`/api/admin/appeals/${a.id}`, { status, answer }, {
    success: (r) => (status === "accepted" ? (r.lifted ? "인용하고 제재를 해제했어요." : "인용했어요. 제재 해제는 확인이 필요해요(제재 이력 참고).") : status === "rejected" ? "기각했어요." : "검토 중으로 바꿨어요."),
    done: () => { setAsk(null); onDone(); },
  });
  return (
    <Drawer open onClose={onClose} width="lg" title="이의제기 검토" subtitle={<code>{a.id}</code>}>
      <Stack gap={4}>
        <Row><StatusBadge status={a.status} map={APPEAL_STATUS} /></Row>
        <KeyValue cols={1} items={[
          ["회원", <Member key="u" ctx={ctx} id={a.user_id} />],
          ["대상 제재", <Row key="s">{SANCTION_KIND[a.sanction_kind] ?? a.sanction_kind}<StatusBadge status={a.sanction_status} map={SANCTION_STATUS} /><code>{a.sanction_id}</code></Row>],
          ["제재 사유", a.sanction_reason],
          ["접수", dateTime(a.created_at, zone)],
          ["마지막 처리", a.updated_at && a.updated_at !== a.created_at ? dateTime(a.updated_at, zone) : "—"],
        ]} />
        <Stack gap={2}><strong>회원이 쓴 내용</strong><p className="ui-pre">{a.text}</p></Stack>
        {final ? (
          <Stack gap={2}><strong>답변(회원에게 보냄)</strong><p className="ui-pre">{a.answer || "(답변 없음)"}</p><p className="ui-hint">최종 처리된 이의제기는 다시 바꿀 수 없어요.</p></Stack>
        ) : write ? (
          <Card title="처리">
            <Stack gap={3}>
              <Field label="답변(인용·기각 때 회원 보관함으로 보내요)" hint="인용·기각에는 4자 이상 답변이 필요해요." error={ask && short ? "답변을 4자 이상 입력해 주세요." : undefined}>
                <TextArea rows={4} maxLength={2000} value={answer} onChange={(e) => setAnswer(e.target.value)} />
              </Field>
              {!canLift && <Callout tone="info">인용(제재 해제)은 제재 권한이 있는 관리자만 할 수 있어요.</Callout>}
              <Passkey on={act.step === "passkey"} />
              <Failed msg={act.msg} />
              <Row>
                {a.status !== "reviewing" && <Button disabled={!ctx.admin.writes || act.busy} onClick={() => run("reviewing")}>검토 중으로</Button>}
                <Button variant="primary" disabled={!ctx.admin.writes || act.busy || !canLift || short} onClick={() => setAsk("accepted")}>인용(제재 해제)</Button>
                <Button disabled={!ctx.admin.writes || act.busy || short} onClick={() => setAsk("rejected")}>기각</Button>
              </Row>
            </Stack>
          </Card>
        ) : null}
        <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} busy={act.busy} tone={ask === "accepted" ? "primary" : "danger"} onConfirm={() => ask && run(ask)}
          title={ask === "accepted" ? "이의제기를 인용할까요?" : "이의제기를 기각할까요?"} confirmLabel={ask === "accepted" ? "인용하고 제재 해제" : "기각"}
          body={<Stack gap={2}>
            <p className="ui-muted">{ask === "accepted" ? `${SANCTION_KIND[a.sanction_kind] ?? "제재"}가 바로 해제되고, 아래 답변이 회원에게 전달돼요.` : "제재는 그대로 두고, 아래 답변이 회원에게 전달돼요."} 최종 처리는 되돌릴 수 없어요.</p>
            <p className="ui-pre">{answer}</p>
          </Stack>} />
      </Stack>
    </Drawer>
  );
}

/* ------------------------------------------------------------------- suggestions ------------------------------------------------------------------- */

type Suggestion = { id: string; category: string; title: string; body: string; status: string; votes: number; reports: number; hidden: boolean; private: boolean; guest?: boolean; author: string; createdAt: number; answer: string | null; answeredAt?: number | null; repro?: Record<string, unknown> | null };
type SgQuery = { status: string; category: string; sort: "latest" | "top"; q: string; page: number };
const SG_TABS = [["", "전체"], ["received", "접수"], ["reviewing", "검토 중"], ["adopted", "채택"], ["in_progress", "개발 중"], ["done", "구현 완료"], ["on_hold", "보류"], ["declined", "미채택"]] as const;

export function Suggestions({ ctx }: { ctx: Ctx }) {
  const zone = useZone();
  const [query, setQuery] = useState<SgQuery>({ status: "", category: "", sort: "latest", q: "", page: 0 });
  const [text, setText] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, loading, at, reload } = useLoad<{ total: number; page: number; pageSize: number; items: Suggestion[] }>(ctx,
    `/api/admin/suggestions?${new URLSearchParams({ status: query.status, category: query.category, sort: query.sort, q: query.q, page: String(query.page) })}`);
  const c = ctx.counts.suggestions;
  const cols: Column<Suggestion>[] = [
    { key: "at", header: "작성", nowrap: true, render: (s) => dateTime(s.createdAt, zone) },
    { key: "cat", header: "분류", render: (s) => (SG_CATEGORY[s.category as keyof typeof SG_CATEGORY] ?? s.category) + (s.private ? " · 비공개" : "") + (s.guest ? " · 비회원" : "") },
    { key: "title", header: "제목", render: (s) => s.title },
    { key: "votes", header: "추천", align: "right", hideBelow: "md", render: (s) => num(s.votes) },
    { key: "rep", header: "신고", align: "right", hideBelow: "md", render: (s) => <Row wrap={false}>{num(s.reports)}{s.hidden && <Badge tone="warn">숨김</Badge>}</Row> },
    { key: "st", header: "상태", render: (s) => <Row wrap={false}><StatusBadge status={s.status} map={SG_TONE} />{s.answer && <Badge tone="ok">답변</Badge>}</Row> },
    { key: "a", header: <span className="sr-only">작업</span>, align: "right", render: (s) => <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setOpen(s.id); }}>열기</Button> },
  ];
  return (
    <>
      <PageHeader title="사용자 제안" description="건의 게시판의 제안과 제보예요. 상태와 답변은 저장하는 즉시 게시판에 공개되고 작성자 보관함으로 알려요."
        meta={<UpdatedAt at={at} basis={`${query.sort === "top" ? "추천순" : "최신순"} · 검색은 서버에서 제목·내용으로`} />} actions={<Button icon="refresh" onClick={reload}>새로고침</Button>} />
      <Card>
        <Stack gap={3}>
          <Tabs label="제안 상태" value={query.status} onChange={(status) => setQuery({ ...query, status, page: 0 })} tabs={SG_TABS.map(([v, l]) => ({ value: v, label: l, count: v === "received" ? c?.n : undefined, more: v === "received" && c?.more }))} />
          <FilterBar><SearchInput value={text} onChange={setText} label="제목·내용 검색" placeholder="제목·내용 검색" onSubmit={(v) => setQuery({ ...query, q: v, page: 0 })} /></FilterBar>
          <FilterBar>
            <Select label="분류" size="sm" value={query.category} onChange={(category) => setQuery({ ...query, category, page: 0 })} options={[{ value: "", label: "전체 분류" }, ...Object.entries(SG_CATEGORY).map(([value, label]) => ({ value, label }))]} />
            <Segmented label="정렬" size="sm" value={query.sort} onChange={(sort) => setQuery({ ...query, sort, page: 0 })} options={[{ value: "latest", label: "최신순" }, { value: "top", label: "추천순" }]} />
            {query.q && <Button size="sm" variant="ghost" onClick={() => { setText(""); setQuery({ ...query, q: "", page: 0 }); }}>검색 지우기: {query.q}</Button>}
          </FilterBar>
          {error ? <ErrorState message={error} onRetry={reload} /> : (
            <DataTable caption="사용자 제안" columns={cols} rows={data?.items ?? null} loading={loading} rowKey={(s) => s.id} onRowClick={(s) => setOpen(s.id)} selected={open}
              empty={query.q || query.status || query.category ? "조건에 맞는 제안이 없어요." : "아직 제안이 없어요."} />
          )}
          {data && <Pagination page={query.page} total={data.total} pageSize={data.pageSize} onPage={(page) => setQuery({ ...query, page })} />}
        </Stack>
      </Card>
      {open && <SuggestionAdmin ctx={ctx} id={open} onClose={() => { setOpen(null); reload(); }} />}
    </>
  );
}

/** FEEDBACK-2 (#202): reproduction details the reporter chose to attach — known keys only, rendered as text nodes. */
const REPRO_LABELS = [["browser", "브라우저"], ["os", "운영체제"], ["screen", "화면 크기"], ["build", "빌드"], ["page", "페이지"], ["mode", "게임 모드"], ["error", "오류 코드"]] as const;
export function ReproInfo({ repro }: { repro: Record<string, unknown> }) {
  const rows = REPRO_LABELS.filter(([k]) => typeof repro[k] === "string" || typeof repro[k] === "number").map(([k, label]) => ({ label, value: String(repro[k]).slice(0, 200) }));
  if (!rows.length) return null;
  return <DataTable caption="재현 정보" dense rows={rows} rowKey={(r) => r.label} columns={[{ key: "k", header: "재현 정보", render: (r) => r.label }, { key: "v", header: "값", render: (r) => r.value }]} />;
}

type SgForm = { status: string; answer: string; adoptReason: string; coins: string; gems: string; expiresAt?: number; noExpiry: boolean };
/** History change → words (status label, answer written, hidden, adoption reason). */
function changeText(c: unknown): string {
  if (!c || typeof c !== "object") return String(c ?? "—");
  const x = c as { status?: string; answered?: boolean; hidden?: boolean; adoptReason?: string };
  return [x.status ? `상태 ${SG_STATUS[x.status as keyof typeof SG_STATUS] ?? x.status}` : "", x.answered ? "답변 작성·수정" : "", x.hidden ? "숨김" : "", x.adoptReason ? `채택 사유: ${x.adoptReason}` : ""].filter(Boolean).join(" · ") || "—";
}

export function SuggestionAdmin({ ctx, id, onClose }: { ctx: Ctx; id: string; onClose: () => void }) {
  const zone = useZone();
  const { data, error, loading, reload } = useLoad<{ suggestion: Suggestion; history: { at: number; by: string; change: unknown }[] }>(ctx, `/api/admin/suggestions/${id}`);
  const s = data?.suggestion;
  const [f, setF] = useState<SgForm | null>(null);
  const [ask, setAsk] = useState<"hide" | "save" | null>(null);
  const act = useAdminAction({ id, f, ask });
  useEffect(() => { if (s && !f) setF({ status: s.status, answer: s.answer ?? "", adoptReason: "", coins: "", gems: "", noExpiry: false }); }, [s, f]);
  const write = ctx.admin.permissions.includes("suggestions.write");
  const set = (p: Partial<SgForm>) => setF((x) => (x ? { ...x, ...p } : x));
  const adopting = !!f && !!s && f.status === "adopted" && s.status !== "adopted";
  const reasonShort = adopting && f!.adoptReason.trim().length < 4;
  const changed = !!f && !!s && (f.status !== s.status || f.answer !== (s.answer ?? ""));
  const save = () => f && void act.run(`/api/admin/suggestions/${id}`, { status: f.status, answer: f.answer, ...(adopting ? { adoptReason: f.adoptReason } : {}) }, {
    success: "저장했어요. 게시판과 작성자 보관함에 반영돼요.",
    done: () => { setAsk(null); setF(null); reload(); },
  });
  const hide = () => s && void act.run(`/api/admin/suggestions/${id}`, { hidden: !s.hidden }, {
    success: s.hidden ? "다시 보이게 했어요." : "게시판에서 숨겼어요.",
    done: () => { setAsk(null); reload(); },
  });
  const minExpiry = Date.now() + 3_600_000;
  const expiryBad = !!f && !f.noExpiry && f.expiresAt !== undefined && f.expiresAt < minExpiry;
  const rewardBad = !f || (Number(f.coins) || 0) + (Number(f.gems) || 0) <= 0 || expiryBad;
  const rewardRun = () => f && void act.run<{ actionId?: string }>(`/api/admin/suggestions/${id}/reward`, { coins: Number(f.coins) || 0, gems: Number(f.gems) || 0, ...(f.noExpiry ? { expiresAt: "none" } : f.expiresAt ? { expiresAt: f.expiresAt } : {}) }, {
    success: (r) => `보상 초안을 만들었어요(작업 ${r.actionId}). '승인 대기'에서 승인하면 지급돼요.`,
    done: () => reload(),
  });
  const histCols: Column<{ at: number; by: string; change: unknown }>[] = [
    { key: "t", header: "시각", nowrap: true, render: (h) => dateTime(h.at, zone) },
    { key: "b", header: "관리자", render: (h) => <code>{h.by}</code> },
    { key: "c", header: "변경", render: (h) => changeText(h.change) },
  ];
  return (
    <Drawer open onClose={onClose} width="lg" title={s?.title ?? "제안"} subtitle={<code>{id}</code>}>
      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !s ? <Loading /> : s && f && (
        <Stack gap={4}>
          <Row>
            <StatusBadge status={s.status} map={SG_TONE} />
            <Badge>{SG_CATEGORY[s.category as keyof typeof SG_CATEGORY] ?? s.category}</Badge>
            {s.private && <Badge tone="warn">비공개</Badge>}
            {s.hidden && <Badge tone="warn">숨김</Badge>}
          </Row>
          <KeyValue cols={2} items={[["작성자", s.author], ["작성", dateTime(s.createdAt, zone)], ["추천", num(s.votes)], ["신고", num(s.reports)]]} />
          <p className="ui-pre">{s.body}</p>
          {s.guest && <Callout tone="info">로그인하지 않은 사용자의 비공개 제보예요. 작성자 계정이 없어 답변 알림과 채택 보상을 보낼 수 없어요.</Callout>}
          {s.repro && typeof s.repro === "object" && <ReproInfo repro={s.repro} />}

          <Card title="처리" description={write ? "상태와 답변은 저장하면 바로 공개돼요." : "제안 처리 권한이 없어 숨기기만 할 수 있어요."}>
            <Stack gap={3}>
              <FormGrid>
                <Field label="상태"><Select label="상태" value={f.status} disabled={!write} onChange={(status) => set({ status })} options={Object.entries(SG_STATUS).map(([value, label]) => ({ value, label }))} /></Field>
                {adopting && <Field label="채택 사유(내부 기록)" required error={reasonShort ? "4자 이상 입력해 주세요." : undefined}><TextInput value={f.adoptReason} maxLength={500} onChange={(e) => set({ adoptReason: e.target.value })} /></Field>}
              </FormGrid>
              <Field label="운영자 답변(공개)" optional hint={`${num(f.answer.length)} / 2,000자 · 게시판에 공개되고 작성자에게 알려요.`}>
                <TextArea rows={4} maxLength={2000} value={f.answer} disabled={!write} onChange={(e) => set({ answer: e.target.value })} />
              </Field>
              <Passkey on={act.step === "passkey"} />
              <Failed msg={act.msg} />
              <Row>
                {write && <Button variant="primary" disabled={!ctx.admin.writes || act.busy || !changed || reasonShort} onClick={() => setAsk("save")}>저장</Button>}
                <Button disabled={!ctx.admin.writes || act.busy} onClick={() => setAsk("hide")}>{s.hidden ? "숨김 해제" : "게시판에서 숨기기"}</Button>
              </Row>
            </Stack>
          </Card>

          {write && !s.guest && ["adopted", "in_progress", "done"].includes(s.status) && (
            <Card title="채택 감사 보상" description="제안 하나에 한 번만 보낼 수 있어요. 초안을 만들고 '승인 대기'에서 승인하면 작성자 보관함으로 지급돼요.">
              <Stack gap={3}>
                <FormGrid>
                  <Field label="코인"><NumberInput value={f.coins} onChange={(coins) => set({ coins })} unit="코인" placeholder="0" /></Field>
                  <Field label="보석"><NumberInput value={f.gems} onChange={(gems) => set({ gems })} unit="보석" placeholder="0" /></Field>
                  <Stack gap={2}>
                    <Field label="수령 만료" hint={f.noExpiry ? "기한 없이 받을 수 있어요." : "비우면 30일. 정하려면 1시간 뒤 이후로."} error={expiryBad ? "1시간 뒤 이후로 정해 주세요." : undefined}>
                      <DateTimeInput value={f.noExpiry ? undefined : f.expiresAt} disabled={f.noExpiry} min={minExpiry} onChange={(expiresAt) => set({ expiresAt })} />
                    </Field>
                    <Checkbox checked={f.noExpiry} onChange={(noExpiry) => set({ noExpiry })} label="수령 만료 없음(무기한)" />
                  </Stack>
                </FormGrid>
                <Button disabled={!ctx.admin.writes || act.busy || rewardBad} onClick={rewardRun}>보상 초안 만들기</Button>
              </Stack>
            </Card>
          )}

          <Stack gap={2}>
            <strong>처리 이력</strong>
            {data?.history?.length ? <DataTable caption="처리 이력" dense columns={histCols} rows={data.history} rowKey={(h, i) => `${h.at}-${i}`} /> : <EmptyState compact title="처리 이력이 없어요" />}
          </Stack>

          <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} busy={act.busy} onConfirm={() => (ask === "save" ? save() : hide())}
            tone={ask === "hide" && !s.hidden ? "danger" : "primary"}
            title={ask === "save" ? "처리 내용을 공개할까요?" : s.hidden ? "제안을 다시 보이게 할까요?" : "제안을 게시판에서 숨길까요?"}
            confirmLabel={ask === "save" ? "저장하고 공개" : s.hidden ? "숨김 해제" : "숨기기"}
            body={ask === "save" ? (
              <KeyValue cols={1} items={[["상태", `${SG_STATUS[s.status as keyof typeof SG_STATUS] ?? s.status} → ${SG_STATUS[f.status as keyof typeof SG_STATUS] ?? f.status}`], ["답변", f.answer !== (s.answer ?? "") ? (f.answer.trim() ? "새 답변을 공개해요" : "답변을 지워요") : "변경 없음"]]} />
            ) : <p className="ui-muted">{s.hidden ? "게시판 목록에 다시 나타나요." : "게시판 목록에서 보이지 않게 돼요. 작성자와 관리자는 계속 볼 수 있어요."}</p>} />
        </Stack>
      )}
    </Drawer>
  );
}
