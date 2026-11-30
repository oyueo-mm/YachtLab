import { useState } from "react";
import { useLoad, type Ctx } from "../core";
import { Head, Table, fmt, when, toTime, useAct, drafted } from "./kit";

export function Rewards({ ctx }: { ctx: Ctx }) {
  const [f, setF] = useState({ title: "", message: "", coins: "0", gems: "0", target: "users", userIds: "", joinedAfter: "", joinedBefore: "", activeWithinDays: "", scheduledAt: "", expiresAt: "", noExpiry: false });
  const [preview, setPreview] = useState<any>(null);
  const { msg, busy, run } = useAct(ctx, f);
  const { data, reload } = useLoad<any>(ctx, "/api/admin/rewards");
  const body = () => ({
    title: f.title, message: f.message, coins: Number(f.coins) || 0, gems: Number(f.gems) || 0, scheduledAt: toTime(f.scheduledAt) ?? null, expiresAt: f.noExpiry ? "none" : toTime(f.expiresAt),
    target: f.target === "users" ? { type: "users", userIds: f.userIds.split(/[\s,]+/).filter(Boolean) } : f.target === "all" ? { type: "all" } : { type: "segment", joinedAfter: toTime(f.joinedAfter), joinedBefore: toTime(f.joinedBefore), activeWithinDays: f.activeWithinDays ? Number(f.activeWithinDays) : undefined },
  });
  return (
    <>
      <Head title="보상 관리" note="지급은 알림함 → 회원이 수령할 때 경제 원장에 1회만 기록돼요. 금액·대상·수령 기한은 운영자가 정하고, 대량·큰 금액은 승인 때 총 발행량을 다시 입력해요." />
      <form className="adm-form" onSubmit={(e) => e.preventDefault()}>
        <label>제목<input value={f.title} maxLength={60} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label>코인(1인)<input inputMode="numeric" value={f.coins} onChange={(e) => setF({ ...f, coins: e.target.value.replace(/\D/g, "") })} /></label>
        <label>보석(1인)<input inputMode="numeric" value={f.gems} onChange={(e) => setF({ ...f, gems: e.target.value.replace(/\D/g, "") })} /></label>
        <label className="wide">안내 문구<textarea maxLength={500} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label>
        <label>대상<select value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })}><option value="users">개별 회원</option><option value="segment">조건</option><option value="all">전체(색인된 회원)</option></select></label>
        {f.target === "users" && <label className="wide">회원 ID(쉼표·줄바꿈)<textarea value={f.userIds} onChange={(e) => setF({ ...f, userIds: e.target.value })} /></label>}
        {f.target === "segment" && <>
          <label>가입 이후<input type="datetime-local" value={f.joinedAfter} onChange={(e) => setF({ ...f, joinedAfter: e.target.value })} /></label>
          <label>가입 이전<input type="datetime-local" value={f.joinedBefore} onChange={(e) => setF({ ...f, joinedBefore: e.target.value })} /></label>
          <label>최근 N일 활동<input inputMode="numeric" value={f.activeWithinDays} onChange={(e) => setF({ ...f, activeWithinDays: e.target.value.replace(/\D/g, "") })} /></label>
        </>}
        <label>지급 예약(비우면 승인 즉시)<input type="datetime-local" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} /></label>
        <label>수령 만료<input type="datetime-local" disabled={f.noExpiry} value={f.noExpiry ? "" : f.expiresAt} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} /></label>
        <label className="adm-check"><input type="checkbox" checked={f.noExpiry} onChange={(e) => setF({ ...f, noExpiry: e.target.checked })} />수령 만료 없음(무기한)</label>
        <div className="wide adm-row">
          <button className="adm-btn" disabled={busy} onClick={() => void run("/api/admin/rewards/preview", body(), (r) => { setPreview(r.preview); return "미리보기를 계산했어요."; })}>대상·총량 미리보기</button>
          <button className="adm-btn primary" disabled={busy || !preview || !ctx.admin.writes} onClick={() => void run("/api/admin/rewards", body(), (r) => { reload(); setPreview(null); return drafted(r); })}>지급 초안 만들기</button>
        </div>
        {preview && <p className="adm-note wide">대상 {fmt(preview.recipients)}명 · 1인 {fmt(preview.coinsEach)}코인 {fmt(preview.gemsEach)}보석 · 총 {fmt(preview.totalCoins)}코인 {fmt(preview.totalGems)}보석 · {preview.note}</p>}
        {msg && <p className="adm-note wide" role="status">{msg}</p>}
      </form>
      <h2 className="adm-h2">지급 이력</h2>
      <Table cols={["캠페인", "제목", "1인", "대상", "예약", "상태", "전달", ""]} rows={(data?.campaigns ?? []).map((c: any) => [c.id, c.title, `${c.coins}/${c.gems}`, c.target, when(c.scheduledAt), c.status, Object.entries(c.deliveries).map(([k, v]) => `${k} ${v}`).join(" · ") || "—",
        <span key="a" className="adm-row">{c.deliveries.failed ? <button className="adm-link" onClick={() => void run(`/api/admin/rewards/${c.id}/retry`, {}, () => { reload(); return "실패 건을 다시 보내요(중복 지급 없음)."; })}>실패 재시도</button> : null}{["scheduled", "sending"].includes(c.status) ? <button className="adm-link" onClick={() => void run(`/api/admin/rewards/${c.id}/cancel`, {}, (r) => { reload(); return `중단했어요. 이미 전달된 ${r.delivered}건은 회원별로 회수할 수 있어요.`; })}>중단</button> : null}</span>])} />
    </>
  );
}
