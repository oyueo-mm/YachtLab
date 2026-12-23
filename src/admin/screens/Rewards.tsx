/**
 * ADMIN-4E 보상 관리 (OWNER ADMIN-4 §9 + 03:18Z step-up): grant form in meaning units (보상 · 대상 · 일정), recipient
 * search with multi-select (existing GET /api/admin/members only), direct id input kept, a mailbox preview, the
 * server preview, and the campaign history with status/delivery detail.
 *
 * Safety rules kept as they were (the client never relaxes them):
 *  - the client estimate is a hint; "지급 초안 만들기" is enabled only after a SERVER preview of exactly the request
 *    on screen (any change after the preview needs a new preview), and the server re-checks everything on the draft;
 *  - every write (draft, retry, cancel) goes through useAdminAction: one request at a time, the body frozen at the
 *    click, the passkey step-up only when the server answers REAUTH_*, no resend if the inputs changed meanwhile;
 *  - AR-2 per-account caps, the typed total-issuance confirmation at approval, the approval rule, the audit log and
 *    the one-per-account delivery id (op:<campaign>) all stay on the server.
 */
import { useMemo, useState } from "react";
import { useAdminAction, useLoad, type Ctx } from "../core";
import { RatioBar } from "../ui/charts";
import {
  Badge, Button, Callout, Card, Checkbox, ConfirmDialog, CopyButton, DataTable, DateTimeInput, Drawer, EmptyState, ErrorState, Field, FilterBar, FormGrid, FormSection,
  KeyValue, NumberInput, PageHeader, Pagination, SearchInput, Segmented, Select, StatCard, StatGrid, StatusBadge, TextArea, TextInput, UpdatedAt, useUnsavedGuard, type Column, type StatusMap,
} from "../ui/components";
import { dateTime, num, until } from "../ui/format";
import { useSavedFilter, useZone } from "../ui/prefs";
import { MEMBER_STATUS, MemberName, isMemberId, memberQuery, rewardHandoff } from "./Users";
import "./people.css";

/** Display mirror of worker/src/admin/roles.ts CONFIRM_ISSUANCE_AT (the server is what enforces it at approval). */
const CONFIRM_AT = { recipients: 20, coins: 2000, gems: 100 };
const HOUR = 3600_000, DAY = 86_400_000;

type Target = "users" | "segment" | "all";
type Recipient = { userId: string; nickname: string | null };
type Form = { title: string; message: string; coins: string; gems: string; target: Target; joinedAfter?: number; joinedBefore?: number; activeWithinDays: string; scheduledAt?: number; expiresAt?: number; noExpiry: boolean };
const BLANK: Form = { title: "", message: "", coins: "0", gems: "0", target: "users", activeWithinDays: "", noExpiry: false };
type Preview = { recipients: number; coinsEach: number; gemsEach: number; totalCoins: number; totalGems: number; scheduledAt: number; expiresAt: number | null; note?: string };

export const CAMPAIGN_STATUS: StatusMap = { scheduled: ["예약", "info"], sending: ["전달 중", "accent"], sent: ["전달 완료", "ok"], cancelled: ["중단", "neutral"] };
const DELIVERY: [key: string, label: string, color: string][] = [["done", "전달", "var(--ok)"], ["pending", "대기", "var(--info)"], ["failed", "실패", "var(--danger)"], ["cancelled", "취소", "var(--neutral)"], ["expired", "만료", "var(--warn)"]];
const TARGET_LABEL: Record<string, string> = { users: "개별 회원", segment: "조건(세그먼트)", all: "전체(색인된 회원)" };
type Campaign = { id: string; actionId: string; status: string; scheduledAt: number; createdAt: number; title: string; coins: number; gems: number; expiresAt: number | null; target: string; deliveries: Record<string, number> };

const amount = (c: number, g: number) => [c ? `코인 ${num(c)}` : "", g ? `보석 ${num(g)}` : ""].filter(Boolean).join(" · ") || "—";
const int = (s: string) => (s ? Number(s) : 0);

/** The request exactly as the server receives it (also the key a server preview is tied to). */
function requestBody(f: Form, recipients: Recipient[]) {
  return {
    title: f.title, message: f.message, coins: int(f.coins), gems: int(f.gems),
    scheduledAt: f.scheduledAt ?? null,
    expiresAt: f.noExpiry ? "none" : f.expiresAt ?? null,
    target: f.target === "users" ? { type: "users", userIds: recipients.map((r) => r.userId) }
      : f.target === "all" ? { type: "all" }
      : { type: "segment", joinedAfter: f.joinedAfter, joinedBefore: f.joinedBefore, activeWithinDays: f.activeWithinDays ? Number(f.activeWithinDays) : undefined },
  };
}

/** Pre-submit hints (the server re-validates; these only explain what it would refuse). */
function problems(f: Form, recipients: Recipient[], now: number): Partial<Record<"title" | "amount" | "target" | "schedule" | "expiry" | "segment", string>> {
  const p: ReturnType<typeof problems> = {};
  if (f.title.trim().length < 2) p.title = "제목을 2자 이상 입력해 주세요.";
  if (int(f.coins) + int(f.gems) === 0) p.amount = "코인이나 보석 중 하나 이상을 1 이상으로 정해 주세요.";
  if (f.target === "users" && !recipients.length) p.target = "받을 회원을 한 명 이상 골라 주세요.";
  if (f.target === "segment" && f.activeWithinDays && (Number(f.activeWithinDays) < 1 || Number(f.activeWithinDays) > 365)) p.segment = "최근 활동 일수는 1~365일이에요.";
  if (f.target === "segment" && f.joinedAfter && f.joinedBefore && f.joinedAfter >= f.joinedBefore) p.segment = "가입 이후 시각이 가입 이전 시각보다 앞서야 해요.";
  if (f.scheduledAt !== undefined && (f.scheduledAt < now - 60_000 || f.scheduledAt > now + 60 * DAY)) p.schedule = "지급 예약은 지금부터 60일 안이어야 해요.";
  if (!f.noExpiry) {
    const base = f.scheduledAt ?? now;
    if (f.expiresAt === undefined) p.expiry = "수령 만료 시각을 정하거나 ‘무기한’을 선택해 주세요.";
    else if (f.expiresAt < base + HOUR) p.expiry = "수령 만료는 지급 시각 1시간 뒤 이후여야 해요.";
  }
  return p;
}

export function Rewards({ ctx }: { ctx: Ctx }) {
  const zone = useZone();
  const [handoff] = useState(() => rewardHandoff.take());
  const [f, setF] = useState<Form>(BLANK);
  const [recipients, setRecipients] = useState<Recipient[]>(handoff);
  const [preview, setPreview] = useState<{ key: string; data: Preview; at: number } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const set = (patch: Partial<Form>) => setF((x) => ({ ...x, ...patch }));
  const body = useMemo(() => requestBody(f, recipients), [f, recipients]);
  const key = JSON.stringify(body);
  const fresh = preview?.key === key ? preview.data : null;
  const [now] = useState(() => Date.now());
  const issues = problems(f, recipients, Date.now());
  const invalid = Object.keys(issues).length > 0;
  const dirty = key !== JSON.stringify(requestBody(BLANK, []));
  useUnsavedGuard(dirty);

  const pv = useAdminAction(key);
  const act = useAdminAction(key);
  const hist = useHistory(ctx);
  const writes = ctx.admin.writes;

  // client estimate: exact count only for an explicit member list; segment/all need the server
  const estCount = f.target === "users" ? recipients.length : null;
  const coinsEach = int(f.coins), gemsEach = int(f.gems);
  const count = fresh ? fresh.recipients : estCount;
  const bulk = f.target !== "users" || recipients.length > CONFIRM_AT.recipients;
  const large = coinsEach > CONFIRM_AT.coins || gemsEach > CONFIRM_AT.gems;

  const runPreview = () => void pv.run<{ preview: Preview }>("/api/admin/rewards/preview", body, { toastError: true, done: (r) => setPreview({ key, data: r.preview, at: Date.now() }) });
  const runDraft = () => void act.run<{ actionId: string }>("/api/admin/rewards", body, {
    success: (r) => `지급 초안을 만들었어요(작업 ${r.actionId}). ‘승인 대기’에서 승인하면 실행돼요.`,
    done: () => { setConfirm(false); setPreview(null); setF(BLANK); setRecipients([]); hist.reload(); },
  }).then((r) => { if (!r.ok) setConfirm(false); });

  return (
    <>
      <PageHeader title="보상 관리" description="회원 알림함으로 보상을 보내는 지급 초안을 만들어요. 회원이 수령할 때 경제 원장에 계정당 1회만 기록돼요." />
      <div className="pp-layout">
        <div className="ui-stack ui-gap-4" role="group" aria-label="보상 지급 양식">
          <FormSection title="1. 보상 내용" description="알림함에 보이는 제목·안내 문구와 1인당 지급량이에요.">
            <FormGrid cols={2}>
              <Field label="제목" required wide error={f.title && issues.title} hint={`${f.title.length} / 60자`}>
                <TextInput maxLength={60} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="예: 점검 보상" />
              </Field>
              <Field label="안내 문구" optional wide hint={`${f.message.length} / 500자 · 글자로만 표시돼요`}>
                <TextArea maxLength={500} rows={3} value={f.message} onChange={(e) => set({ message: e.target.value })} />
              </Field>
              <Field label="코인(1인)">
                <NumberInput value={f.coins} onChange={(coins) => set({ coins: coins || "0" })} unit="코인" />
              </Field>
              <Field label="보석(1인)">
                <NumberInput value={f.gems} onChange={(gems) => set({ gems: gems || "0" })} unit="보석" />
              </Field>
            </FormGrid>
            {issues.amount && dirty && <p className="ui-field-error" role="note">{issues.amount}</p>}
            {large && <p className="ui-hint">1인당 코인 {num(CONFIRM_AT.coins)} 또는 보석 {num(CONFIRM_AT.gems)}을 넘으면 승인할 때 총 발행량을 다시 입력해요.</p>}
          </FormSection>

          <FormSection title="2. 지급 대상">
            <Segmented label="지급 대상 방식" value={f.target} onChange={(target) => set({ target })} options={[{ value: "users", label: "개별 회원" }, { value: "segment", label: "조건" }, { value: "all", label: "전체" }]} />
            {f.target === "users" && <RecipientPicker ctx={ctx} value={recipients} onChange={setRecipients} error={dirty ? issues.target : undefined} />}
            {f.target === "segment" && (
              <FormGrid cols={3}>
                <Field label="가입 이후" optional><DateTimeInput value={f.joinedAfter} onChange={(joinedAfter) => set({ joinedAfter })} /></Field>
                <Field label="가입 이전" optional><DateTimeInput value={f.joinedBefore} onChange={(joinedBefore) => set({ joinedBefore })} /></Field>
                <Field label="최근 N일 안에 활동" optional hint="KST 일 단위, 1~365일"><NumberInput value={f.activeWithinDays} onChange={(activeWithinDays) => set({ activeWithinDays })} unit="일" /></Field>
                {issues.segment && <p className="ui-field-error ui-field-wide" role="note">{issues.segment}</p>}
              </FormGrid>
            )}
            {(f.target === "segment" || f.target === "all") && <Callout tone="info">회원 색인(색인 배포 이후 활동한 계정) 기준이에요. 대상 수는 서버 미리보기로 확인하고, 초안에는 그 수가 상한으로 고정돼요. 승인할 때 총 발행량을 다시 입력해요.</Callout>}
          </FormSection>

          <FormSection title="3. 일정" description={`시각은 ${zone === "kst" ? "KST" : "UTC"} 기준으로 입력해요(상단에서 전환).`}>
            <FormGrid cols={2}>
              <Field label="지급 예약" optional hint="비우면 승인 즉시 지급돼요. 60일 안." error={issues.schedule}>
                <DateTimeInput value={f.scheduledAt} min={now} onChange={(scheduledAt) => set({ scheduledAt })} />
              </Field>
              <Field label="수령 만료" hint="지급 1시간 뒤 이후" error={!f.noExpiry && dirty ? issues.expiry : undefined}>
                <DateTimeInput value={f.noExpiry ? undefined : f.expiresAt} disabled={f.noExpiry} onChange={(expiresAt) => set({ expiresAt })} />
              </Field>
            </FormGrid>
            <div className="ui-row">
              <Checkbox checked={f.noExpiry} onChange={(noExpiry) => set({ noExpiry })} label="수령 만료 없음(무기한)" />
              {!f.noExpiry && [7, 14, 30].map((d) => <Button key={d} size="sm" variant="ghost" onClick={() => set({ expiresAt: (f.scheduledAt ?? Date.now()) + d * DAY })}>지급 후 {d}일</Button>)}
            </div>
          </FormSection>
        </div>

        <aside className="pp-aside ui-stack ui-gap-4" aria-label="지급 미리보기">
          <Card title="지급 미리보기" description={fresh ? <>서버 계산 · {dateTime(preview!.at, zone, true)}</> : "아래 수치는 화면 입력으로 계산한 예상이에요. 최종 대상·총량은 서버 미리보기로 확인해요."}>
            <div className="ui-stack ui-gap-3">
            <StatGrid dense>
              <StatCard label="지급 대상" value={count === null ? null : num(count)} unit="명" state={count === null ? "unsupported" : undefined} hint={fresh ? "서버 확인" : f.target === "users" ? "입력 기준 예상" : "서버 미리보기 필요"} />
              <StatCard label="1인당" value={amount(coinsEach, gemsEach)} />
              <StatCard label="총 코인 발행" value={count === null ? null : num(count * coinsEach)} unit="코인" state={count === null ? "unsupported" : undefined} />
              <StatCard label="총 보석 발행" value={count === null ? null : num(count * gemsEach)} unit="보석" state={count === null ? "unsupported" : undefined} />
            </StatGrid>
            <KeyValue cols={1} items={[
              ["지급 시각", f.scheduledAt ? dateTime(f.scheduledAt, zone) : "승인 즉시"],
              ["수령 만료", f.noExpiry ? "만료 없음(무기한)" : f.expiresAt ? dateTime(f.expiresAt, zone) : "—"],
              ["승인 단계", bulk || large ? <span key="c">다른 단계에서 승인 · <b>총 발행량 재입력 필요</b></span> : "‘승인 대기’에서 승인"],
              ...(fresh?.note ? [["서버 안내", fresh.note] as [string, string]] : []),
            ]} />
            {preview && !fresh && <Callout tone="warn">미리보기 이후 입력이 바뀌었어요. 다시 미리보기 해야 초안을 만들 수 있어요.</Callout>}
            {fresh && fresh.recipients === 0 && <Callout tone="warn">서버 기준 지급 대상이 없어요.</Callout>}
            <div className="pp-actions">
              <Button icon="eye" onClick={runPreview} disabled={invalid} loading={pv.busy}>서버 미리보기</Button>
              <Button variant="primary" disabled={!fresh || !fresh.recipients || invalid || !writes || act.busy} loading={act.busy} onClick={() => setConfirm(true)}>지급 초안 만들기</Button>
            </div>
            {invalid && dirty && <p className="ui-hint">{Object.values(issues)[0]}</p>}
            {(pv.step === "passkey" || act.step === "passkey") && <p className="ui-hint" role="status">패스키 확인 중… 완료되면 같은 요청을 이어서 보내요.</p>}
            {act.msg && <p className="ui-hint" role="status">{act.msg}</p>}
            </div>
          </Card>
          <Card title="알림함 미리보기" description="회원이 보게 될 모습(텍스트로만 표시)">
            <div className="pp-mail" aria-label="알림함 항목 미리보기">
              <div className="pp-mail-title">{f.title || <span className="ui-muted">제목</span>}</div>
              {f.message && <p className="pp-mail-body">{f.message}</p>}
              <div className="pp-mail-foot">
                <span className="pp-mail-reward">{amount(coinsEach, gemsEach)}</span>
                <span className="ui-muted">{f.noExpiry ? "기한 없음" : f.expiresAt ? `${dateTime(f.expiresAt, zone)}까지 수령` : "수령 기한 미정"}</span>
              </div>
            </div>
          </Card>
        </aside>
      </div>

      <ConfirmDialog open={confirm && !!fresh} onClose={() => !act.busy && setConfirm(false)} busy={act.busy} confirmLabel="초안 만들기" title="지급 초안 만들기"
        body={fresh && <>
          <KeyValue cols={1} items={[
            ["제목", f.title], ["대상", `${TARGET_LABEL[f.target]} · ${num(fresh.recipients)}명`], ["1인당", amount(fresh.coinsEach, fresh.gemsEach)],
            ["총 발행", <b key="t">{amount(fresh.totalCoins, fresh.totalGems)}</b>], ["지급 시각", f.scheduledAt ? dateTime(f.scheduledAt, zone) : "승인 즉시"],
            ["수령 만료", f.noExpiry ? "만료 없음" : dateTime(f.expiresAt, zone)],
          ]} />
          <p className="ui-hint">초안은 아직 지급되지 않아요. ‘승인 대기’에서 승인해야 실행돼요{bulk || large ? "(승인할 때 총 발행량을 다시 입력)" : ""}.</p>
        </>}
        onConfirm={runDraft} />

      <History ctx={ctx} h={hist} />
    </>
  );
}

/* ------------------------------------------------------------ recipient picker ------------------------------------------------------------ */

function RecipientPicker({ ctx, value, onChange, error }: { ctx: Ctx; value: Recipient[]; onChange: (v: Recipient[]) => void; error?: string }) {
  const canSearch = ctx.admin.permissions.includes("users.read");
  const [input, setInput] = useState("");
  const [term, setTerm] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [raw, setRaw] = useState("");
  const [bad, setBad] = useState<string[]>([]);
  const res = useLoad<{ total: number; pageSize: number; members: { userId: string; nickname: string | null; status: string; lastActive: string }[] }>(ctx, canSearch && term !== null ? `/api/admin/members?${memberQuery(term, "", "active", page)}` : null);
  const picked = useMemo(() => new Set(value.map((r) => r.userId)), [value]);
  const toggle = (m: Recipient) => onChange(picked.has(m.userId) ? value.filter((r) => r.userId !== m.userId) : [...value, { userId: m.userId, nickname: m.nickname }]);
  const rows = res.data?.members ?? null;
  const allOnPage = !!rows?.length && rows.every((m) => picked.has(m.userId));
  const addRaw = () => {
    const parts = raw.split(/[\s,]+/).filter(Boolean);
    const ok = parts.filter(isMemberId), wrong = parts.filter((p) => !isMemberId(p));
    const add = [...new Set(ok)].filter((id) => !picked.has(id)).map((userId) => ({ userId, nickname: null }));
    onChange([...value, ...add]);
    setBad(wrong);
    setRaw(wrong.join("\n"));
  };
  const nickCount = useMemo(() => { const n = new Map<string, number>(); for (const m of rows ?? []) if (m.nickname) n.set(m.nickname, (n.get(m.nickname) ?? 0) + 1); return n; }, [rows]);
  const cols: Column<{ userId: string; nickname: string | null; status: string; lastActive: string }>[] = [
    { key: "pick", header: <span className="sr-only">선택</span>, width: "44px", render: (m) => <Checkbox checked={picked.has(m.userId)} onChange={() => toggle(m)} label={<span className="sr-only">{m.nickname ?? m.userId} 선택</span>} /> },
    { key: "m", header: "회원", render: (m) => <MemberName nickname={m.nickname} userId={m.userId} dup={m.nickname ? nickCount.get(m.nickname) : undefined} /> },
    { key: "s", header: "상태", render: (m) => <StatusBadge status={m.status} map={MEMBER_STATUS} /> },
    { key: "a", header: "최근 활동일", hideBelow: "md", render: (m) => <span className="num">{m.lastActive}</span> },
  ];
  const SHOW = 30;
  return (
    <div className="ui-stack ui-gap-3">
      {canSearch ? (
        <div className="ui-stack ui-gap-2">
          <SearchInput label="받을 회원 검색" placeholder="닉네임 또는 u_… 입력 후 Enter" value={input} onChange={setInput} onSubmit={(v) => { setTerm(v); setPage(0); }} />
          {term !== null && (res.error && !res.data ? <ErrorState message={res.error} onRetry={res.reload} compact /> : (
            <>
              <DataTable caption="회원 검색 결과" dense rows={rows} loading={res.loading} rowKey={(m) => m.userId} columns={cols} empty={`‘${term}’에 맞는 회원이 없어요.`} />
              {res.data && (
                <div className="ui-row ui-justify-between">
                  <Button size="sm" variant="ghost" disabled={!rows?.length} onClick={() => onChange(allOnPage ? value.filter((r) => !rows!.some((m) => m.userId === r.userId)) : [...value, ...rows!.filter((m) => !picked.has(m.userId)).map((m) => ({ userId: m.userId, nickname: m.nickname }))])}>
                    {allOnPage ? "이 페이지 선택 해제" : "이 페이지 모두 선택"}
                  </Button>
                  <Pagination page={page} pageSize={res.data.pageSize} total={res.data.total} onPage={setPage} />
                </div>
              )}
            </>
          ))}
        </div>
      ) : <p className="ui-hint">회원 검색 권한(users.read)이 없어 회원 ID를 직접 입력해요.</p>}

      <details className="pp-raw" open={!canSearch || undefined}>
        <summary>회원 ID 직접 입력</summary>
        <Field label="회원 ID(쉼표·줄바꿈으로 여러 명)" hint="u_ 뒤 22자. 형식이 맞는 ID만 추가돼요(존재하지 않는 계정은 지급 때 건너뛰어요)." error={bad.length ? `형식이 맞지 않는 ${num(bad.length)}개는 추가하지 않았어요.` : undefined}>
          <TextArea rows={3} value={raw} onChange={(e) => { setRaw(e.target.value); setBad([]); }} spellCheck={false} />
        </Field>
        <Button size="sm" icon="plus" disabled={!raw.trim()} onClick={addRaw}>목록에 추가</Button>
      </details>

      <div className="pp-picked" aria-live="polite">
        <div className="ui-row ui-justify-between">
          <strong>선택한 회원 <span className="num">{num(value.length)}</span>명</strong>
          {value.length > 0 && <Button size="sm" variant="ghost" icon="x" onClick={() => onChange([])}>모두 해제</Button>}
        </div>
        {value.length ? (
          <ul className="pp-chips">
            {value.slice(0, SHOW).map((r) => (
              <li key={r.userId} className="pp-chip" title={r.userId}>
                <span>{r.nickname || "(닉네임 미확인)"}</span><code>{r.userId.slice(0, 8)}…</code>
                <button type="button" className="pp-chip-x" aria-label={`${r.nickname || r.userId} 선택 해제`} onClick={() => onChange(value.filter((x) => x.userId !== r.userId))}>×</button>
              </li>
            ))}
            {value.length > SHOW && <li className="ui-muted">외 {num(value.length - SHOW)}명</li>}
          </ul>
        ) : <p className={error ? "ui-field-error" : "ui-hint"}>{error ?? "검색 결과에서 고르거나 회원 ID를 직접 입력해 주세요."}</p>}
        {value.length > CONFIRM_AT.recipients && <p className="ui-hint">{num(CONFIRM_AT.recipients)}명을 넘으면 승인할 때 총 발행량을 다시 입력해요.</p>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- history ---------------------------------------------------------------- */

function useHistory(ctx: Ctx) {
  const [page, setPage] = useState(0);
  const load = useLoad<{ campaigns: Campaign[] }>(ctx, `/api/admin/rewards?page=${page}`);
  return { ...load, page, setPage };
}

const delivered = (c: Campaign) => c.deliveries.done ?? 0;
const deliveryTotal = (c: Campaign) => Object.values(c.deliveries).reduce((a, b) => a + b, 0);

function History({ ctx, h }: { ctx: Ctx; h: ReturnType<typeof useHistory> }) {
  const zone = useZone();
  const [status, setStatus] = useSavedFilter<string>("rewards.status", "");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => (h.data?.campaigns ?? []).filter((c) => (!status || c.status === status) && (!q || c.title.includes(q) || c.id.includes(q) || c.actionId.includes(q))), [h.data, status, q]);
  const current = h.data?.campaigns.find((c) => c.id === open) ?? null;
  const cols: Column<Campaign>[] = [
    { key: "t", header: "캠페인", render: (c) => <span className="pp-member"><span className="pp-member-name">{c.title}</span><span className="pp-member-id"><code>{c.id}</code></span></span>, sort: (c) => c.title },
    { key: "a", header: "1인 보상", render: (c) => <span className="num">{amount(c.coins, c.gems)}</span> },
    { key: "g", header: "대상", hideBelow: "md", render: (c) => TARGET_LABEL[c.target] ?? c.target },
    { key: "w", header: "지급 시각", nowrap: true, render: (c) => <span className="num">{dateTime(c.scheduledAt, zone)}</span>, sort: (c) => c.scheduledAt },
    { key: "s", header: "상태", render: (c) => <StatusBadge status={c.status} map={CAMPAIGN_STATUS} />, sort: (c) => c.status },
    { key: "d", header: "전달", render: (c) => {
      const t = deliveryTotal(c);
      return <span className="pp-status"><span className="num">{t ? `${num(delivered(c))} / ${num(t)}` : "—"}</span>{c.deliveries.failed ? <Badge tone="danger">실패 {num(c.deliveries.failed)}</Badge> : null}</span>;
    } },
  ];
  return (
    <Card title="지급 이력" description="승인된 지급(캠페인)이에요. 초안·승인 대기 중인 지급은 ‘승인 대기’에서 확인해요." pad={false}
      actions={<><UpdatedAt at={h.at} /><Button size="sm" icon="refresh" onClick={h.reload} loading={h.loading && !!h.data}>새로고침</Button></>}>
      <div className="pp-pad">
        <FilterBar>
          <SearchInput label="캠페인 검색(현재 페이지)" placeholder="제목·캠페인 ID·작업 ID" value={q} onChange={setQ} onSubmit={setQ} />
          <Select size="sm" label="상태" value={status} onChange={setStatus} options={[{ value: "", label: "전체 상태" }, ...Object.entries(CAMPAIGN_STATUS).map(([value, [label]]) => ({ value, label }))]} />
        </FilterBar>
        {(q || status) && <p className="ui-hint">검색·상태 필터는 현재 페이지(최근 50건 단위) 안에서만 적용돼요.</p>}
      </div>
      {h.error && !h.data ? <div className="pp-pad"><ErrorState message={h.error} onRetry={h.reload} compact /></div> : (
        <>
          <DataTable caption="지급 이력" rows={h.data ? rows : null} loading={h.loading} rowKey={(c) => c.id} columns={cols} selected={open} onRowClick={(c) => setOpen(c.id)}
            empty={h.data?.campaigns.length ? "조건에 맞는 지급이 없어요." : <EmptyState compact icon="rewards" title="아직 승인된 지급이 없어요" />} />
          {h.data && <div className="pp-pad"><Pagination page={h.page} pageSize={50} hasNext={h.data.campaigns.length >= 50} onPage={h.setPage} /></div>}
        </>
      )}
      <Drawer open={!!current} onClose={() => setOpen(null)} title={current?.title ?? "지급 상세"} subtitle={current && <span className="pp-member-id"><code>{current.id}</code><CopyButton value={current.id} label="캠페인 ID 복사" /></span>}>
        {current && <CampaignDetail ctx={ctx} c={current} reload={h.reload} />}
      </Drawer>
    </Card>
  );
}

function CampaignDetail({ ctx, c, reload }: { ctx: Ctx; c: Campaign; reload: () => void }) {
  const zone = useZone();
  const [ask, setAsk] = useState<"retry" | "cancel" | null>(null);
  const act = useAdminAction({ c: c.id, ask });
  const total = deliveryTotal(c);
  const canWrite = ctx.admin.writes;
  const cancellable = c.status === "scheduled" || c.status === "sending";
  return (
    <div className="ui-stack ui-gap-4">
      <div className="ui-row"><StatusBadge status={c.status} map={CAMPAIGN_STATUS} /></div>
      <KeyValue cols={2} items={[
        ["1인 보상", amount(c.coins, c.gems)],
        ["대상", TARGET_LABEL[c.target] ?? c.target],
        ["지급 시각", dateTime(c.scheduledAt, zone)],
        ["수령 만료", c.expiresAt === null ? "만료 없음" : until(c.expiresAt, zone)],
        ["승인 시각", dateTime(c.createdAt, zone)],
        ["작업 ID", <span key="a" className="pp-member-id"><code>{c.actionId}</code><CopyButton value={c.actionId} label="작업 ID 복사" /></span>],
        ["지급 누계(전달 완료 기준)", total ? amount(delivered(c) * c.coins, delivered(c) * c.gems) : "—"],
      ]} />
      {total ? (
        <RatioBar title="전달 현황" unit="건" parts={DELIVERY.filter(([k]) => c.deliveries[k]).map(([k, label, color]) => ({ label, color, value: c.deliveries[k] ?? 0 }))} csvName={`reward-${c.id}`} />
      ) : <EmptyState compact icon="clock" title={c.status === "scheduled" ? "지급 시각이 되면 전달이 시작돼요" : "전달 기록이 없어요"} />}
      <p className="ui-hint">‘전달’은 알림함에 넣은 건수예요(수령 여부는 회원별 알림함에서 확인). 같은 회원에게는 캠페인당 한 번만 전달돼요.</p>
      {(c.deliveries.failed || cancellable) && (
        <div className="ui-row">
          {c.deliveries.failed ? <Button disabled={!canWrite} loading={act.busy && ask === "retry"} onClick={() => setAsk("retry")}>실패 {num(c.deliveries.failed)}건 다시 보내기</Button> : null}
          {cancellable && <Button variant="danger" disabled={!canWrite} loading={act.busy && ask === "cancel"} onClick={() => setAsk("cancel")}>지급 중단</Button>}
        </div>
      )}
      {act.step === "passkey" && <p className="ui-hint" role="status">패스키 확인 중… 완료되면 같은 요청을 이어서 보내요.</p>}
      {act.msg && <p className="ui-hint" role="status">{act.msg}</p>}
      <ConfirmDialog open={!!ask} onClose={() => !act.busy && setAsk(null)} busy={act.busy} tone={ask === "cancel" ? "danger" : "primary"}
        title={ask === "cancel" ? "지급 중단" : "실패 건 다시 보내기"} confirmLabel={ask === "cancel" ? "중단" : "다시 보내기"}
        body={ask === "cancel"
          ? <p>아직 전달하지 않은 건을 모두 취소해요. 이미 전달된 {num(delivered(c))}건은 그대로이고, 받지 않은 보상은 회원 상세의 알림함에서 회수할 수 있어요.</p>
          : <p>실패한 {num(c.deliveries.failed)}건을 다시 대기열에 넣어요. 같은 회원에게 두 번 지급되지 않아요.</p>}
        onConfirm={() => { if (!ask) return; const which = ask; void act.run<{ delivered?: number }>(`/api/admin/rewards/${c.id}/${which}`, {}, {
          success: (r) => (which === "cancel" ? `지급을 중단했어요. 이미 전달된 ${num(r.delivered ?? 0)}건은 회원별로 회수할 수 있어요.` : "실패 건을 다시 보내요(중복 지급 없음)."),
          done: () => { setAsk(null); reload(); },
        }).then((r) => { if (!r.ok) setAsk(null); }); }} />
    </div>
  );
}
