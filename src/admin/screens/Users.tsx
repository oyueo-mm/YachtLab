import { useState } from "react";
import { useLoad, type Ctx } from "../core";
import { Head, Tiles, Msg, Table, Pager, fmt, when, useAct, drafted } from "./kit";

export function Users({ ctx, param }: { ctx: Ctx; param?: string }) {
  const [q, setQ] = useState({ nickname: "", status: "", sort: "created", page: 0 });
  const [input, setInput] = useState("");
  const open = param && /^u_[A-Za-z0-9_-]{22}$/.test(param) ? param : null;
  const setOpen = (id: string | null) => ctx.go("users", id ?? undefined);
  const qs = new URLSearchParams({ nickname: q.nickname, status: q.status, sort: q.sort, page: String(q.page), ...(/^u_/.test(q.nickname) ? { userId: q.nickname, nickname: "" } : {}) });
  const { data, error } = useLoad<any>(ctx, `/api/admin/members?${qs}`);
  if (open) return <Member ctx={ctx} userId={open} back={() => setOpen(null)} />;
  return (
    <>
      <Head title="사용자" note="회원 색인(집계 시작 이후 활동 계정). 이메일·실명·IP는 저장하지 않아요.">
        <form className="adm-search" onSubmit={(e) => { e.preventDefault(); setQ({ ...q, nickname: input.trim(), page: 0 }); }}>
          <input aria-label="닉네임 또는 회원 ID" placeholder="닉네임 또는 u_…" value={input} onChange={(e) => setInput(e.target.value)} />
          <select aria-label="상태" value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value, page: 0 })}>
            <option value="">전체 상태</option><option value="ok">정상</option><option value="warned">경고</option><option value="restricted">제한</option><option value="suspended">정지</option>
          </select>
          <select aria-label="정렬" value={q.sort} onChange={(e) => setQ({ ...q, sort: e.target.value })}><option value="created">가입 최신순</option><option value="active">최근 활동순</option></select>
          <button className="adm-btn">검색</button>
        </form>
      </Head>
      <Msg error={error} loading={!data} />
      {data && <>
        <Table cols={["닉네임", "회원 ID", "가입", "최근 활동(UTC)", "상태", ""]} rows={data.members.map((m: any) => [m.nickname ?? "(없음)", <code key="i">{m.userId}</code>, when(m.createdAt), m.lastActive, m.status + (m.statusUntil ? ` ~${new Date(m.statusUntil).toISOString().slice(0, 10)}` : ""), <button key="o" className="adm-link" onClick={() => setOpen(m.userId)}>상세</button>])} />
        <Pager page={q.page} total={data.total} size={data.pageSize} go={(page) => setQ({ ...q, page })} />
      </>}
    </>
  );
}

export function Member({ ctx, userId, back }: { ctx: Ctx; userId: string; back: () => void }) {
  const { data, error } = useLoad<any>(ctx, `/api/admin/members/${userId}`);
  const rec = data?.account?.records as { mode: string; verification: string; outcome: string; n: number }[] | undefined;
  return (
    <>
      <Head title={data?.account?.nickname ?? "회원 상세"} note={userId}><button className="adm-btn" onClick={back}>목록</button></Head>
      <Msg error={error} loading={!data} />
      {data && <>
        <Tiles items={[["가입", when(data.account.createdAt)], ["최근 활동(UTC)", data.lastActiveDay ?? "미집계"], ["로그인 세션", fmt(data.account.liveSessions)], ["온라인 전적", data.account.online ? `${data.account.online.wins}승 ${data.account.online.losses}패 ${data.account.online.draws}무` : "—"], ["코인 / 보석", `${fmt(data.economy.wallet.coins)} / ${fmt(data.economy.wallet.gems)}`], ["보유 상품", fmt(data.economy.items)], ["업적", fmt(data.economy.achievements)], ["원장 점검", data.ledger.ok ? "일치" : "불일치 " + data.ledger.problems.join(", ")], ["이용 상태", data.standing.suspended ? "정지" : data.standing.restricted ? "제한" : "정상"]]} />
        <h2 className="adm-h2">경기 기록</h2>
        <Table cols={["모드", "검증", "결과", "수"]} rows={(rec ?? []).map((r) => [r.mode, r.verification === "server-verified" ? "서버 검증" : "기기 기록", r.outcome, fmt(r.n)])} />
        <h2 className="adm-h2">주요 상품(강화 단계순)</h2>
        <Table cols={["상품", "단계", "획득"]} rows={data.economy.topItems.map((i: any) => [i.id, i.level, i.via])} />
        <h2 className="adm-h2">제재 이력</h2>
        <Table cols={["ID", "종류", "사유", "기간", "상태"]} rows={data.sanctions.map((s: any) => [s.id, s.kind, s.reason, s.until ? `~${when(s.until)}` : "—", s.status])} />
        <h2 className="adm-h2">알림함(최근)</h2>
        <Table cols={["항목", "보상", "상태"]} rows={data.inbox.map((i: any) => [i.title, i.coins || i.gems ? `${i.coins}코인 ${i.gems}보석` : "—", i.claimedAt ? "수령" : i.revoked ? "회수" : i.expired ? "만료" : "대기"])} />
        <SanctionForm ctx={ctx} userId={userId} />
      </>}
    </>
  );
}

export function SanctionForm({ ctx, userId, reportId }: { ctx: Ctx; userId: string; reportId?: string }) {
  const [f, setF] = useState({ kind: "warning", reason: "", days: "7" });
  const { msg, busy, run } = useAct(ctx, { userId, reportId, f });
  if (!ctx.admin.permissions.includes("sanctions.write")) return null;
  return (
    <form className="adm-form" onSubmit={(e) => { e.preventDefault(); void run("/api/admin/sanctions", { userId, kind: f.kind, reason: f.reason, days: f.kind === "restrict" || f.kind === "suspend" ? (f.days ? Number(f.days) : null) : null, reportId }, (r) => r.actionId ? drafted(r) : "경고를 보냈어요."); }}>
      <h2 className="adm-h2">제재</h2>
      <label>종류<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="warning">경고(즉시)</option><option value="nickname_reset">닉네임 초기화(승인)</option><option value="restrict">기간제 이용 제한(승인)</option><option value="suspend">이용 정지(승인)</option></select></label>
      {(f.kind === "restrict" || f.kind === "suspend") && <label>기간(일){f.kind === "suspend" && " · 비우면 무기한"}<input inputMode="numeric" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value.replace(/\D/g, "") })} /></label>}
      <label className="wide">사유(회원에게 통지됨)<textarea required minLength={4} maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
      <button className="adm-btn danger" disabled={busy || !ctx.admin.writes}>{f.kind === "warning" ? "경고 보내기" : "제재 초안 만들기"}</button>
      {msg && <p className="adm-note" role="status">{msg}</p>}
    </form>
  );
}
