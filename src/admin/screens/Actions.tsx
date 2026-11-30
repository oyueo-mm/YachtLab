import { useState, type ReactNode } from "react";
import "./screens.css";
import { useAdminAction, useLoad, type Ctx } from "../core";
import { Badge, Button, Callout, ConfirmDialog, CopyButton, EmptyState, ErrorState, Field, KeyValue, Loading, NumberInput, PageHeader, Pagination, StatusBadge, Tabs, TextInput, type StatusMap, type Tone } from "../ui/components";
import { dateTime, num, relative, until } from "../ui/format";
import { useZone } from "../ui/prefs";

/** ADMIN-3: the total issuance an approval must type back (mirror of worker/src/admin/api.ts issuanceConfirmation). */
type IssuanceNeed = { coins: number; gems: number; unlimited: boolean; coinsEach: number; gemsEach: number; perAccount: number | null; maxTotal: number | null; memberBound: { coins: number; gems: number } | null };
type Action = { id: string; kind: string; status: string; preview: any; result: any; created_by: string; created_at: number; decided_by?: string | null; decided_at?: number | null; issuance: IssuanceNeed | null; confirmSanction: string | null };

const KIND: Record<string, string> = { "reward.campaign": "보상 지급", "code.activate": "교환 코드 활성화", "sanction.apply": "제재 실행", "suggestion.reward": "제안 채택 보상" };
export const ACTION_STATUS: StatusMap = { pending: ["승인 대기", "info"], executing: ["실행 중단 · 재개 필요", "warn"], executed: ["실행됨", "ok"], failed: ["실패", "danger"], rejected: ["반려", "neutral"], cancelled: ["취소", "neutral"] };
const SANCTION: Record<string, string> = { warning: "경고", nickname_reset: "닉네임 초기화", restrict: "기간제 이용 제한", suspend: "이용 정지" };
const TARGET: Record<string, string> = { users: "개별 회원", segment: "조건(세그먼트)", all: "전체(색인된 회원)" };
const TABS = [["pending", "대기"], ["executing", "실행 중단"], ["executed", "실행됨"], ["failed", "실패"], ["rejected", "반려"], ["cancelled", "취소"], ["", "전체"]] as const;

/** Risk shown to the approver (display only; the server's confirmations are what enforce it). */
function risk(a: Action): [string, Tone] {
  if (a.confirmSanction || (a.kind === "sanction.apply" && a.preview?.kind === "suspend")) return ["높음", "danger"];
  if (a.issuance) return ["높음 · 총량 확인", "danger"];
  if (a.kind === "sanction.apply") return ["중간", "warn"];
  return ["보통", "neutral"];
}
const amount = (coins: unknown, gems: unknown) => `코인 ${num(coins)} · 보석 ${num(gems)}`;

/** A readable summary of what approving will do — only fields the server returned (raw JSON stays in 상세). */
function Summary({ a }: { a: Action }) {
  const zone = useZone();
  const p = a.preview ?? {};
  const t = (x: unknown) => (typeof x === "number" ? until(x, zone) : x === null ? "만료 없음" : "—");
  let items: [ReactNode, ReactNode][] = [];
  if (a.kind === "reward.campaign") items = [
    ["대상", `${TARGET[p.target?.type] ?? p.target?.type ?? "—"}${p.target?.count ? ` · 입력 ${num(p.target.count)}명` : ""}`],
    ["지급 대상 수", `${num(p.recipients)}명`],
    ["1인당", amount(p.coinsEach, p.gemsEach)],
    ["총 발행", <b key="t">{amount(p.totalCoins, p.totalGems)}</b>],
    ["지급 시각", p.scheduledAt ? dateTime(p.scheduledAt, zone) : "승인 즉시"],
    ["수령 만료", p.expiresAt === "none" ? "만료 없음" : t(p.expiresAt)],
    ["정책", p.policyVersion ?? "—"],
    ["비고", p.note ?? "—"],
  ];
  else if (a.kind === "code.activate") items = [
    ["코드", p.code ? <code key="c">{p.code}</code> : "—"],
    ["이름", p.title ?? "—"],
    ["1회 보상", amount(p.coins, p.gems)],
    ["전체 사용 횟수", p.max_total === 0 ? "무제한" : `${num(p.max_total)}회`],
    ["계정당", p.per_account === 0 ? "무제한" : `${num(p.per_account)}회`],
    ["사용 기간", `${t(p.starts_at)} ~ ${t(p.ends_at)}`],
    ["대상", p.joined_before ? `${dateTime(p.joined_before, zone)} 이전 가입자` : "모든 회원"],
    ["정책", p.policyVersion ?? "—"],
  ];
  else if (a.kind === "sanction.apply") items = [
    ["대상", <span key="u">{p.nickname ?? "(닉네임 없음)"} <code>{p.userId}</code></span>],
    ["종류", SANCTION[p.kind] ?? p.kind],
    ["기간", p.kind === "restrict" || p.kind === "suspend" ? (p.days ? `${num(p.days)}일` : "무기한") : "—"],
    ["사유(회원에게 통지)", p.reason ?? "—"],
    ...(p.reportId ? ([["관련 신고", <code key="r">{p.reportId}</code>]] as [ReactNode, ReactNode][]) : []),
  ];
  else if (a.kind === "suggestion.reward") items = [
    ["제안", p.title ?? "—"],
    ["받는 회원", <code key="u">{p.userId}</code>],
    ["보상", amount(p.coins, p.gems)],
    ["수령 만료", t(p.expiresAt)],
    ["사유", p.reason ?? "—"],
    ["정책", p.policyVersion ?? "—"],
  ];
  return items.length ? <KeyValue items={items} cols={2} /> : <p className="ui-muted">이 작업 종류의 요약이 없어요. 원본 내용을 확인해 주세요.</p>;
}

function ResultLine({ a }: { a: Action }) {
  const r = a.result;
  if (!r) return null;
  const parts = typeof r === "object" ? Object.entries(r).filter(([, v]) => typeof v !== "object").slice(0, 6).map(([k, v]) => `${k} ${typeof v === "number" ? num(v) : String(v)}`) : [String(r)];
  return <p className="ui-hint">실행 결과: {parts.join(" · ") || "상세 보기 참고"}</p>;
}

export function Actions({ ctx }: { ctx: Ctx }) {
  const zone = useZone();
  const [status, setStatus] = useState<string>("pending");
  const [page, setPage] = useState(0);
  const { data, error, loading, reload } = useLoad<{ actions: Action[] }>(ctx, `/api/admin/actions?status=${status}&page=${page}`);
  const pendingCount = useLoad<{ actions: Action[] }>(ctx, status === "pending" ? null : "/api/admin/actions?status=pending");
  const [confirm, setConfirm] = useState<Record<string, string>>({});
  const [issued, setIssued] = useState<Record<string, { coins: string; gems: string; text: string }>>({});
  const [sanctionTyped, setSanctionTyped] = useState<Record<string, string>>({});
  // after an automatic passkey check the request is resent only if nothing the operator typed changed meanwhile
  const act = useAdminAction({ confirm, issued, sanctionTyped });
  const [ask, setAsk] = useState<{ a: Action; op: "reject" | "cancel" } | null>(null);
  const approver = ctx.admin.permissions.includes("approve");
  const list = data?.actions ?? null;
  const pending = status === "pending" ? list : pendingCount.data?.actions ?? null;
  const after = () => { reload(); pendingCount.reload(); };

  const ready = (a: Action) => {
    const need = a.issuance, iv = issued[a.id] ?? { coins: "", gems: "", text: "" };
    return (confirm[a.id] ?? "") === a.id
      && (!a.confirmSanction || (sanctionTyped[a.id] ?? "").trim() === a.confirmSanction)
      && (!need || (need.unlimited ? iv.text.trim() === "무제한" : iv.coins !== "" && iv.gems !== "" && Number(iv.coins) === need.coins && Number(iv.gems) === need.gems));
  };
  const approveBody = (a: Action) => {
    const need = a.issuance, iv = issued[a.id] ?? { coins: "", gems: "", text: "" };
    return { confirm: (confirm[a.id] ?? "").trim(), ...(a.confirmSanction ? { confirmSanction: (sanctionTyped[a.id] ?? "").trim() } : {}), ...(need ? { confirmIssuance: need.unlimited ? iv.text.trim() : { coins: Number(iv.coins), gems: Number(iv.gems) } } : {}) };
  };
  const approve = (a: Action) => void act.run(`/api/admin/actions/${a.id}/approve`, approveBody(a), {
    success: () => `${KIND[a.kind] ?? a.kind} 작업을 승인·실행했어요.`,
    done: after,
  });
  const resume = (a: Action) => void act.run(`/api/admin/actions/${a.id}/resume`, { confirm: (confirm[a.id] ?? "").trim() }, { success: "작업을 다시 실행했어요(같은 효과는 한 번만 적용돼요).", done: after });

  return (
    <>
      <PageHeader title="승인 대기" description={<>초안으로 만든 지급·코드·제재는 승인해야 실행돼요{ctx.admin.selfApprove ? "(현재 본인 승인 허용, 본인 초안은 작성 뒤 패스키 재확인)" : ""}. 승인 버튼을 누를 때 패스키 확인이 필요하면 자동으로 요청하고, 확인 뒤 같은 승인을 이어서 실행해요. 대량·무제한·큰 금액은 총 발행량을 입력해야 해요.</>}
        actions={<Button icon="refresh" onClick={after}>새로고침</Button>} />
      {act.step === "passkey" && <Callout tone="info" title="패스키 확인 중">확인이 끝나면 같은 작업을 이어서 실행해요. 취소하면 아무것도 실행하지 않고 입력은 그대로 남아요.</Callout>}
      {act.msg.startsWith("⚠") && <Callout tone="danger" title="실행하지 않았어요">{act.msg.slice(2)}</Callout>}
      <Tabs label="작업 상태" value={status} onChange={(v) => { setStatus(v); setPage(0); }} tabs={TABS.map(([v, l]) => ({ value: v, label: l, count: v === "pending" ? pending?.length : undefined, more: v === "pending" && (pending?.length ?? 0) >= 50 }))} />
      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !list ? <Loading /> : !list?.length ? (
        <EmptyState icon="success" title={status === "pending" ? "승인할 작업이 없어요" : "해당하는 작업이 없어요"} body={status === "pending" ? "보상 관리·교환 코드·제재에서 초안을 만들면 여기에 나타나요." : undefined} />
      ) : (
        <div className="adm-actions">
          {list.map((a) => {
            const need = a.issuance, iv = issued[a.id] ?? { coins: "", gems: "", text: "" };
            const [rl, rt] = risk(a);
            return (
              <article key={a.id} className="ui-card adm-action">
                <header className="adm-action-head">
                  <div className="adm-action-title">
                    <h2>{KIND[a.kind] ?? a.kind}</h2>
                    <StatusBadge status={a.status} map={ACTION_STATUS} />
                    {a.status === "pending" && <Badge tone={rt} icon={rt === "danger"}>위험도 {rl}</Badge>}
                  </div>
                  <div className="adm-action-meta">
                    <span className="ui-row ui-nowrap">작업 ID <code>{a.id}</code><CopyButton value={a.id} label="작업 ID 복사" /></span>
                    <span title={dateTime(a.created_at, zone, true)}>요청 {relative(a.created_at)}</span>
                    <span>작성 <code>{a.created_by}</code></span>
                    {a.decided_by && <span>결정 <code>{a.decided_by}</code>{a.decided_at ? ` · ${dateTime(a.decided_at, zone)}` : ""}</span>}
                  </div>
                </header>
                <div className="ui-card-body ui-stack ui-gap-4">
                  <Summary a={a} />
                  <ResultLine a={a} />
                  <details className="adm-raw">
                    <summary>원본 내용(JSON) 보기</summary>
                    <pre className="ui-pre">{JSON.stringify({ preview: a.preview, ...(a.result ? { result: a.result } : {}) }, null, 2)}</pre>
                  </details>
                  {a.status === "pending" && approver && (
                    <div className="adm-approve" role="group" aria-label="승인 확인">
                      {a.confirmSanction && (
                        <Field label={<>무기한 정지 확인 — <b>{a.confirmSanction}</b> 입력</>} hint="해제는 회원 제재 목록에서 언제든 할 수 있어요.">
                          <TextInput aria-label="무기한 정지 확인" placeholder={a.confirmSanction} value={sanctionTyped[a.id] ?? ""} onChange={(e) => setSanctionTyped({ ...sanctionTyped, [a.id]: e.target.value })} />
                        </Field>
                      )}
                      {need && (
                        <div className="adm-issuance-box">
                          {need.unlimited ? (
                            <>
                              <p><b>전체 사용 횟수 무제한</b> · 1회 코인 {num(need.coinsEach)}, 보석 {num(need.gemsEach)} · 계정당 {need.perAccount ?? "무제한"}회{need.memberBound ? ` · 현재 회원 기준 최대 코인 ${num(need.memberBound.coins)}, 보석 ${num(need.memberBound.gems)}` : ""}</p>
                              <p className="ui-hint">새로 가입하는 회원도 쓸 수 있어 실제 발행량은 이보다 커질 수 있어요.</p>
                              <Field label={<><b>무제한</b> 입력</>}><TextInput aria-label="무제한 확인" placeholder="무제한" value={iv.text} onChange={(e) => setIssued({ ...issued, [a.id]: { ...iv, text: e.target.value } })} /></Field>
                            </>
                          ) : (
                            <>
                              <p><b>총 발행량 확인</b> — 코인 {num(need.coins)}, 보석 {num(need.gems)}{need.maxTotal ? ` (${num(need.maxTotal)}${a.kind === "code.activate" ? "회" : "명"} × 코인 ${num(need.coinsEach)}, 보석 ${num(need.gemsEach)})` : ""}</p>
                              <div className="ui-formgrid ui-formgrid-2">
                                <Field label="총 코인"><NumberInput aria-label="총 코인 확인" unit="코인" value={iv.coins} onChange={(v) => setIssued({ ...issued, [a.id]: { ...iv, coins: v } })} /></Field>
                                <Field label="총 보석"><NumberInput aria-label="총 보석 확인" unit="보석" value={iv.gems} onChange={(v) => setIssued({ ...issued, [a.id]: { ...iv, gems: v } })} /></Field>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                      <Field label="작업 ID 확인" hint="위의 작업 ID를 그대로 입력하세요.">
                        <TextInput aria-label="확인용 작업 ID" placeholder={a.id} autoComplete="off" value={confirm[a.id] ?? ""} onChange={(e) => setConfirm({ ...confirm, [a.id]: e.target.value.trim() })} />
                      </Field>
                      <div className="ui-row">
                        <Button variant="danger" icon="check" loading={act.busy} disabled={!ctx.admin.writes || !ready(a)} onClick={() => approve(a)}>승인·실행</Button>
                        <Button disabled={act.busy || !ctx.admin.writes} onClick={() => setAsk({ a, op: "reject" })}>반려</Button>
                        <Button variant="ghost" disabled={act.busy || !ctx.admin.writes} onClick={() => setAsk({ a, op: "cancel" })}>작성 취소</Button>
                      </div>
                    </div>
                  )}
                  {a.status === "pending" && !approver && (
                    <div className="ui-row"><Button variant="ghost" disabled={act.busy || !ctx.admin.writes} onClick={() => setAsk({ a, op: "cancel" })}>작성 취소</Button></div>
                  )}
                  {/* SEC-1 2차 ADM-2: an interrupted or failed approved action re-runs the same idempotent effect */}
                  {(a.status === "executing" || a.status === "failed") && approver && (
                    <div className="adm-approve" role="group" aria-label="다시 실행 확인">
                      <Field label="작업 ID 확인" hint="같은 효과는 한 번만 적용돼요(중복 지급 없음)."><TextInput aria-label="확인용 작업 ID" placeholder={a.id} value={confirm[a.id] ?? ""} onChange={(e) => setConfirm({ ...confirm, [a.id]: e.target.value.trim() })} /></Field>
                      <div className="ui-row"><Button variant="danger" icon="refresh" loading={act.busy} disabled={!ctx.admin.writes || confirm[a.id] !== a.id} onClick={() => resume(a)}>다시 실행</Button></div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {list && <Pagination page={page} pageSize={50} hasNext={list.length >= 50} onPage={setPage} />}
      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} busy={act.busy} tone={ask?.op === "reject" ? "danger" : "primary"}
        title={ask?.op === "reject" ? "작업 반려" : "작성 취소"} confirmLabel={ask?.op === "reject" ? "반려" : "작성 취소"}
        body={<p>{ask ? `${KIND[ask.a.kind] ?? ask.a.kind} 작업(${ask.a.id})을 ${ask.op === "reject" ? "반려" : "취소"}할까요? 실행되지 않고 기록만 남아요.` : ""}</p>}
        onConfirm={() => { const x = ask!; setAsk(null); void act.run(`/api/admin/actions/${x.a.id}/${x.op}`, {}, { success: x.op === "reject" ? "반려했어요." : "취소했어요.", done: after }); }} />
    </>
  );
}
