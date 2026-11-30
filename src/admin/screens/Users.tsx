/**
 * ADMIN-4E 사용자 관리 (D-498 §3.5–3.6): member search (nickname or u_ id, status, sort, server pages of 50), a
 * slide-over detail at #/users/u_…, and the sanction form shared with the report screen.
 *
 * Personal data: only what the server's member index and account summary already return (nickname, member id,
 * sign-up time, KST last-active day, standing, game/economy summaries). The server has no email, real name or IP.
 * Every write (sanction, inbox revoke) goes through useAdminAction, so the server decides re-auth and approval.
 */
import { useEffect, useMemo, useState } from "react";
import { useAdminAction, useLoad, type Ctx } from "../core";
import {
  Badge, Button, Callout, Card, ConfirmDialog, CopyButton, DataTable, Drawer, ErrorState, Field, FilterBar, FormGrid, KeyValue, Loading, NumberInput,
  PageHeader, Pagination, SearchInput, Select, StatCard, StatGrid, StatusBadge, Tabs, TextArea, UpdatedAt, type Column, type StatusMap,
} from "../ui/components";
import { dateTime, never, num, relative, until } from "../ui/format";
import { pushRecent, recentItems, useSavedFilter, useZone } from "../ui/prefs";
import "./people.css";

const MEMBER_ID = /^u_[A-Za-z0-9_-]{22}$/;
export const isMemberId = (s: string) => MEMBER_ID.test(s);

export const MEMBER_STATUS: StatusMap = { ok: ["정상", "ok"], warned: ["경고", "warn"], restricted: ["이용 제한", "warn"], suspended: ["이용 정지", "danger"] };
const SANCTION_KIND: Record<string, string> = { warning: "경고", nickname_reset: "닉네임 초기화", restrict: "기간제 이용 제한", suspend: "이용 정지" };
const SANCTION_STATUS: StatusMap = { active: ["적용 중", "danger"], pending: ["대기", "info"], done: ["완료", "neutral"], lifted: ["해제", "ok"], expired: ["기간 만료", "neutral"], void: ["무효", "neutral"] };
const MODE: Record<string, string> = { online: "온라인 대전", ai: "AI 대전" };
const OUTCOME: Record<string, string> = { win: "승", loss: "패", draw: "무" };

/**
 * Hand-off to 보상 관리: the member detail's "보상 지급" puts the member here and opens the reward screen, which takes
 * it once as a preselected recipient. In memory only (not storage); the reward screen still needs a server preview.
 */
let queued: { userId: string; nickname: string | null }[] = [];
export const rewardHandoff = {
  put(list: { userId: string; nickname: string | null }[]) { queued = list.filter((m) => isMemberId(m.userId)); },
  take() { const l = queued; queued = []; return l; },
};

type MemberRow = { userId: string; nickname: string | null; createdAt: number; lastActive: string; status: string; statusUntil: number | null };
type MemberPage = { total: number; page: number; pageSize: number; members: MemberRow[] };

/** Nickname + member id (with copy) — the id is what tells two members with the same nickname apart. */
export function MemberName({ nickname, userId, dup }: { nickname: string | null | undefined; userId: string; dup?: number }) {
  return (
    <span className="pp-member">
      <span className="pp-member-name">{nickname || <span className="ui-muted">(닉네임 없음)</span>}{dup && dup > 1 ? <Badge tone="warn" title="이 페이지에 같은 닉네임이 있어요. 회원 ID로 구분하세요.">같은 닉네임 {dup}</Badge> : null}</span>
      <span className="pp-member-id"><code>{userId}</code><CopyButton value={userId} label="회원 ID 복사" /></span>
    </span>
  );
}

/** "~ 날짜" for a sanction end (FOREVER/null = 무기한). */
function untilText(t: number | null | undefined, zone: ReturnType<typeof useZone>) {
  if (t === null || t === undefined || never(t)) return "무기한";
  return `~ ${dateTime(t, zone)}`;
}

export function memberQuery(term: string, status: string, sort: string, page: number) {
  const id = isMemberId(term);
  return new URLSearchParams({ nickname: id ? "" : term, userId: id ? term : "", status, sort, page: String(page) }).toString();
}

export function Users({ ctx, param }: { ctx: Ctx; param?: string }) {
  const zone = useZone();
  const [status, setStatus] = useSavedFilter<string>("users.status", "");
  const [sort, setSort] = useSavedFilter<string>("users.sort", "created");
  const [term, setTerm] = useState("");
  const [input, setInput] = useState("");
  const [page, setPage] = useState(0);
  const open = param && isMemberId(param) ? param : null;
  const { data, error, loading, at, reload } = useLoad<MemberPage>(ctx, `/api/admin/members?${memberQuery(term, status, sort, page)}`);
  const [recent, setRecent] = useState(recentItems);
  useEffect(() => { if (!open) setRecent(recentItems()); }, [open]);

  const dups = useMemo(() => {
    const n = new Map<string, number>();
    for (const m of data?.members ?? []) if (m.nickname) n.set(m.nickname, (n.get(m.nickname) ?? 0) + 1);
    return n;
  }, [data]);
  const invalidId = /^u_/.test(input.trim()) && !isMemberId(input.trim());

  const cols: Column<MemberRow>[] = [
    { key: "member", header: "회원", render: (m) => <MemberName nickname={m.nickname} userId={m.userId} dup={m.nickname ? dups.get(m.nickname) : undefined} />, sort: (m) => m.nickname ?? "" },
    { key: "status", header: "상태", render: (m) => <span className="pp-status"><StatusBadge status={m.status} map={MEMBER_STATUS} />{m.statusUntil ? <small className="ui-muted">{untilText(m.statusUntil, zone)}</small> : null}</span>, sort: (m) => m.status },
    { key: "created", header: "가입", render: (m) => <span className="num">{dateTime(m.createdAt, zone)}</span>, sort: (m) => m.createdAt, nowrap: true, hideBelow: "md" },
    { key: "active", header: "최근 활동일(KST)", render: (m) => <span className="num">{m.lastActive}</span>, sort: (m) => m.lastActive, nowrap: true },
  ];

  return (
    <>
      <PageHeader title="사용자 관리" description="회원 색인(집계 시작 이후 활동한 계정)에서 회원을 찾고 상세 정보를 확인해요. 이메일·실명·IP는 저장하지 않아요."
        meta={<UpdatedAt at={at} basis="최근 활동일은 KST 일 단위" />}
        actions={<Button icon="refresh" onClick={reload} loading={loading && !!data}>새로고침</Button>} />
      <Card pad={false}>
        <div className="pp-pad">
          <FilterBar end={<Select size="sm" label="정렬" value={sort} onChange={(v) => { setSort(v); setPage(0); }} options={[{ value: "created", label: "가입 최신순" }, { value: "active", label: "최근 활동순" }]} />}>
            <SearchInput label="닉네임 또는 회원 ID" placeholder="닉네임 또는 u_… (Enter)" value={input} onChange={setInput} onSubmit={(v) => { setTerm(v); setPage(0); }} />
            <Select size="sm" label="상태" value={status} onChange={(v) => { setStatus(v); setPage(0); }} options={[{ value: "", label: "전체 상태" }, ...Object.entries(MEMBER_STATUS).map(([value, [label]]) => ({ value, label }))]} />
            {term && <Button size="sm" variant="ghost" icon="x" onClick={() => { setTerm(""); setInput(""); setPage(0); }}>검색 지우기</Button>}
          </FilterBar>
          {invalidId && <p className="ui-hint">회원 ID는 u_ 뒤 22자예요. 형식이 맞지 않으면 닉네임으로 검색해요.</p>}
          {recent.length > 0 && (
            <div className="pp-recent" aria-label="최근 본 회원">
              <span className="ui-muted">최근 본 회원</span>
              {recent.map((r) => <Button key={r.id} size="sm" variant="ghost" icon="user" onClick={() => ctx.go("users", r.id)} title={r.id}>{r.label || r.id.slice(0, 10) + "…"}</Button>)}
            </div>
          )}
        </div>
        {error && !data ? <div className="pp-pad"><ErrorState message={error} onRetry={reload} compact /></div> : (
          <>
            <DataTable caption="회원 목록" columns={cols} rows={data?.members} loading={loading} rowKey={(m) => m.userId} selected={open} onRowClick={(m) => ctx.go("users", m.userId)}
              empty={term ? `‘${term}’에 맞는 회원이 없어요. 닉네임 일부나 정확한 회원 ID로 찾아보세요.` : "조건에 맞는 회원이 없어요."} />
            {data && <div className="pp-pad"><Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} /></div>}
          </>
        )}
      </Card>
      <Drawer open={!!open} onClose={() => ctx.go("users")} width="lg" title="회원 상세" subtitle={open ? <span className="pp-member-id"><code>{open}</code><CopyButton value={open} label="회원 ID 복사" /></span> : null}>
        {open && <Member ctx={ctx} userId={open} />}
      </Drawer>
    </>
  );
}

type Detail = {
  account: { userId: string; provider?: string; nickname: string | null; createdAt: number; lastMatchAt: number | null; liveSessions: number; soloRecords?: number; online: { wins: number; losses: number; draws: number } | null; records: { mode: string; verification: string; outcome: string; n: number }[] };
  lastActiveDay: string | null;
  economy: { enabled: boolean; wallet: { coins: number; gems: number }; items: number; topItems: { id: string; level: number; via: string }[]; achievements: number };
  ledger: { ok: boolean; problems?: string[] };
  standing: { suspended: boolean; restricted: boolean; suspendedUntil: number | null; restrictedUntil: number | null };
  inbox: { id: string; kind: string; title: string; body?: string; coins: number; gems: number; expiresAt: number | null; at: number; claimedAt: number | null; revoked: boolean; expired: boolean }[];
  sanctions: { id: string; kind: string; reason: string; starts_at: number; until: number | null; status: string; report_id?: string | null; action_id?: string | null; lifted_at?: number | null; lift_reason?: string | null }[];
};

const INBOX_STATUS: StatusMap = { claimed: ["수령", "ok"], revoked: ["회수", "neutral"], expired: ["만료", "neutral"], waiting: ["수령 대기", "info"] };
const inboxState = (i: Detail["inbox"][number]) => (i.claimedAt ? "claimed" : i.revoked ? "revoked" : i.expired ? "expired" : "waiting");

export function Member({ ctx, userId }: { ctx: Ctx; userId: string }) {
  const zone = useZone();
  const { data, error, loading, at, reload } = useLoad<Detail>(ctx, `/api/admin/members/${userId}`);
  const [tab, setTab] = useState<"overview" | "games" | "economy" | "sanctions" | "inbox">("overview");
  useEffect(() => { if (data?.account) pushRecent({ kind: "user", id: userId, label: data.account.nickname ?? "" }); }, [data, userId]);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const a = data.account, e = data.economy, s = data.standing;
  const standing = s.suspended ? ["이용 정지", "danger", s.suspendedUntil] as const : s.restricted ? ["이용 제한", "warn", s.restrictedUntil] as const : ["정상", "ok", null] as const;
  const active = data.sanctions.filter((x) => x.status === "active").length;
  const waiting = data.inbox.filter((i) => inboxState(i) === "waiting").length;
  const canReward = ctx.can("rewards");
  return (
    <div className="ui-stack ui-gap-4">
      <div className="pp-detail-head">
        <div className="pp-detail-name">
          <strong>{a.nickname || "(닉네임 없음)"}</strong>
          <Badge tone={standing[1]} dot>{standing[0]}{standing[2] !== null ? ` ${untilText(standing[2], zone)}` : ""}</Badge>
        </div>
        <div className="ui-row">
          {canReward && <Button size="sm" variant="primary" icon="rewards" onClick={() => { rewardHandoff.put([{ userId, nickname: a.nickname }]); ctx.go("rewards"); }}>보상 지급</Button>}
          {ctx.admin.permissions.includes("sanctions.write") && <Button size="sm" icon="shield" onClick={() => setTab("sanctions")}>제재</Button>}
          <Button size="sm" variant="ghost" icon="refresh" onClick={reload} loading={loading}>새로고침</Button>
        </div>
      </div>
      <UpdatedAt at={at} basis="조회는 감사 로그에 남아요" />
      <Tabs label="회원 정보" value={tab} onChange={setTab} tabs={[
        { value: "overview", label: "개요" }, { value: "games", label: "경기" }, { value: "economy", label: "재화·아이템" },
        { value: "sanctions", label: "제재", count: active || null }, { value: "inbox", label: "알림함", count: waiting || null },
      ]} />
      {tab === "overview" && (
        <>
          <KeyValue cols={2} items={[
            ["가입", dateTime(a.createdAt, zone)],
            ["최근 활동일(KST)", data.lastActiveDay ?? <span className="ui-muted">기록 없음</span>],
            ["최근 경기 종료", a.lastMatchAt ? <span title={dateTime(a.lastMatchAt, zone)}>{relative(a.lastMatchAt)}</span> : <span className="ui-muted">기록 없음</span>],
            ["로그인 세션", `${num(a.liveSessions)}개 유효`],
            ["이용 상태", <Badge key="s" tone={standing[1]} dot>{standing[0]}{standing[2] !== null ? ` ${untilText(standing[2], zone)}` : ""}</Badge>],
            ["경제 원장 점검", data.ledger.ok ? <Badge key="l" tone="ok" dot>일치</Badge> : <Badge key="l" tone="danger" dot>불일치 · {(data.ledger.problems ?? []).join(", ")}</Badge>],
          ]} />
          {!data.ledger.ok && <Callout tone="danger" title="원장 불일치">잔액과 원장 기록이 맞지 않아요. 보상 지급 전에 경제 통계·감사 로그를 확인해 주세요.</Callout>}
        </>
      )}
      {tab === "games" && (
        <>
          <StatGrid dense>
            <StatCard label="온라인 승" value={a.online ? num(a.online.wins) : null} state={a.online ? undefined : "empty"} />
            <StatCard label="온라인 패" value={a.online ? num(a.online.losses) : null} state={a.online ? undefined : "empty"} />
            <StatCard label="온라인 무" value={a.online ? num(a.online.draws) : null} state={a.online ? undefined : "empty"} />
            {a.soloRecords !== undefined && <StatCard label="혼자 하기 기록" value={num(a.soloRecords)} />}
          </StatGrid>
          <DataTable caption="경기 기록 요약" dense rows={a.records} rowKey={(r, i) => `${r.mode}-${r.verification}-${r.outcome}-${i}`} empty="경기 기록이 없어요."
            columns={[
              { key: "mode", header: "모드", render: (r) => MODE[r.mode] ?? r.mode },
              { key: "v", header: "검증", render: (r) => r.verification === "server-verified" ? <Badge tone="ok">서버 검증</Badge> : <Badge>기기 기록</Badge> },
              { key: "o", header: "결과", render: (r) => OUTCOME[r.outcome] ?? r.outcome },
              { key: "n", header: "경기 수", align: "right", render: (r) => <span className="num">{num(r.n)}</span>, sort: (r) => r.n },
            ]} />
        </>
      )}
      {tab === "economy" && (
        <>
          {!e.enabled && <Callout tone="info">재화 기능이 꺼져 있는 상태의 값이에요.</Callout>}
          <StatGrid dense>
            <StatCard label="코인" value={num(e.wallet.coins)} />
            <StatCard label="보석" value={num(e.wallet.gems)} />
            <StatCard label="보유 상품" value={num(e.items)} unit="개" />
            <StatCard label="달성 업적" value={num(e.achievements)} unit="개" />
          </StatGrid>
          <DataTable caption="주요 상품(강화 단계순, 최대 10개)" dense rows={e.topItems} rowKey={(r, i) => `${r.id}-${i}`} empty="보유 상품이 없어요."
            columns={[
              { key: "id", header: "상품", render: (r) => <code>{r.id}</code> },
              { key: "lv", header: "강화 단계", align: "right", render: (r) => <span className="num">{num(r.level)}</span>, sort: (r) => r.level },
              { key: "via", header: "획득 경로", render: (r) => r.via },
            ]} />
          <p className="ui-hint">퀘스트 진행·전체 원장 내역은 이 화면에서 제공하지 않아요(서버 요약만 표시).</p>
        </>
      )}
      {tab === "sanctions" && (
        <>
          <DataTable caption="제재 이력" dense rows={data.sanctions} rowKey={(r) => r.id} empty="제재 이력이 없어요."
            columns={[
              { key: "kind", header: "종류", render: (r) => SANCTION_KIND[r.kind] ?? r.kind },
              { key: "st", header: "상태", render: (r) => <StatusBadge status={r.status} map={SANCTION_STATUS} /> },
              { key: "when", header: "기간", render: (r) => <span className="num">{dateTime(r.starts_at, zone)} {r.kind === "restrict" || r.kind === "suspend" ? untilText(r.until, zone) : ""}</span> },
              { key: "reason", header: "사유", render: (r) => <span className="pp-wrap">{r.reason}{r.lift_reason ? <small className="ui-muted"> · 해제 사유: {r.lift_reason}</small> : null}</span> },
              { key: "id", header: "ID", hideBelow: "lg", render: (r) => <code>{r.id}</code> },
            ]} />
          <SanctionForm ctx={ctx} userId={userId} onDone={reload} />
        </>
      )}
      {tab === "inbox" && <Inbox ctx={ctx} userId={userId} items={data.inbox} reload={reload} />}
    </div>
  );
}

function Inbox({ ctx, userId, items, reload }: { ctx: Ctx; userId: string; items: Detail["inbox"]; reload: () => void }) {
  const zone = useZone();
  const [revoke, setRevoke] = useState<Detail["inbox"][number] | null>(null);
  const act = useAdminAction({ revoke: revoke?.id ?? null });
  const canRevoke = ctx.admin.permissions.includes("rewards.write") && ctx.admin.writes;
  return (
    <>
      <DataTable caption="알림함(최근 20건)" dense rows={items} rowKey={(r) => r.id} empty="알림함 항목이 없어요."
        columns={[
          { key: "t", header: "항목", render: (r) => <span className="pp-wrap">{r.title}</span> },
          { key: "r", header: "보상", render: (r) => (r.coins || r.gems ? <span className="num">{[r.coins ? `코인 ${num(r.coins)}` : "", r.gems ? `보석 ${num(r.gems)}` : ""].filter(Boolean).join(" · ")}</span> : <span className="ui-muted">—</span>) },
          { key: "at", header: "받은 시각", hideBelow: "md", render: (r) => <span className="num">{dateTime(r.at, zone)}</span>, sort: (r) => r.at },
          { key: "exp", header: "수령 만료", hideBelow: "lg", render: (r) => until(r.expiresAt, zone) },
          { key: "s", header: "상태", render: (r) => <StatusBadge status={inboxState(r)} map={INBOX_STATUS} /> },
          { key: "x", header: "", render: (r) => canRevoke && inboxState(r) === "waiting" && (r.coins > 0 || r.gems > 0) ? <Button size="sm" variant="ghost" onClick={() => setRevoke(r)}>회수</Button> : null },
        ]} />
      <p className="ui-hint">받지 않은 보상만 회수할 수 있어요. 이미 받은 보상은 원장에서 회수하지 않아요.</p>
      <ConfirmDialog open={!!revoke} onClose={() => !act.busy && setRevoke(null)} tone="danger" confirmLabel="회수" busy={act.busy} title="받지 않은 보상 회수"
        body={revoke && <p>‘{revoke.title}’({[revoke.coins ? `코인 ${num(revoke.coins)}` : "", revoke.gems ? `보석 ${num(revoke.gems)}` : ""].filter(Boolean).join(" · ")})을 이 회원의 알림함에서 회수해요. 회수 기록은 감사 로그에 남아요.</p>}
        onConfirm={() => { if (!revoke) return; void act.run(`/api/admin/members/${userId}/inbox/${encodeURIComponent(revoke.id)}/revoke`, {}, { success: "보상을 회수했어요.", done: () => { setRevoke(null); reload(); } }); }} />
    </>
  );
}

/**
 * Sanction form (also used on the report detail). Warning is immediate; the others become a draft that another
 * step approves (the server decides; an indefinite suspension needs "무기한 정지" typed at approval).
 */
export function SanctionForm({ ctx, userId, reportId, onDone }: { ctx: Ctx; userId: string; reportId?: string; onDone?: () => void }) {
  const [f, setF] = useState({ kind: "warning", reason: "", days: "7" });
  const [confirm, setConfirm] = useState(false);
  const act = useAdminAction({ f, userId, reportId });
  if (!ctx.admin.permissions.includes("sanctions.write")) return null;
  const timed = f.kind === "restrict" || f.kind === "suspend";
  const forever = f.kind === "suspend" && !f.days;
  const reasonOk = f.reason.trim().length >= 4;
  const body = { userId, kind: f.kind, reason: f.reason, days: timed ? (f.days ? Number(f.days) : null) : null, reportId };
  const label = SANCTION_KIND[f.kind] ?? f.kind;
  return (
    <Card title="제재" description="경고는 바로 통지돼요. 닉네임 초기화·이용 제한·이용 정지는 초안을 만든 뒤 ‘승인 대기’에서 승인해야 실행돼요.">
      <form className="ui-stack ui-gap-3" onSubmit={(e) => { e.preventDefault(); if (reasonOk) setConfirm(true); }}>
        <FormGrid cols={2}>
          <Field label="종류">
            <Select value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={[
              { value: "warning", label: "경고(즉시)" }, { value: "nickname_reset", label: "닉네임 초기화(승인)" },
              { value: "restrict", label: "기간제 이용 제한(승인)" }, { value: "suspend", label: "이용 정지(승인)" },
            ]} />
          </Field>
          {timed && (
            <Field label="기간" hint={f.kind === "suspend" ? "비우면 무기한 정지예요." : undefined}>
              <NumberInput value={f.days} onChange={(days) => setF({ ...f, days })} unit="일" placeholder={f.kind === "suspend" ? "무기한" : "일수"} />
            </Field>
          )}
          <Field label="사유(회원에게 통지돼요)" wide required hint={`${f.reason.length} / 500자 · 4자 이상`}>
            <TextArea minLength={4} maxLength={500} rows={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          </Field>
        </FormGrid>
        {forever && <Callout tone="warn" title="무기한 정지">승인할 때 ‘무기한 정지’를 직접 입력해야 실행돼요.</Callout>}
        <div className="ui-row">
          <Button type="submit" variant="danger" disabled={!reasonOk || !ctx.admin.writes} loading={act.busy}>{f.kind === "warning" ? "경고 보내기" : "제재 초안 만들기"}</Button>
          {act.step === "passkey" && <span className="ui-muted" role="status">패스키 확인 중… 완료되면 같은 요청을 이어서 보내요.</span>}
        </div>
        {act.msg && <p className="ui-hint" role="status">{act.msg}</p>}
      </form>
      <ConfirmDialog open={confirm} onClose={() => !act.busy && setConfirm(false)} tone="danger" busy={act.busy} confirmLabel={f.kind === "warning" ? "경고 보내기" : "초안 만들기"} title={`${label} ${f.kind === "warning" ? "보내기" : "초안"}`}
        body={<KeyValue cols={1} items={[["대상", <code key="u">{userId}</code>], ["종류", label], ...(timed ? [["기간", f.days ? `${num(Number(f.days))}일` : "무기한"] as [string, string]] : []), ["사유", <span key="r" className="pp-wrap">{f.reason}</span>]]} />}
        onConfirm={() => void act.run<{ actionId?: string }>("/api/admin/sanctions", body, {
          success: (r) => (r.actionId ? `제재 초안을 만들었어요(작업 ${r.actionId}). ‘승인 대기’에서 승인하면 실행돼요.` : "경고를 보냈어요."),
          done: () => { setConfirm(false); setF({ kind: "warning", reason: "", days: "7" }); onDone?.(); },
        }).then((r) => { if (!r.ok) setConfirm(false); })} />
    </Card>
  );
}
