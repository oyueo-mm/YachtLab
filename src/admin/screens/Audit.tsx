import { useMemo, useState } from "react";
import { useLoad, type Ctx } from "../core";
import {
  Badge, Button, Callout, Card, CopyButton, DataTable, Drawer, ErrorState, FilterBar, KeyValue, PageHeader, Pagination, SearchInput, Select, StatusBadge, TextInput, UpdatedAt,
  type Column, type Option, type StatusMap,
} from "../ui/components";
import { dateTime, num, toCsv, type Zone } from "../ui/format";
import { useSavedFilter, useZone } from "../ui/prefs";

/**
 * ADMIN-4H audit log. The server filters by action prefix (`action LIKE 'x%'`) and by actor id, 50 rows per page,
 * newest first, cursor `before=<seq>`. It has no date filter (ANALYTICS-1 candidate), so this screen does not
 * pretend to have one. Result and text filters run over the page on screen only and say so.
 * CSV exports exactly the rows on screen (no extra requests, no wider query), with formula-injection guarding.
 */
export type AuditEntry = { seq: number; at: number; actor: string; role: string; action: string; target: string; result: string; detail: unknown };
type AuditPage = { entries: AuditEntry[]; next: number | null };

/** Action prefixes the server can filter on (first segment of the action name). */
const GROUPS: [prefix: string, label: string][] = [
  ["session", "로그인·세션"], ["passkey", "패스키"], ["action", "초안·승인·실행"], ["member", "회원 조회"], ["reward", "보상"], ["code", "교환 코드"],
  ["notice", "공지"], ["report", "신고"], ["sanction", "제재"], ["appeal", "이의제기"], ["suggestion", "사용자 제안"], ["daily", "오늘의 퍼즐"], ["denied", "권한 거부"],
];
const GROUP_LABEL = Object.fromEntries(GROUPS);
const ACTION_LABEL: Record<string, string> = {
  "session.create": "관리자 로그인", "session.end": "로그아웃", "session.denied": "로그인 거부(관리자 아님)", "session.reauth-missing": "로그인 거부(재인증 없음)",
  "passkey.assert": "패스키 확인", "passkey.stepup": "패스키 추가 확인", "passkey.enroll": "패스키 등록", "passkey.enroll-denied": "패스키 등록 거부", "passkey.revoke": "패스키 삭제", "passkey.reset": "패스키 초기화", "passkey.counter-regression": "패스키 카운터 역행",
  "action.draft": "초안 작성", "action.approve": "초안 승인", "action.execute": "초안 실행",
  "member.view": "회원 상세 조회", "reward.revoke": "보상 회수", "reward.cancel": "캠페인 취소", "reward.retry": "실패 지급 재시도",
  "code.create": "코드 생성", "code.deactivate": "코드 비활성화", "notice.save": "공지 저장", "notice.end": "공지 종료",
  "report.view": "신고 조회", "report.update": "신고 처리", "sanction.warning": "경고", "sanction.lift": "제재 해제", "sanction.lift.sync": "제재 해제 동기화",
  "appeal.answer": "이의제기 답변", "suggestion.moderate": "제안 처리", "daily.puzzle": "퍼즐 설정", "daily.report": "퍼즐 신고 처리", denied: "권한 거부",
};
export const actionLabel = (a: string) => ACTION_LABEL[a] ?? GROUP_LABEL[a.split(".")[0]] ?? a;

const RESULT: StatusMap = {
  ok: ["성공", "ok"], started: ["시작", "info"], pending: ["승인 대기", "info"], draft: ["초안", "info"], denied: ["거부", "danger"], forbidden: ["권한 없음", "danger"],
  failed: ["실패", "warn"], error: ["오류", "danger"], absent: ["대상 없음", "neutral"], "not-revocable": ["회수 불가", "warn"],
};
const RESULT_OPTIONS: Option[] = [{ value: "", label: "모든 결과" }, { value: "success", label: "성공" }, { value: "refused", label: "거부·권한 없음" }, { value: "failed", label: "실패·오류" }, { value: "other", label: "그 밖의 결과" }];
const resultClass = (r: string) => (r === "ok" ? "success" : r === "denied" || r === "forbidden" ? "refused" : r === "failed" || r === "error" || r === "not-revocable" ? "failed" : "other");
const ROLE: Record<string, string> = { owner: "소유자", operator: "운영자", support: "지원", viewer: "열람자", "-": "권한 없음" };
const USER = /^u_[A-Za-z0-9_-]{22}$/;

const detailText = (d: unknown) => {
  if (d === null || d === undefined) return "";
  if (typeof d === "object" && !Array.isArray(d) && !Object.keys(d as object).length) return "";
  try { return JSON.stringify(d); } catch { return String(d); }
};
function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const auditCsv = (rows: AuditEntry[], zone: Zone) =>
  toCsv(["번호", `시각(${zone.toUpperCase()})`, "관리자", "역할", "작업", "작업 이름", "대상", "결과", "상세"],
    rows.map((e) => [e.seq, dateTime(e.at, zone, true), e.actor, e.role, actionLabel(e.action), e.action, e.target, e.result, detailText(e.detail)]));

/** Audit rows as a table (also used for "최근 관리 이벤트" on 시스템 상태). Clicking a row opens its detail. */
export function AuditTable({ entries, onOpen, caption = "감사 로그", loading, compact }: { entries: AuditEntry[] | null | undefined; onOpen?: (e: AuditEntry) => void; caption?: string; loading?: boolean; compact?: boolean }) {
  const zone = useZone();
  const columns: Column<AuditEntry>[] = [
    { key: "at", header: "시각", render: (e) => <span className="num">{dateTime(e.at, zone, true)}</span>, sort: (e) => e.at, nowrap: true },
    { key: "actor", header: "관리자", render: (e) => <code>{e.actor}</code>, hideBelow: compact ? "lg" : "md" },
    { key: "action", header: "작업", render: (e) => <span title={e.action}>{actionLabel(e.action)}</span>, sort: (e) => e.action },
    { key: "target", header: "대상", render: (e) => (e.target ? <code>{e.target}</code> : <span className="ui-muted">—</span>), hideBelow: "md" },
    { key: "result", header: "결과", render: (e) => <StatusBadge status={e.result} map={RESULT} />, sort: (e) => e.result, nowrap: true },
  ];
  if (!compact) columns.splice(2, 0, { key: "role", header: "역할", render: (e) => ROLE[e.role] ?? e.role, hideBelow: "lg" });
  return <DataTable caption={caption} dense columns={columns} rows={entries} loading={loading} rowKey={(e) => String(e.seq)} onRowClick={onOpen} empty="조건에 맞는 기록이 없어요." />;
}

export function AuditDetail({ entry, onClose }: { entry: AuditEntry | null; onClose: () => void }) {
  const zone = useZone();
  const detail = entry ? detailText(entry.detail) : "";
  return (
    <Drawer open={!!entry} onClose={onClose} title={entry ? actionLabel(entry.action) : ""} subtitle={entry ? `기록 #${entry.seq} · ${dateTime(entry.at, zone, true)} ${zone.toUpperCase()}` : undefined}>
      {entry && <>
        <KeyValue cols={1} items={[
          ["결과", <StatusBadge key="r" status={entry.result} map={RESULT} />],
          ["작업 이름", <code key="a">{entry.action}</code>],
          ["관리자", <span key="u" className="ui-row"><code>{entry.actor}</code><CopyButton value={entry.actor} label="관리자 ID 복사" /></span>],
          ["역할", ROLE[entry.role] ?? entry.role],
          ["대상", entry.target ? <span key="t" className="ui-row"><code>{entry.target}</code><CopyButton value={entry.target} label="대상 복사" /></span> : "—"],
          ["시각(KST)", dateTime(entry.at, "kst", true)],
          ["시각(UTC)", dateTime(entry.at, "utc", true)],
        ]} />
        <h3 className="sr-only">상세 정보</h3>
        {detail ? <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: 0, fontSize: "var(--fs-sm)" }} tabIndex={0} aria-label="상세 정보(원본)">{JSON.stringify(entry.detail, null, 2)}</pre> : <p className="ui-muted">상세 정보가 없어요.</p>}
        <p className="ui-muted">감사 기록은 수정하거나 지울 수 없어요.</p>
      </>}
    </Drawer>
  );
}

export function Audit({ ctx }: { ctx: Ctx }) {
  const zone = useZone();
  const [group, setGroup] = useSavedFilter<string>("audit.group", "");
  const [result, setResult] = useSavedFilter<string>("audit.result", "");
  // A member/admin id is not a UI preference: it stays in this page's memory only (D-494).
  const [actorInput, setActorInput] = useState("");
  const [actor, setActor] = useState("");
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState<number[]>([]);
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const before = cursor.at(-1);
  const params = new URLSearchParams();
  if (group) params.set("action", group);
  if (actor) params.set("actor", actor);
  if (before) params.set("before", String(before));
  const { data, error, loading, at, reload } = useLoad<AuditPage>(ctx, `/api/admin/audit${params.toString() ? "?" + params.toString() : ""}`);
  const reset = () => setCursor([]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.entries ?? []).filter((e) => (!result || resultClass(e.result) === result)
      && (!q || [e.action, actionLabel(e.action), e.target, e.actor, detailText(e.detail)].some((s) => s.toLowerCase().includes(q))));
  }, [data, result, query]);
  const localFilter = !!result || !!query.trim();
  const actorBad = actorInput.trim() !== "" && !USER.test(actorInput.trim());
  const applyActor = () => { const v = actorInput.trim(); if (v && !USER.test(v)) return; setActor(v); reset(); };

  const groupOptions: Option[] = [{ value: "", label: "모든 작업" }, ...GROUPS.map(([value, label]) => ({ value, label }))];
  return (
    <>
      <PageHeader title="감사 로그" description="관리자 로그인, 패스키 확인, 회원 조회, 모든 쓰기와 권한 거부가 기록돼요. 기록은 수정·삭제할 수 없어요."
        meta={<UpdatedAt at={at} basis="최신 기록부터 페이지당 50건" />}
        actions={<>
          <Button icon="download" disabled={!rows.length} onClick={() => download(`yachtlab-audit-${(dateTime(Date.now(), zone).slice(0, 10))}-p${cursor.length + 1}.csv`, auditCsv(rows, zone))}>CSV 내보내기</Button>
          <Button icon="refresh" loading={loading && !!data} onClick={reload}>새로고침</Button>
        </>} />
      <Card pad>
        <FilterBar end={<Button variant="ghost" size="sm" disabled={!group && !result && !actor && !query && !actorInput} onClick={() => { setGroup(""); setResult(""); setActor(""); setActorInput(""); setQuery(""); reset(); }}>필터 초기화</Button>}>
          <Select label="작업 종류" size="sm" value={group} options={groupOptions} onChange={(v) => { setGroup(v); reset(); }} />
          <TextInput value={actorInput} placeholder="관리자 ID u_… (정확히 일치)" spellCheck={false} autoComplete="off" aria-label="관리자 ID" style={{ width: 300, maxWidth: "100%" }} aria-invalid={actorBad || undefined}
            onChange={(e) => setActorInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyActor()} onBlur={applyActor} />
          <Select label="결과(이 페이지)" size="sm" value={result} options={RESULT_OPTIONS} onChange={setResult} />
          <SearchInput value={query} onChange={setQuery} label="이 페이지에서 검색" placeholder="대상·작업·상세 검색" />
        </FilterBar>
        {actorBad && <p className="ui-field-error" role="alert">관리자 ID는 u_로 시작하는 회원 ID 전체(24자)를 넣어 주세요.</p>}
        <p className="ui-muted">
          작업 종류와 관리자 ID는 서버에서, 결과와 검색은 지금 페이지({num(data?.entries.length ?? 0)}건) 안에서 걸러요.
          기간 필터는 서버 지원이 필요해 후속 과제(ANALYTICS-1)로 남겼어요.
        </p>
      </Card>
      {localFilter && data && <Callout tone="info">이 페이지 {num(data.entries.length)}건 중 {num(rows.length)}건을 보여 줘요. CSV에는 화면에 보이는 기록만 들어가요.</Callout>}
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <Card pad={false}>
          <AuditTable entries={data ? rows : null} loading={loading} onOpen={setOpen} />
          <Pagination page={cursor.length} pageSize={50} hasNext={!!data?.next} onPage={(p) => { if (p < cursor.length) setCursor(cursor.slice(0, p)); else if (data?.next) setCursor([...cursor, data.next]); }} />
        </Card>
      )}
      {actor && <Badge tone="info" icon="filter">관리자 {actor}의 기록만 보는 중</Badge>}
      <AuditDetail entry={open} onClose={() => setOpen(null)} />
    </>
  );
}
