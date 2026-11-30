/**
 * ADMIN-4F 교환 코드 (OWNER spec §10). Create form in meaning units (코드 · 보상 · 사용 횟수 · 기간·대상) with an
 * issuance preview, and a list with derived states (예약·사용 중·만료·소진·비활성·초안), usage rate and a detail drawer.
 *
 * The rules shown before submit mirror worker/src/admin/store.ts createCode only to guide the operator; the server
 * still validates everything, the code is created as a DRAFT and is activated only by approval (승인 대기), where the
 * total issuance is typed back when needed. Writes go through useAdminAction (automatic passkey step-up, D-496).
 */
import { useMemo, useState } from "react";
import { useAdminAction, useLoad, type Ctx } from "../core";
import {
  Badge, Button, Callout, Card, Checkbox, ConfirmDialog, CopyButton, DataTable, DateTimeInput, Drawer, ErrorState, Field, FormGrid, FormSection,
  KeyValue, NumberInput, PageHeader, Pagination, Row, Segmented, Stack, StatusBadge, Tabs, TextInput, UpdatedAt, useUnsavedGuard, type Column, type StatusMap,
} from "../ui/components";
import { dateTime, num, pct, until } from "../ui/format";
import { useZone } from "../ui/prefs";

type Code = { id: string; code: string; title: string; coins: number; gems: number; starts_at: number; ends_at: number; max_total: number; per_account: number; joined_before: number | null; status: string; created_at?: number; used: number };
type Redemption = { id: string; user_id: string; n: number; status: string; at: number };

/** Display mirror of CONFIRM_ISSUANCE_AT (worker/src/admin/roles.ts): when approval asks for the total issuance. */
const CONFIRM_AT = { codeUses: 100, coins: 2000, gems: 100 };
const CODE_RE = /^[A-Z0-9]{6,20}$/;
const PAGE = 50;

/** Server status (draft / active / inactive) + period and uses → what the operator needs to know. */
export type CodeState = "draft" | "scheduled" | "active" | "expired" | "exhausted" | "inactive";
export function codeState(c: Pick<Code, "status" | "starts_at" | "ends_at" | "max_total" | "used">, now = Date.now()): CodeState {
  if (c.status === "draft") return "draft";
  if (c.status !== "active") return "inactive";
  if (c.ends_at <= now) return "expired";
  if (c.max_total > 0 && c.used >= c.max_total) return "exhausted";
  if (c.starts_at > now) return "scheduled";
  return "active";
}
const STATE: StatusMap = { draft: ["초안 · 승인 전", "info"], scheduled: ["예약", "accent"], active: ["사용 중", "ok"], expired: ["만료", "neutral"], exhausted: ["소진", "warn"], inactive: ["비활성", "neutral"] };
const TABS: { value: "" | CodeState; label: string }[] = [
  { value: "", label: "전체" }, { value: "active", label: "사용 중" }, { value: "scheduled", label: "예약" }, { value: "draft", label: "초안" },
  { value: "exhausted", label: "소진" }, { value: "expired", label: "만료" }, { value: "inactive", label: "비활성" },
];
const RED_STATUS: StatusMap = { done: ["지급 완료", "ok"], reserved: ["처리 중", "warn"] };

type Form = { mode: "auto" | "manual"; code: string; title: string; coins: string; gems: string; startsAt?: number; endsAt?: number; noEnd: boolean; totalMode: "count" | "unlimited"; maxTotal: string; perMode: "count" | "unlimited"; perAccount: string; joinedBefore?: number };
const BLANK: Form = { mode: "auto", code: "", title: "", coins: "", gems: "", noEnd: true, totalMode: "count", maxTotal: "100", perMode: "count", perAccount: "1" };
const normalize = (v: string) => v.toUpperCase().replace(/[\s-]/g, "").replace(/[^A-Z0-9]/g, "");

/** Client-side checks (guidance only — the server's createCode is the authority). */
export function codeFormErrors(f: Form, now = Date.now()) {
  const e: Partial<Record<"code" | "title" | "amount" | "maxTotal" | "perAccount" | "period" | "combo", string>> = {};
  if (f.mode === "manual" && !CODE_RE.test(f.code)) e.code = "영문 대문자·숫자 6~20자로 입력해 주세요(공백·하이픈은 빼고 저장돼요).";
  if (f.title.trim().length < 2) e.title = "코드 이름을 2자 이상 입력해 주세요.";
  if ((Number(f.coins) || 0) + (Number(f.gems) || 0) <= 0) e.amount = "코인이나 보석 중 하나는 1 이상이어야 해요.";
  if (f.totalMode === "count" && !(Number(f.maxTotal) >= 1)) e.maxTotal = "1회 이상 입력하거나 무제한을 고르세요.";
  if (f.perMode === "count" && !(Number(f.perAccount) >= 1)) e.perAccount = "1회 이상 입력하거나 무제한을 고르세요.";
  if (f.totalMode === "unlimited" && f.perMode === "unlimited") e.combo = "전체와 계정별 횟수를 둘 다 무제한으로 할 수는 없어요. 한 계정이 끝없이 받을 수 있기 때문이에요. 둘 중 하나에 숫자를 넣어 주세요.";
  const start = f.startsAt ?? now;
  if (!f.noEnd && f.endsAt === undefined) e.period = "종료 시각을 고르거나 '만료 없음'을 선택해 주세요.";
  else if (!f.noEnd && f.endsAt !== undefined && f.endsAt <= start) e.period = "종료는 시작보다 뒤여야 해요.";
  return e;
}

/** Most a code can issue: total uses × amount; with an unlimited total it is bounded only per account (× members). */
export function codePreview(f: Pick<Form, "coins" | "gems" | "totalMode" | "maxTotal" | "perMode" | "perAccount">) {
  const coins = Number(f.coins) || 0, gems = Number(f.gems) || 0;
  const unlimited = f.totalMode === "unlimited", perUnlimited = f.perMode === "unlimited";
  const max = unlimited ? null : Number(f.maxTotal) || 0, per = perUnlimited ? null : Number(f.perAccount) || 0;
  const confirm = unlimited || perUnlimited || (max ?? 0) > CONFIRM_AT.codeUses || coins > CONFIRM_AT.coins || gems > CONFIRM_AT.gems;
  return { coins, gems, max, per, totalCoins: max === null ? null : max * coins, totalGems: max === null ? null : max * gems, perCoins: per === null ? null : per * coins, perGems: per === null ? null : per * gems, confirm, unbounded: unlimited && perUnlimited };
}
const reward = (coins: number, gems: number) => [coins ? `코인 ${num(coins)}` : "", gems ? `보석 ${num(gems)}` : ""].filter(Boolean).join(" · ") || "—";

export function Codes({ ctx }: { ctx: Ctx }) {
  const zone = useZone();
  const [page, setPage] = useState(0);
  const { data, error, loading, at, reload } = useLoad<{ codes: Code[] }>(ctx, `/api/admin/codes?page=${page}`);
  const [tab, setTab] = useState<"" | CodeState>("");
  const [open, setOpen] = useState<Code | null>(null);
  const [ask, setAsk] = useState<Code | null>(null);
  const deact = useAdminAction(ask?.id ?? null);
  const now = Date.now();
  const rows = data?.codes ?? null;
  const counted = useMemo(() => {
    const m: Partial<Record<CodeState, number>> = {};
    for (const c of rows ?? []) { const s = codeState(c, now); m[s] = (m[s] ?? 0) + 1; }
    return m;
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = tab ? rows?.filter((c) => codeState(c, now) === tab) ?? null : rows;
  const canWrite = ctx.admin.writes;

  const deactivate = (c: Code) => void deact.run(`/api/admin/codes/${c.id}/deactivate`, {}, {
    success: `${c.code} 코드를 비활성화했어요. 이제 사용할 수 없어요.`,
    done: () => { setAsk(null); setOpen(null); reload(); },
  });

  const cols: Column<Code>[] = [
    { key: "code", header: "코드", nowrap: true, render: (c) => <Row wrap={false}><code>{c.code}</code><CopyButton value={c.code} label={`${c.code} 복사`} /></Row>, sort: (c) => c.code },
    { key: "title", header: "이름", render: (c) => c.title, sort: (c) => c.title },
    { key: "reward", header: "1회 보상", render: (c) => reward(c.coins, c.gems), hideBelow: "md" },
    { key: "period", header: "사용 기간", hideBelow: "lg", render: (c) => <span className="num">{dateTime(c.starts_at, zone)} ~ {until(c.ends_at, zone)}</span>, sort: (c) => c.starts_at },
    { key: "use", header: "사용", align: "right", render: (c) => <UseCell c={c} />, sort: (c) => c.used },
    { key: "per", header: "계정당", align: "right", hideBelow: "md", render: (c) => (c.per_account === 0 ? "무제한" : `${num(c.per_account)}회`) },
    { key: "state", header: "상태", render: (c) => <StatusBadge status={codeState(c, now)} map={STATE} /> },
    { key: "a", header: <span className="sr-only">작업</span>, align: "right", render: (c) => <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setOpen(c); }}>상세</Button> },
  ];

  return (
    <>
      <PageHeader title="교환 코드" description="코드는 초안으로 만들어지고 '승인 대기'에서 승인해야 사용할 수 있어요. 비활성화는 즉시 적용돼요."
        meta={<UpdatedAt at={at} basis="목록 최신 50개씩" />} actions={<Button icon="refresh" onClick={reload}>새로고침</Button>} />
      <CodeForm ctx={ctx} onCreated={() => { setPage(0); reload(); }} />
      <Card title="코드 목록" description="상태는 기간과 사용 횟수로 계산해요. 상태 탭은 지금 페이지(최대 50개) 안에서 걸러요.">
        <Stack gap={3}>
          <Tabs label="코드 상태" value={tab} onChange={setTab} tabs={TABS.map((t) => ({ ...t, count: t.value ? counted[t.value] ?? 0 : rows?.length }))} />
          {error ? <ErrorState message={error} onRetry={reload} /> : (
            <DataTable caption="교환 코드" columns={cols} rows={shown} loading={loading} rowKey={(c) => c.id} onRowClick={setOpen} selected={open?.id ?? null}
              empty={tab ? "이 상태의 코드가 이 페이지에 없어요." : "아직 만든 코드가 없어요. 위 양식에서 첫 코드를 만들어 보세요."} />
          )}
          <Pagination page={page} pageSize={PAGE} hasNext={(rows?.length ?? 0) >= PAGE} onPage={setPage} />
        </Stack>
      </Card>
      {open && <CodeDrawer ctx={ctx} code={open} onClose={() => setOpen(null)} onDeactivate={() => setAsk(open)} canWrite={canWrite} />}
      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} onConfirm={() => ask && deactivate(ask)} busy={deact.busy} tone="danger" confirmLabel="비활성화"
        title="코드를 비활성화할까요?" body={ask && <Stack gap={2}><p><code>{ask.code}</code> · {ask.title}</p><p className="ui-muted">회원이 더 이상 이 코드를 쓸 수 없어요. 이미 받은 보상은 그대로예요. 비활성화한 코드는 다시 켤 수 없어요.</p>{deact.step === "passkey" && <Callout tone="info">패스키 확인이 끝나면 이어서 비활성화해요.</Callout>}</Stack>} />
    </>
  );
}

function UseCell({ c }: { c: Code }) {
  if (c.max_total === 0) return <span className="num">{num(c.used)}회 <small className="ui-muted">/ 무제한</small></span>;
  const r = c.used / c.max_total;
  return <span className="num" title={`남은 횟수 ${num(Math.max(0, c.max_total - c.used))}회`}>{num(c.used)} / {num(c.max_total)} <small className="ui-muted">({pct(r, 0)})</small></span>;
}

function CodeForm({ ctx, onCreated }: { ctx: Ctx; onCreated: () => void }) {
  const [f, setF] = useState<Form>(BLANK);
  const [tried, setTried] = useState(false);
  const [made, setMade] = useState<{ code: string; actionId?: string } | null>(null);
  const act = useAdminAction(f);
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const errors = codeFormErrors(f);
  const bad = Object.keys(errors).length > 0;
  const pv = codePreview(f);
  const dirty = JSON.stringify(f) !== JSON.stringify(BLANK);
  useUnsavedGuard(dirty);
  const show = (k: keyof typeof errors) => (tried || k === "combo" ? errors[k] : undefined);

  const submit = () => {
    setTried(true);
    if (bad) return;
    void act.run<{ actionId?: string; code?: string }>("/api/admin/codes", {
      code: f.mode === "manual" ? f.code : undefined,
      title: f.title.trim(),
      coins: Number(f.coins) || 0,
      gems: Number(f.gems) || 0,
      startsAt: f.startsAt,
      endsAt: f.noEnd ? null : f.endsAt,
      maxTotal: f.totalMode === "unlimited" ? "unlimited" : Number(f.maxTotal),
      perAccount: f.perMode === "unlimited" ? "unlimited" : Number(f.perAccount),
      joinedBefore: f.joinedBefore ?? null,
    }, {
      success: "코드 초안을 만들었어요. '승인 대기'에서 승인하면 사용할 수 있어요.",
      done: (r) => { setMade({ code: r.code ?? "", actionId: r.actionId }); setF(BLANK); setTried(false); onCreated(); },
    });
  };

  return (
    <Card title="새 교환 코드" description="모든 항목을 채운 뒤 '코드 초안 만들기'를 누르세요. 초안은 승인 전까지 사용할 수 없어요.">
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Stack gap={4}>
          {made && (
            <Callout tone="ok" title="코드 초안을 만들었어요" action={<Button size="sm" onClick={() => ctx.go("actions")}>승인 대기로 이동</Button>}>
              <Row>{made.code && <><code>{made.code}</code><CopyButton value={made.code} label="만든 코드 복사" /></>}{made.actionId && <span className="ui-muted">작업 {made.actionId}</span>}</Row>
            </Callout>
          )}
          <FormSection title="코드">
            <FormGrid>
              <Stack gap={2}>
                <span className="ui-hint">코드 만들기</span>
                <Segmented label="코드 만들기" value={f.mode} onChange={(mode) => set({ mode })} options={[{ value: "auto", label: "자동 생성(10자)" }, { value: "manual", label: "직접 입력" }]} />
              </Stack>
              {f.mode === "manual" && (
                <Field label="코드" required hint="영문 대문자·숫자 6~20자. 소문자는 대문자로, 공백·하이픈은 빼고 저장돼요." error={show("code")}>
                  <TextInput value={f.code} maxLength={24} autoComplete="off" spellCheck={false} onChange={(e) => set({ code: normalize(e.target.value) })} />
                </Field>
              )}
              <Field label="코드 이름" required hint="관리용 이름이에요(2~60자). 승인 화면과 목록에 표시돼요." error={show("title")}>
                <TextInput value={f.title} maxLength={60} onChange={(e) => set({ title: e.target.value })} />
              </Field>
            </FormGrid>
          </FormSection>

          <FormSection title="보상" description="코드를 한 번 쓸 때 받는 양이에요.">
            <FormGrid>
              <Field label="코인" error={show("amount")}><NumberInput value={f.coins} onChange={(coins) => set({ coins })} unit="코인" placeholder="0" /></Field>
              <Field label="보석"><NumberInput value={f.gems} onChange={(gems) => set({ gems })} unit="보석" placeholder="0" /></Field>
            </FormGrid>
          </FormSection>

          <FormSection title="사용 횟수" description="전체 사용 횟수와 계정별 횟수 중 적어도 하나는 숫자여야 해요.">
            <FormGrid>
              <Stack gap={2}>
                <Segmented label="전체 사용 횟수" value={f.totalMode} onChange={(totalMode) => set({ totalMode })} options={[{ value: "count", label: "횟수 지정" }, { value: "unlimited", label: "무제한" }]} />
                {f.totalMode === "count"
                  ? <Field label="전체 사용 횟수" error={show("maxTotal")} hint="모든 회원을 합쳐 이만큼 쓰이면 소진돼요."><NumberInput value={f.maxTotal} onChange={(maxTotal) => set({ maxTotal })} unit="회" /></Field>
                  : <p className="ui-hint">전체 횟수 제한 없음 · 승인 때 "무제한"을 입력해 확인해요.</p>}
              </Stack>
              <Stack gap={2}>
                <Segmented label="계정별 사용 횟수" value={f.perMode} onChange={(perMode) => set({ perMode })} options={[{ value: "count", label: "횟수 지정" }, { value: "unlimited", label: "무제한" }]} />
                {f.perMode === "count"
                  ? <Field label="계정별 사용 횟수" error={show("perAccount")} hint="한 계정이 쓸 수 있는 횟수(기본 1회)."><NumberInput value={f.perAccount} onChange={(perAccount) => set({ perAccount })} unit="회" /></Field>
                  : <p className="ui-hint">한 계정이 전체 횟수 안에서 여러 번 쓸 수 있어요.</p>}
              </Stack>
            </FormGrid>
            {errors.combo && <Callout tone="danger" title="허용되지 않는 조합이에요">{errors.combo}</Callout>}
          </FormSection>

          <FormSection title="기간·대상">
            <FormGrid>
              <Field label="사용 시작" optional hint="비우면 승인 즉시부터 쓸 수 있어요."><DateTimeInput value={f.startsAt} onChange={(startsAt) => set({ startsAt })} /></Field>
              <Stack gap={2}>
                <Field label="사용 종료" error={show("period")} hint={f.noEnd ? "만료 없음: 비활성화하기 전까지 쓸 수 있어요." : undefined}><DateTimeInput value={f.noEnd ? undefined : f.endsAt} disabled={f.noEnd} onChange={(endsAt) => set({ endsAt })} min={f.startsAt} /></Field>
                <Checkbox checked={f.noEnd} onChange={(noEnd) => set({ noEnd })} label="만료 없음" />
              </Stack>
              <Field label="대상: 이 시각 이전 가입자만" optional hint="비우면 모든 회원이 쓸 수 있어요."><DateTimeInput value={f.joinedBefore} onChange={(joinedBefore) => set({ joinedBefore })} /></Field>
            </FormGrid>
          </FormSection>

          <IssuancePreview pv={pv} f={f} />

          {act.step === "passkey" && <Callout tone="info" title="패스키 확인 중">확인이 끝나면 같은 초안을 이어서 만들어요. 취소하면 아무것도 만들지 않고 입력은 그대로 남아요.</Callout>}
          {act.msg.startsWith("⚠") && <Callout tone="danger" title="만들지 않았어요">{act.msg.slice(2)}</Callout>}
          <Row justify="end">
            {dirty && <Button variant="ghost" onClick={() => { setF(BLANK); setTried(false); }}>입력 지우기</Button>}
            <Button type="submit" variant="primary" icon="plus" loading={act.busy} disabled={!ctx.admin.writes || pv.unbounded || (tried && bad)}>코드 초안 만들기</Button>
          </Row>
        </Stack>
      </form>
    </Card>
  );
}

function IssuancePreview({ pv, f }: { pv: ReturnType<typeof codePreview>; f: Form }) {
  const zone = useZone();
  const total = pv.unbounded ? "제한 없음(허용 안 됨)" : pv.max === null
    ? `총량 제한 없음 · 계정당 최대 ${reward(pv.perCoins ?? 0, pv.perGems ?? 0)}`
    : reward(pv.totalCoins ?? 0, pv.totalGems ?? 0);
  return (
    <Card title="발행 가능량 미리보기" description="입력값으로 계산한 참고값이에요. 실제 발행량은 서버가 계산하고, 승인 화면에 다시 보여 줘요.">
      <KeyValue cols={2} items={[
        ["1회 보상", reward(pv.coins, pv.gems)],
        ["전체 사용", pv.max === null ? "무제한" : `${num(pv.max)}회`],
        ["계정당", pv.per === null ? "무제한" : `${num(pv.per)}회`],
        ["최대 총 발행", <b key="t">{total}</b>],
        ["사용 기간", `${f.startsAt ? dateTime(f.startsAt, zone) : "승인 즉시"} ~ ${f.noEnd || f.endsAt === undefined ? "만료 없음" : dateTime(f.endsAt, zone)}`],
        ["대상", f.joinedBefore ? `${dateTime(f.joinedBefore, zone)} 이전 가입자` : "모든 회원"],
      ]} />
      {pv.confirm && !pv.unbounded && <p className="ui-hint"><Badge tone="warn" icon>승인 때 총 발행량 입력</Badge> 무제한·100회 초과·1회 보상이 큰 코드(코인 2,000·보석 100 초과)는 승인할 때 총 발행량{pv.max === null ? '("무제한")' : ""}을 다시 입력해요.</p>}
    </Card>
  );
}

function CodeDrawer({ ctx, code: c, onClose, onDeactivate, canWrite }: { ctx: Ctx; code: Code; onClose: () => void; onDeactivate: () => void; canWrite: boolean }) {
  const zone = useZone();
  const [page, setPage] = useState(0);
  const red = useLoad<{ redemptions: Redemption[] }>(ctx, `/api/admin/codes/${c.id}/redemptions?page=${page}`);
  const s = codeState(c);
  const rate = c.max_total > 0 ? c.used / c.max_total : null;
  const cols: Column<Redemption>[] = [
    { key: "u", header: "회원", render: (r) => <Row wrap={false}><code>{r.user_id}</code><CopyButton value={r.user_id} label="회원 ID 복사" />{ctx.can("users") && <Button size="sm" variant="ghost" onClick={() => ctx.go("users", r.user_id)}>회원 보기</Button>}</Row> },
    { key: "n", header: "회차", align: "right", render: (r) => `${num(r.n)}회째` },
    { key: "s", header: "상태", render: (r) => <StatusBadge status={r.status} map={RED_STATUS} /> },
    { key: "t", header: "시각", nowrap: true, render: (r) => dateTime(r.at, zone) },
  ];
  return (
    <Drawer open onClose={onClose} width="lg" title={<Row wrap={false}><code>{c.code}</code><CopyButton value={c.code} label="코드 복사" /></Row>} subtitle={c.title}
      footer={<>{c.status !== "inactive" && <Button variant="danger" disabled={!canWrite} onClick={onDeactivate}>비활성화</Button>}<Button onClick={onClose}>닫기</Button></>}>
      <Stack gap={4}>
        <Row><StatusBadge status={s} map={STATE} />{s === "draft" && <Button size="sm" onClick={() => ctx.go("actions")}>승인 대기에서 승인</Button>}</Row>
        <KeyValue cols={2} items={[
          ["1회 보상", reward(c.coins, c.gems)],
          ["사용 기간", `${dateTime(c.starts_at, zone)} ~ ${until(c.ends_at, zone)}`],
          ["사용", c.max_total === 0 ? `${num(c.used)}회 / 무제한` : `${num(c.used)} / ${num(c.max_total)}회 (${pct(rate, 0)})`],
          ["남은 횟수", c.max_total === 0 ? "무제한" : `${num(Math.max(0, c.max_total - c.used))}회`],
          ["계정당", c.per_account === 0 ? "무제한" : `${num(c.per_account)}회`],
          ["대상", c.joined_before ? `${dateTime(c.joined_before, zone)} 이전 가입자` : "모든 회원"],
          ["누적 지급", reward(c.used * c.coins, c.used * c.gems)],
          ["코드 ID", <code key="id">{c.id}</code>],
        ]} />
        <Stack gap={2}>
          <h3 className="ui-muted">사용 이력</h3>
          {red.error ? <ErrorState message={red.error} onRetry={red.reload} compact /> : (
            <DataTable caption="사용 이력" dense columns={cols} rows={red.data?.redemptions ?? null} loading={red.loading} rowKey={(r) => r.id} empty="아직 사용한 회원이 없어요." />
          )}
          <Pagination page={page} pageSize={PAGE} hasNext={(red.data?.redemptions.length ?? 0) >= PAGE} onPage={setPage} />
        </Stack>
      </Stack>
    </Drawer>
  );
}
