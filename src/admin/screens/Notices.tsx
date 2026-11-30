import { useState } from "react";
import { useLoad, type Ctx } from "../core";
import { Head, Table, when, toTime, useAct } from "./kit";

export function Notices({ ctx }: { ctx: Ctx }) {
  const blank = { id: "", kind: "notice", title: "", body: "", important: false, publishAt: "", endAt: "" };
  const [f, setF] = useState(blank);
  const { msg, busy, run } = useAct(ctx, f);
  const { data, reload } = useLoad<any>(ctx, "/api/admin/notices");
  const local = (t: number | null) => (t ? new Date(t - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");
  const save = (status: "draft" | "published") => void run("/api/admin/notices", { ...f, id: f.id || undefined, status, publishAt: toTime(f.publishAt), endAt: toTime(f.endAt) ?? null }, () => { reload(); setF(blank); return status === "published" ? "게시(예약)했어요." : "초안으로 저장했어요."; });
  return (
    <>
      <Head title="공지사항" note="게시된 공지는 /api/notices로 회원 화면(알림·공지)에 나가요. 중요 공지는 상단 배너 후보입니다." />
      <form className="adm-form" onSubmit={(e) => e.preventDefault()}>
        <label>분류<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="notice">공지</option><option value="maintenance">점검</option><option value="update">업데이트</option><option value="event">이벤트</option></select></label>
        <label>제목<input value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label className="adm-check"><input type="checkbox" checked={f.important} onChange={(e) => setF({ ...f, important: e.target.checked })} />중요 공지</label>
        <label>게시 시작(비우면 즉시)<input type="datetime-local" value={f.publishAt} onChange={(e) => setF({ ...f, publishAt: e.target.value })} /></label>
        <label>게시 종료<input type="datetime-local" value={f.endAt} onChange={(e) => setF({ ...f, endAt: e.target.value })} /></label>
        <label className="wide">내용(텍스트만)<textarea rows={6} maxLength={4000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
        <div className="wide adm-row">
          <button className="adm-btn" disabled={busy || !ctx.admin.writes} onClick={() => save("draft")}>초안 저장</button>
          <button className="adm-btn primary" disabled={busy || !ctx.admin.writes} onClick={() => save("published")}>게시</button>
          {f.id && <button className="adm-btn" onClick={() => setF(blank)}>새 공지</button>}
        </div>
        {msg && <p className="adm-note wide" role="status">{msg}</p>}
      </form>
      <Table cols={["분류", "제목", "중요", "게시", "상태", ""]} rows={(data?.notices ?? []).map((n: any) => [n.kind, n.title, n.important ? "중요" : "", `${when(n.publishAt)}${n.endAt ? " ~ " + when(n.endAt) : ""}`, n.status,
        <span key="a" className="adm-row">{n.status !== "ended" && <button className="adm-link" onClick={() => setF({ id: n.id, kind: n.kind, title: n.title, body: n.body, important: n.important, publishAt: local(n.publishAt), endAt: local(n.endAt) })}>수정</button>}{n.status !== "ended" && <button className="adm-link" onClick={() => void run(`/api/admin/notices/${n.id}/end`, {}, () => { reload(); return "종료했어요."; })}>종료</button>}</span>])} />
    </>
  );
}
