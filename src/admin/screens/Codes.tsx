import { useState } from "react";
import { useLoad, type Ctx } from "../core";
import { Head, Table, when, toTime, useAct, drafted } from "./kit";

export function Codes({ ctx }: { ctx: Ctx }) {
  const [f, setF] = useState({ code: "", title: "", coins: "0", gems: "0", startsAt: "", endsAt: "", maxTotal: "100", unlimited: false, perAccount: "1", perUnlimited: false, joinedBefore: "" });
  const [open, setOpen] = useState<string | null>(null);
  const { msg, busy, run } = useAct(ctx, f);
  const { data, reload } = useLoad<any>(ctx, "/api/admin/codes");
  const red = useLoad<any>(ctx, open ? `/api/admin/codes/${open}/redemptions` : null);
  return (
    <>
      <Head title="교환 코드" note={'코드는 초안으로 만들어지고 승인 후에만 활성화돼요. 전체 100회 초과·무제한·큰 금액 코드는 승인 때 총 발행량(무제한이면 "무제한")을 다시 입력해요. 종료를 비우면 만료 없음. 비활성화는 즉시.'} />
      <form className="adm-form" onSubmit={(e) => { e.preventDefault(); void run("/api/admin/codes", { code: f.code || undefined, title: f.title, coins: Number(f.coins) || 0, gems: Number(f.gems) || 0, startsAt: toTime(f.startsAt), endsAt: toTime(f.endsAt) ?? null, maxTotal: f.unlimited ? "unlimited" : Number(f.maxTotal), perAccount: f.perUnlimited ? "unlimited" : Number(f.perAccount) || 1, joinedBefore: toTime(f.joinedBefore) ?? null }, (r) => { reload(); return drafted(r); }); }}>
        <label>코드(비우면 자동)<input value={f.code} maxLength={24} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></label>
        <label>이름<input value={f.title} maxLength={60} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label>코인<input inputMode="numeric" value={f.coins} onChange={(e) => setF({ ...f, coins: e.target.value.replace(/\D/g, "") })} /></label>
        <label>보석<input inputMode="numeric" value={f.gems} onChange={(e) => setF({ ...f, gems: e.target.value.replace(/\D/g, "") })} /></label>
        <label>시작<input type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></label>
        <label>종료(비우면 만료 없음)<input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></label>
        <label>전체 사용 횟수<input inputMode="numeric" disabled={f.unlimited} value={f.unlimited ? "" : f.maxTotal} onChange={(e) => setF({ ...f, maxTotal: e.target.value.replace(/\D/g, "") })} /></label>
        <label className="adm-check"><input type="checkbox" checked={f.unlimited} disabled={f.perUnlimited} onChange={(e) => setF({ ...f, unlimited: e.target.checked })} />전체 무제한(승인 때 "무제한" 재확인)</label>
        <label>계정별 횟수(기본 1회)<input inputMode="numeric" disabled={f.perUnlimited} value={f.perUnlimited ? "" : f.perAccount} onChange={(e) => setF({ ...f, perAccount: e.target.value.replace(/\D/g, "") })} /></label>
        <label className="adm-check"><input type="checkbox" checked={f.perUnlimited} disabled={f.unlimited} onChange={(e) => setF({ ...f, perUnlimited: e.target.checked })} />계정별 무제한(전체 횟수는 숫자로)</label>
        <label>대상: 이 시각 이전 가입자만<input type="datetime-local" value={f.joinedBefore} onChange={(e) => setF({ ...f, joinedBefore: e.target.value })} /></label>
        <button className="adm-btn primary" disabled={busy || !ctx.admin.writes}>코드 초안 만들기</button>
        {msg && <p className="adm-note wide" role="status">{msg}</p>}
      </form>
      <Table cols={["코드", "이름", "보상", "기간", "사용", "상태", ""]} rows={(data?.codes ?? []).map((c: any) => [<code key="c">{c.code}</code>, c.title, `${c.coins}/${c.gems}`, `${when(c.starts_at)} ~ ${c.ends_at >= Number.MAX_SAFE_INTEGER ? "만료 없음" : when(c.ends_at)}`, `${c.used} / ${c.max_total === 0 ? "무제한" : c.max_total} (계정당 ${c.per_account === 0 ? "무제한" : c.per_account})`, c.status,
        <span key="a" className="adm-row"><button className="adm-link" onClick={() => setOpen(c.id)}>사용 이력</button>{c.status !== "inactive" && <button className="adm-link" onClick={() => void run(`/api/admin/codes/${c.id}/deactivate`, {}, () => { reload(); return "비활성화했어요."; })}>비활성화</button>}</span>])} />
      {open && <><h2 className="adm-h2">사용 이력 · {open}</h2><Table cols={["회원", "회차", "상태", "시각"]} rows={(red.data?.redemptions ?? []).map((r: any) => [<code key="u">{r.user_id}</code>, r.n, r.status, when(r.at)])} /></>}
    </>
  );
}
