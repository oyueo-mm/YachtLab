/**
 * ADMIN-4F 공지사항 (OWNER spec §11). Form in meaning units (분류·중요 / 제목·내용 / 게시 기간) beside a live preview
 * of how members see it (보관함 row + top banner for 중요), a list with derived states (초안·예약·게시 중·게시 종료)
 * and a confirmation before anything goes public or ends.
 *
 * Text-only policy unchanged: title and body are plain text (the server strips control characters and caps the
 * length), and everything here renders as React text nodes. Writes go through useAdminAction (D-496).
 */
import { useMemo, useState } from "react";
import { useAdminAction, useLoad, type Ctx } from "../core";
import {
  Badge, Button, Callout, Card, Checkbox, ConfirmDialog, DataTable, DateTimeInput, Drawer, ErrorState, Field, FilterBar, FormGrid, FormSection, Grid,
  KeyValue, PageHeader, Row, SearchInput, Select, Stack, StatusBadge, Tabs, TextArea, TextInput, UpdatedAt, useUnsavedGuard, type Column, type StatusMap,
} from "../ui/components";
import { dateTime, num } from "../ui/format";
import { useZone } from "../ui/prefs";

type Notice = { id: string; kind: string; title: string; body: string; important: boolean; publishAt: number; endAt: number | null; status: string; updatedAt?: number };
export const NOTICE_KIND: Record<string, string> = { notice: "공지", maintenance: "점검", update: "업데이트", event: "이벤트" };
const KIND_OPTIONS = Object.entries(NOTICE_KIND).map(([value, label]) => ({ value, label }));

export type NoticeState = "draft" | "scheduled" | "live" | "expired" | "ended";
/** Server status (draft / published / ended) + the period → what members actually see now. */
export function noticeState(n: Pick<Notice, "status" | "publishAt" | "endAt">, now = Date.now()): NoticeState {
  if (n.status === "draft") return "draft";
  if (n.status === "ended") return "ended";
  if (n.endAt !== null && n.endAt <= now) return "expired";
  return n.publishAt > now ? "scheduled" : "live";
}
const STATE: StatusMap = { draft: ["초안", "neutral"], scheduled: ["예약", "accent"], live: ["게시 중", "ok"], expired: ["기간 종료", "neutral"], ended: ["게시 종료", "neutral"] };
const TABS: { value: "" | NoticeState; label: string }[] = [{ value: "", label: "전체" }, { value: "live", label: "게시 중" }, { value: "scheduled", label: "예약" }, { value: "draft", label: "초안" }, { value: "expired", label: "기간 종료" }, { value: "ended", label: "게시 종료" }];

type Form = { id: string; kind: string; title: string; body: string; important: boolean; publishAt?: number; endAt?: number };
const BLANK: Form = { id: "", kind: "notice", title: "", body: "", important: false };
const TITLE_MAX = 80, BODY_MAX = 4000;

export function noticeErrors(f: Form, now = Date.now()) {
  const e: Partial<Record<"title" | "body" | "period", string>> = {};
  if (f.title.trim().length < 2) e.title = "제목을 2자 이상 입력해 주세요.";
  if (f.body.trim().length < 2) e.body = "내용을 2자 이상 입력해 주세요.";
  if (f.endAt !== undefined && f.endAt <= (f.publishAt ?? now)) e.period = "게시 종료는 게시 시작보다 뒤여야 해요.";
  return e;
}

export function Notices({ ctx }: { ctx: Ctx }) {
  const zone = useZone();
  const { data, error, loading, at, reload } = useLoad<{ notices: Notice[] }>(ctx, "/api/admin/notices");
  const [f, setF] = useState<Form>(BLANK);
  const [tried, setTried] = useState(false);
  const [tab, setTab] = useState<"" | NoticeState>("");
  const [q, setQ] = useState("");
  const [view, setView] = useState<Notice | null>(null);
  const [ask, setAsk] = useState<{ op: "publish" | "draft" | "end"; n?: Notice } | null>(null);
  const act = useAdminAction({ f, ask: ask?.op ?? null, target: ask?.n?.id ?? null });
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const now = Date.now();
  const list = data?.notices ?? null;
  const editing = f.id ? list?.find((n) => n.id === f.id) ?? null : null;
  const errors = noticeErrors(f);
  const bad = Object.keys(errors).length > 0;
  const dirty = JSON.stringify(f) !== JSON.stringify(BLANK);
  useUnsavedGuard(dirty);
  const show = (k: keyof typeof errors) => (tried ? errors[k] : undefined);

  const counts = useMemo(() => {
    const m: Partial<Record<NoticeState, number>> = {};
    for (const n of list ?? []) { const s = noticeState(n, now); m[s] = (m[s] ?? 0) + 1; }
    return m;
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const needle = q.trim().toLowerCase();
  const shown = list?.filter((n) => (!tab || noticeState(n, now) === tab) && (!needle || n.title.toLowerCase().includes(needle) || n.body.toLowerCase().includes(needle))) ?? null;

  const edit = (n: Notice) => { setF({ id: n.id, kind: n.kind, title: n.title, body: n.body, important: n.important, publishAt: n.publishAt, endAt: n.endAt ?? undefined }); setTried(false); setView(null); window.scrollTo?.({ top: 0 }); };
  const reset = () => { setF(BLANK); setTried(false); };
  const askSave = (op: "publish" | "draft") => {
    setTried(true);
    if (bad) return;
    // saving a notice members can see now as a draft takes it down → confirm; a plain new draft does not need one
    if (op === "draft" && !(editing && noticeState(editing, now) === "live")) return save("draft");
    setAsk({ op });
  };
  const save = (status: "draft" | "published") => void act.run<{ id: string }>("/api/admin/notices", {
    id: f.id || undefined, kind: f.kind, title: f.title.trim(), body: f.body, important: f.important, status, publishAt: f.publishAt, endAt: f.endAt ?? null,
  }, {
    success: status === "published" ? (f.publishAt && f.publishAt > Date.now() ? "공지를 예약했어요." : "공지를 게시했어요.") : "초안으로 저장했어요.",
    done: () => { setAsk(null); reset(); reload(); },
  });
  const end = (n: Notice) => void act.run(`/api/admin/notices/${n.id}/end`, {}, {
    success: "공지 게시를 종료했어요.",
    done: () => { setAsk(null); setView(null); if (f.id === n.id) reset(); reload(); },
  });

  const cols: Column<Notice>[] = [
    { key: "kind", header: "분류", nowrap: true, render: (n) => <Row wrap={false}><Badge>{NOTICE_KIND[n.kind] ?? n.kind}</Badge>{n.important && <Badge tone="warn">중요</Badge>}</Row> },
    { key: "title", header: "제목", render: (n) => n.title, sort: (n) => n.title },
    { key: "period", header: "게시 기간", hideBelow: "md", render: (n) => <span className="num">{dateTime(n.publishAt, zone)} ~ {n.endAt ? dateTime(n.endAt, zone) : "종료 없음"}</span>, sort: (n) => n.publishAt },
    { key: "state", header: "상태", render: (n) => <StatusBadge status={noticeState(n, now)} map={STATE} /> },
    { key: "upd", header: "수정", hideBelow: "lg", nowrap: true, render: (n) => dateTime(n.updatedAt, zone), sort: (n) => n.updatedAt ?? 0 },
  ];

  const startText = f.publishAt && f.publishAt > now ? `${dateTime(f.publishAt, zone)}에 게시돼요(예약).` : "누르는 즉시 회원 화면에 게시돼요.";
  return (
    <>
      <PageHeader title="공지사항" description="게시한 공지는 회원 보관함의 공지 탭에 나가고, 중요 공지는 앱 상단 배너에도 떠요. 텍스트만 쓸 수 있어요(HTML·링크 미지원)."
        meta={<UpdatedAt at={at} basis="최근 100개" />} actions={<Button icon="refresh" onClick={reload}>새로고침</Button>} />

      <Grid min={360}>
        <Card title={editing ? "공지 수정" : "새 공지"} description={editing ? <>수정 중: <StatusBadge status={noticeState(editing, now)} map={STATE} /></> : "초안으로 저장하면 회원에게 보이지 않아요."}>
          <form onSubmit={(e) => { e.preventDefault(); askSave("publish"); }}>
            <Stack gap={4}>
              <FormSection title="분류">
                <FormGrid>
                  <Field label="분류"><Select label="분류" value={f.kind} onChange={(kind) => set({ kind })} options={KIND_OPTIONS} /></Field>
                  <Checkbox checked={f.important} onChange={(important) => set({ important })} label="중요 공지" hint="앱 상단 배너에 띄우고 목록 맨 위에 둬요." />
                </FormGrid>
              </FormSection>
              <FormSection title="내용" description="텍스트만 저장돼요. 줄바꿈은 그대로 보여요.">
                <Stack gap={3}>
                  <Field label="제목" required error={show("title")} hint={`${num(f.title.length)} / ${TITLE_MAX}자`}>
                    <TextInput value={f.title} maxLength={TITLE_MAX} onChange={(e) => set({ title: e.target.value })} />
                  </Field>
                  <Field label="내용" required error={show("body")} hint={`${num(f.body.length)} / ${num(BODY_MAX)}자`}>
                    <TextArea rows={8} value={f.body} maxLength={BODY_MAX} onChange={(e) => set({ body: e.target.value })} />
                  </Field>
                </Stack>
              </FormSection>
              <FormSection title="게시 기간">
                <FormGrid>
                  <Field label="게시 시작" optional hint="비우면 게시하는 즉시 보여요."><DateTimeInput value={f.publishAt} onChange={(publishAt) => set({ publishAt })} /></Field>
                  <Field label="게시 종료" optional error={show("period")} hint="비우면 직접 종료할 때까지 보여요."><DateTimeInput value={f.endAt} onChange={(endAt) => set({ endAt })} min={f.publishAt} /></Field>
                </FormGrid>
              </FormSection>
              {act.step === "passkey" && <Callout tone="info" title="패스키 확인 중">확인이 끝나면 같은 내용으로 이어서 저장해요. 취소하면 아무것도 바뀌지 않고 입력은 그대로 남아요.</Callout>}
              {act.msg.startsWith("⚠") && <Callout tone="danger" title="저장하지 않았어요">{act.msg.slice(2)}</Callout>}
              <Row justify="end">
                {dirty && <Button variant="ghost" onClick={reset}>{editing ? "수정 취소" : "입력 지우기"}</Button>}
                <Button disabled={!ctx.admin.writes || act.busy} onClick={() => askSave("draft")}>초안 저장</Button>
                <Button type="submit" variant="primary" loading={act.busy && ask?.op === "publish"} disabled={!ctx.admin.writes}>{f.publishAt && f.publishAt > now ? "예약 게시" : "게시"}</Button>
              </Row>
            </Stack>
          </form>
        </Card>
        <Card title="회원 화면 미리보기" description="보관함 공지 탭에서 펼친 모습이에요. 실제 글꼴·크기는 앱 화면에 따라 달라요.">
          <NoticePreview n={f} />
        </Card>
      </Grid>

      <Card title="공지 목록" description="행을 누르면 내용과 조작을 볼 수 있어요.">
        <Stack gap={3}>
          <Tabs label="공지 상태" value={tab} onChange={setTab} tabs={TABS.map((t) => ({ ...t, count: t.value ? counts[t.value] ?? 0 : list?.length }))} />
          <FilterBar><SearchInput value={q} onChange={setQ} label="제목·내용 검색" placeholder="제목·내용 검색" /></FilterBar>
          {error ? <ErrorState message={error} onRetry={reload} /> : (
            <DataTable caption="공지 목록" columns={cols} rows={shown} loading={loading} rowKey={(n) => n.id} onRowClick={setView} selected={view?.id ?? null}
              empty={list?.length ? "조건에 맞는 공지가 없어요." : "아직 작성한 공지가 없어요."} />
          )}
        </Stack>
      </Card>

      {view && (
        <Drawer open onClose={() => setView(null)} width="lg" title={view.title} subtitle={<StatusBadge status={noticeState(view, now)} map={STATE} />}
          footer={<>
            {view.status !== "ended" && <Button variant="danger" disabled={!ctx.admin.writes} onClick={() => setAsk({ op: "end", n: view })}>게시 종료</Button>}
            {view.status !== "ended" && <Button variant="primary" onClick={() => edit(view)}>수정</Button>}
            <Button onClick={() => setView(null)}>닫기</Button>
          </>}>
          <Stack gap={4}>
            <KeyValue cols={2} items={[
              ["분류", `${NOTICE_KIND[view.kind] ?? view.kind}${view.important ? " · 중요" : ""}`],
              ["게시 기간", `${dateTime(view.publishAt, zone)} ~ ${view.endAt ? dateTime(view.endAt, zone) : "종료 없음"}`],
              ["마지막 수정", dateTime(view.updatedAt, zone)],
              ["공지 ID", <code key="id">{view.id}</code>],
            ]} />
            {view.status === "ended" && <p className="ui-hint">게시 종료한 공지는 수정할 수 없어요. 새 공지로 다시 작성해 주세요.</p>}
            <NoticePreview n={view} />
          </Stack>
        </Drawer>
      )}

      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} busy={act.busy}
        tone={ask?.op === "end" || ask?.op === "draft" ? "danger" : "primary"}
        confirmLabel={ask?.op === "end" ? "게시 종료" : ask?.op === "draft" ? "초안으로 내리기" : f.publishAt && f.publishAt > now ? "예약 게시" : "지금 게시"}
        title={ask?.op === "end" ? "공지 게시를 종료할까요?" : ask?.op === "draft" ? "게시 중인 공지를 초안으로 내릴까요?" : "공지를 게시할까요?"}
        onConfirm={() => { if (!ask) return; if (ask.op === "end" && ask.n) end(ask.n); else save(ask.op === "publish" ? "published" : "draft"); }}
        body={ask && (
          <Stack gap={2}>
            {ask.op === "end" && ask.n && <><p><b>{ask.n.title}</b></p><p className="ui-muted">회원 화면에서 바로 사라지고, 종료한 공지는 다시 수정하거나 게시할 수 없어요.</p></>}
            {ask.op === "draft" && <p className="ui-muted">지금 회원에게 보이는 공지가 바로 내려가요. 다시 게시하기 전까지 보이지 않아요.</p>}
            {ask.op === "publish" && <>
              <p><b>{f.title.trim()}</b></p>
              <p className="ui-muted">{startText}{f.endAt ? ` ${dateTime(f.endAt, zone)}에 내려가요.` : " 직접 종료할 때까지 보여요."}{f.important ? " 중요 공지라 앱 상단 배너에도 떠요." : ""}</p>
            </>}
            {act.step === "passkey" && <Callout tone="info">패스키 확인이 끝나면 이어서 진행해요.</Callout>}
          </Stack>
        )} />
    </>
  );
}

/** Member-side look (MailboxPage notice row, expanded) + the top banner for 중요. Text nodes only. */
function NoticePreview({ n }: { n: Pick<Form, "kind" | "title" | "body" | "important" | "publishAt"> }) {
  const zone = useZone();
  const kind = NOTICE_KIND[n.kind] ?? "공지";
  const title = n.title.trim() || "제목을 입력하면 여기에 보여요";
  return (
    <Stack gap={3}>
      {n.important && (
        <Callout tone="warn" title="앱 상단 배너">
          <Row wrap={false}><b>{n.kind === "maintenance" ? "점검" : "공지"}</b><span>{title}</span></Row>
        </Callout>
      )}
      <Card as="article">
        <Stack gap={2}>
          <span className="ui-hint">{kind}{n.important ? " · 중요" : ""} · {dateTime(n.publishAt ?? Date.now(), zone).slice(0, 10)}</span>
          <strong>{title}</strong>
          {n.body.trim() ? <p className="ui-pre">{n.body}</p> : <p className="ui-muted">내용을 입력하면 여기에 보여요.</p>}
        </Stack>
      </Card>
    </Stack>
  );
}
