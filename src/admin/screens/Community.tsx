import { SanctionForm } from "./Users";
import { useEffect, useState } from "react";
import { useLoad, type Ctx } from "../core";
import { Head, Tiles, Msg, Table, Pager, when, toTime, useAct, drafted } from "./kit";

export function Reports({ ctx }: { ctx: Ctx }) {
  const [status, setStatus] = useState("open");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const { data, reload } = useLoad<any>(ctx, `/api/admin/reports?status=${status}&page=${page}`);
  if (open) return <ReportDetail ctx={ctx} id={open} back={() => { setOpen(null); reload(); }} />;
  return (
    <>
      <Head title="신고·제재">
        <select aria-label="상태" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}><option value="">전체</option><option value="open">접수</option><option value="reviewing">검토 중</option><option value="resolved">조치 완료</option><option value="dismissed">기각</option></select>
      </Head>
      <Table cols={["접수", "대상", "유형", "내용", "상태", ""]} rows={(data?.reports ?? []).map((r: any) => [when(r.created_at), `${r.target_type} ${r.target_id}`, r.reason, r.detail.slice(0, 60), r.status, <button key="o" className="adm-link" onClick={() => setOpen(r.id)}>검토</button>])} />
      <Pager page={page} size={50} go={setPage} />
    </>
  );
}
export function ReportDetail({ ctx, id, back }: { ctx: Ctx; id: string; back: () => void }) {
  const { data, error } = useLoad<any>(ctx, `/api/admin/reports/${id}`);
  const [note, setNote] = useState("");
  const { msg, busy, run } = useAct(ctx, { id, note });
  const r = data?.report;
  return (
    <>
      <Head title="신고 검토" note={id}><button className="adm-btn" onClick={back}>목록</button></Head>
      <Msg error={error} loading={!data} />
      {r && <>
        <Tiles items={[["대상", `${r.target_type} · ${r.target_id}`], ["유형", r.reason], ["상태", r.status], ["경기 ID", r.match_id ?? "—"]]} />
        <p className="adm-pre">{r.detail || "(상세 없음)"}</p>
        <h2 className="adm-h2">증거</h2>
        {r.match_id ? data.evidence ? <pre className="adm-pre">{JSON.stringify({ endedAt: when(data.evidence.endedAt), mode: data.evidence.mode, score: data.evidence.score, outcome: data.evidence.outcome, opponent: data.evidence.opponent, endReason: data.evidence.endReason }, null, 2)}</pre> : <p className="adm-muted">신고자 계정에서 이 경기의 서버 검증 기록을 찾지 못했어요. 채팅 원문은 서버에 저장되지 않아요.</p> : <p className="adm-muted">첨부된 경기 없음</p>}
        {data.suggestion && <p className="adm-pre">{data.suggestion.title}{"\n"}{data.suggestion.body}</p>}
        <h2 className="adm-h2">대상의 제재 이력</h2>
        <Table cols={["종류", "사유", "상태"]} rows={(data.history ?? []).map((s: any) => [s.kind, s.reason, s.status])} />
        {ctx.admin.permissions.includes("reports.write") && (
          <form className="adm-form" onSubmit={(e) => e.preventDefault()}>
            <label className="wide">처리 메모(내부)<textarea value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <div className="wide adm-row">{["reviewing", "resolved", "dismissed"].map((s) => <button key={s} className="adm-btn" disabled={busy || !ctx.admin.writes} onClick={() => void run(`/api/admin/reports/${id}`, { status: s, note }, () => "상태를 바꿨어요.")}>{{ reviewing: "검토 중", resolved: "조치 완료", dismissed: "기각" }[s]}</button>)}</div>
            {msg && <p className="adm-note wide" role="status">{msg}</p>}
          </form>
        )}
        {r.target_type === "user" && <SanctionForm ctx={ctx} userId={r.target_id} reportId={id} />}
      </>}
    </>
  );
}

export function Appeals({ ctx }: { ctx: Ctx }) {
  const [status, setStatus] = useState("submitted");
  const { data, reload } = useLoad<any>(ctx, `/api/admin/appeals?status=${status}`);
  const [answer, setAnswer] = useState<Record<string, string>>({});
  const { msg, busy, run } = useAct(ctx, answer);
  return (
    <>
      <Head title="이의제기"><select aria-label="상태" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">전체</option><option value="submitted">접수</option><option value="reviewing">검토 중</option><option value="accepted">인용</option><option value="rejected">기각</option></select></Head>
      {msg && <p className="adm-note" role="status">{msg}</p>}
      {(data?.appeals ?? []).map((a: any) => (
        <article key={a.id} className="adm-card">
          <header><b>{a.sanction_kind}</b> · {a.sanction_reason} <span className="adm-muted">({a.sanction_status}) · {when(a.created_at)} · <code>{a.user_id}</code></span></header>
          <p className="adm-pre">{a.text}</p>
          {a.answer && <p className="adm-note">답변: {a.answer}</p>}
          {(a.status === "submitted" || a.status === "reviewing") && ctx.admin.permissions.includes("reports.write") && <>
            <textarea aria-label="답변" value={answer[a.id] ?? ""} onChange={(e) => setAnswer({ ...answer, [a.id]: e.target.value })} />
            <div className="adm-row">
              {[["reviewing", "검토 중"], ["accepted", "인용(제재 해제)"], ["rejected", "기각"]].map(([s, l]) => <button key={s} className="adm-btn" disabled={busy || !ctx.admin.writes} onClick={() => void run(`/api/admin/appeals/${a.id}`, { status: s, answer: answer[a.id] ?? "" }, () => { reload(); return "처리했어요."; })}>{l}</button>)}
            </div>
          </>}
        </article>
      ))}
      {data && !data.appeals.length && <p className="adm-muted">이의제기가 없어요.</p>}
    </>
  );
}

export function Suggestions({ ctx }: { ctx: Ctx }) {
  const [q, setQ] = useState({ status: "", category: "", sort: "latest", page: 0 });
  const [open, setOpen] = useState<string | null>(null);
  const { data, reload } = useLoad<any>(ctx, `/api/admin/suggestions?${new URLSearchParams({ ...q, page: String(q.page) })}`);
  if (open) return <SuggestionAdmin ctx={ctx} id={open} back={() => { setOpen(null); reload(); }} />;
  return (
    <>
      <Head title="사용자 제안">
        <select aria-label="상태" value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value, page: 0 })}><option value="">전체 상태</option>{Object.entries(SG_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="분류" value={q.category} onChange={(e) => setQ({ ...q, category: e.target.value, page: 0 })}><option value="">전체 분류</option>{Object.entries(SG_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="정렬" value={q.sort} onChange={(e) => setQ({ ...q, sort: e.target.value })}><option value="latest">최신순</option><option value="top">추천순</option></select>
      </Head>
      <Table cols={["작성", "분류", "제목", "추천", "신고", "상태", ""]} rows={(data?.items ?? []).map((s: any) => [when(s.createdAt), (SG_CATEGORY[s.category as keyof typeof SG_CATEGORY] ?? s.category) + (s.private ? " · 비공개" : "") + (s.guest ? " · 비회원" : ""), s.title, s.votes, s.reports + (s.hidden ? " (숨김)" : ""), SG_STATUS[s.status as keyof typeof SG_STATUS], <button key="o" className="adm-link" onClick={() => setOpen(s.id)}>열기</button>])} />
      {data && <Pager page={q.page} total={data.total} size={data.pageSize} go={(page) => setQ({ ...q, page })} />}
    </>
  );
}
export const SG_STATUS = { received: "접수", reviewing: "검토 중", adopted: "채택", in_progress: "개발 중", done: "구현 완료", on_hold: "보류", declined: "미채택" } as const;
export const SG_CATEGORY = { feature: "신규 기능", uiux: "UI/UX 개선", item: "상품 아이디어", mode: "게임 모드", bug: "버그 제보", etc: "기타 건의", security: "보안 취약점(비공개)", privacy: "개인정보·민감 문의(비공개)" } as const;
/** FEEDBACK-2 (#202): reproduction details the reporter chose to attach — known keys only, rendered as text nodes. */
const REPRO_LABELS = [["browser", "브라우저"], ["os", "운영체제"], ["screen", "화면 크기"], ["build", "빌드"], ["page", "페이지"], ["mode", "게임 모드"], ["error", "오류 코드"]] as const;
export function ReproInfo({ repro }: { repro: Record<string, unknown> }) {
  const rows = REPRO_LABELS.filter(([k]) => typeof repro[k] === "string" || typeof repro[k] === "number").map(([k, label]) => [label, String(repro[k]).slice(0, 200)]);
  if (!rows.length) return null;
  return <Table cols={["재현 정보", "값"]} rows={rows} />;
}
export function SuggestionAdmin({ ctx, id, back }: { ctx: Ctx; id: string; back: () => void }) {
  const { data, reload } = useLoad<any>(ctx, `/api/admin/suggestions/${id}`);
  const s = data?.suggestion;
  const [f, setF] = useState<{ status: string; answer: string; adoptReason: string; coins: string; gems: string; expiresAt?: string; noExpiry?: boolean } | null>(null);
  const { msg, busy, run } = useAct(ctx, { id, f });
  useEffect(() => { if (s && !f) setF({ status: s.status, answer: s.answer ?? "", adoptReason: "", coins: "0", gems: "0" }); }, [s, f]);
  const write = ctx.admin.permissions.includes("suggestions.write");
  return (
    <>
      <Head title={s?.title ?? "제안"} note={id}><button className="adm-btn" onClick={back}>목록</button></Head>
      {s && f && <>
        <p className="adm-muted">{s.author} · {when(s.createdAt)} · 추천 {s.votes} · 신고 {s.reports}{s.hidden ? " · 숨김" : ""}{s.private ? " · 비공개" : ""}</p>
        <p className="adm-pre">{s.body}</p>
        {s.guest && <p className="adm-note">로그인하지 않은 사용자의 비공개 제보예요. 작성자 계정이 없어 답변 알림과 채택 보상을 보낼 수 없어요.</p>}
        {s.repro && typeof s.repro === "object" && <ReproInfo repro={s.repro} />}
        <form className="adm-form" onSubmit={(e) => e.preventDefault()}>
          <label>상태<select value={f.status} disabled={!write} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(SG_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {f.status === "adopted" && s.status !== "adopted" && <label className="wide">채택 사유(기록)<input value={f.adoptReason} onChange={(e) => setF({ ...f, adoptReason: e.target.value })} /></label>}
          <label className="wide">운영자 답변(공개)<textarea value={f.answer} disabled={!write} onChange={(e) => setF({ ...f, answer: e.target.value })} /></label>
          <div className="wide adm-row">
            {write && <button className="adm-btn primary" disabled={busy || !ctx.admin.writes} onClick={() => void run(`/api/admin/suggestions/${id}`, { status: f.status, answer: f.answer, ...(f.adoptReason ? { adoptReason: f.adoptReason } : {}) }, () => { reload(); return "저장했어요."; })}>저장</button>}
            <button className="adm-btn" disabled={busy || !ctx.admin.writes} onClick={() => void run(`/api/admin/suggestions/${id}`, { hidden: !s.hidden }, () => { reload(); return s.hidden ? "다시 보이게 했어요." : "숨겼어요."; })}>{s.hidden ? "숨김 해제" : "숨기기"}</button>
          </div>
          {write && !s.guest && ["adopted", "in_progress", "done"].includes(s.status) && <>
            <h2 className="adm-h2 wide">채택 감사 보상(1회, 승인 필요)</h2>
            <label>코인<input inputMode="numeric" value={f.coins} onChange={(e) => setF({ ...f, coins: e.target.value.replace(/\D/g, "") })} /></label>
            <label>보석<input inputMode="numeric" value={f.gems} onChange={(e) => setF({ ...f, gems: e.target.value.replace(/\D/g, "") })} /></label>
            <label>수령 만료(비우면 30일)<input type="datetime-local" disabled={f.noExpiry} value={f.noExpiry ? "" : f.expiresAt ?? ""} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} /></label>
            <label className="adm-check"><input type="checkbox" checked={!!f.noExpiry} onChange={(e) => setF({ ...f, noExpiry: e.target.checked })} />수령 만료 없음(무기한)</label>
            <p className="adm-muted wide">작성만으로는 지급하지 않아요(승인 필요).</p>
            <button className="adm-btn" disabled={busy || !ctx.admin.writes} onClick={() => void run(`/api/admin/suggestions/${id}/reward`, { coins: Number(f.coins) || 0, gems: Number(f.gems) || 0, ...(f.noExpiry ? { expiresAt: "none" } : f.expiresAt ? { expiresAt: toTime(f.expiresAt) } : {}) }, drafted)}>보상 초안 만들기</button>
          </>}
          {msg && <p className="adm-note wide" role="status">{msg}</p>}
        </form>
        <h2 className="adm-h2">처리 이력</h2>
        <Table cols={["시각", "관리자", "변경"]} rows={(data.history ?? []).map((h: any) => [when(h.at), <code key="b">{h.by}</code>, JSON.stringify(h.change)])} />
      </>}
    </>
  );
}
