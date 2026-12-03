import { useMemo, useState } from "react";
import { useLoad, type Ctx } from "../core";
import {
  Badge, Button, Callout, Card, DataTable, Drawer, EmptyState, ErrorState, FilterBar, Grid, KeyValue, Loading, MissingMetrics, PageHeader, Segmented, SearchInput, Select, Stack, StatCard, StatGrid, Tabs, UpdatedAt,
  type Column, type Tone,
} from "../ui/components";
import { relative } from "../ui/format";

/**
 * DEV-DASHBOARD-1 (D-930~D-939, docs/admin/DEV-DASHBOARD-1.md). Read-only. Two server responses:
 *   /api/admin/dev/snapshot  the repository's own task records, MASTER-ROADMAP and decisions (scripts/dev/dev-snapshot.mjs)
 *   /api/admin/dev/live      GitHub: PRs, CI, deploy workflow runs, runs waiting for approval, published build ids
 * Nothing here is estimated: a value neither source states is shown as "미기록"/"미확인", never as a percentage or an
 * agent "activity". Buttons only open GitHub pages (the approval itself stays on GitHub's protected Environment).
 */
export const REPO_URL = "https://github.com/oyueo-mm/YachtLab";
type Env<T> = { part: string; authenticated: boolean; ttlMs: number; ageMs: number; stale: boolean; refreshError?: string; at: number; data: T };
type Task = {
  id: string; goal: string; cycle: string; track: string; status: string; stage: string; stageBasis: string; priority: string | null; risk: string | null; thread: string; branch: string | null; prs: number[]; head: string | null;
  updatedAt: string; lastStep: string | null; nextStep: string | null; remaining: number; remainingFirst: string[]; dependsOn: string[];
  wait: { kind: string; detail: string; action: string | null; since: string | null } | null; blockedBy: string | null;
  verification: { status: string; sha: string | null } | null; merge: { state: string; blockedBy: string | null } | null; deploy: { path: string; state: string; liveCheck: string | null; blockedBy: string | null } | null;
  approvals: { item: string; state: string }[]; tests: { pass: number; fail: number; total: number }; agent: { tier: string; model: string; effort: string; verified: string } | null;
  milestone: string | null; targetDate: string | null; decisions: string[];
};
type RoadRow = { section: string; id: string | null; title: string; class: string | null; status: string; priority: string | null; deps: string | null; current: string; next: string; ownerNeeded: string | null };
type OwnerItem = { state: "now" | "prep"; category: string; action: string; detail: string | null; tasks: string[]; sources: string[]; since: string | null };
type Snapshot = {
  counts: { tasks: number; active: number; byStage: Record<string, number> }; tasks: Task[]; roadmap: RoadRow[];
  owner: { open: OwnerItem[]; doneRecent: { task: string; item: string; ref: string; at: string }[] };
  decisions: { total: number; latest: { n: number; id: string; title: string; file: string }[]; legacyCount: number };
  quality: { source: string; scenarios: number; byRule: Record<string, number>; byOwner: Record<string, number>; owners: Record<string, string> } | null;
};
type RunOut = { id: number; name: string; status: string; conclusion: string | null; sha: string; branch: string; event: string; url: string; at: string };
type Err = { error: string };
type PrOpen = { number: number; title: string; draft: boolean; sha: string; branch: string; updatedAt: string; url: string; author: string | null; autoMerge: boolean; ci: { status: string; conclusion: string | null; url: string } | null };
type PrDone = { number: number; title: string; merged: boolean; at: string | null; url: string; mergeSha: string | null };
type Live = {
  main: ({ sha: string; short: string; url: string; subject: string; at: string; ci: RunOut | null }) | Err;
  prs: { open: PrOpen[] | Err; recent: PrDone[] | Err };
  deploy: {
    frontends: ({ id: string; label: string; url: string; build: string; sha: string; matchesMain: boolean | null } | { id: string; label: string; url: string; error: string })[];
    worker: { source: string; lastSuccess: RunOut | null; behindMain: boolean | null; latestAuto: RunOut | null; latestManual: RunOut | null };
    site: RunOut | null; awaitingApproval: RunOut[] | Err; failure: null | { run: RunOut; jobs: { name: string; url: string; step: string | null }[] } | Err; history: RunOut[];
  };
  quality: { visualQa: RunOut | null; liveCheck: RunOut | null; liveCheckAfterDeploy: boolean | null };
  rateRemaining: number | null;
};
const isErr = (x: unknown): x is Err => !!x && typeof x === "object" && "error" in (x as object);
const ts = (iso: string | null | undefined) => (iso ? Date.parse(iso) : null);

/* ------------------------------------------------------------------ shared loading ------------------------------------------------------------------ */
function useDev(ctx: Ctx) {
  const [force, setForce] = useState(0);
  const snap = useLoad<Env<Snapshot>>(ctx, `/api/admin/dev/snapshot${force ? `?refresh=1&n=${force}` : ""}`);
  const live = useLoad<Env<Live>>(ctx, `/api/admin/dev/live${force ? `?refresh=1&n=${force}` : ""}`);
  const refresh = () => setForce((n) => n + 1);
  const busy = (snap.loading && !!snap.data) || (live.loading && !!live.data);
  return { snap, live, refresh, busy };
}
function Meta({ d }: { d: ReturnType<typeof useDev> }) {
  const live = d.live.data, snap = d.snap.data;
  return (
    <Stack gap={2}>
      <UpdatedAt at={live?.at ?? snap?.at ?? null} stale={!!live?.stale || !!snap?.stale}
        basis={<>GitHub 상태는 {Math.round((live?.ttlMs ?? 0) / 60000) || 2}분 캐시 · 작업 기록은 저장소 main의 스냅샷{live && !live.authenticated ? " · 읽기 전용 토큰 미설정(공개 API, 사용량 한도 낮음)" : ""}</>} />
      {(live?.refreshError || snap?.refreshError) && <span className="ui-muted">갱신 실패(마지막 값 표시): {live?.refreshError ?? snap?.refreshError}</span>}
    </Stack>
  );
}
const Refresh = ({ d }: { d: ReturnType<typeof useDev> }) => <Button icon="refresh" loading={d.busy} onClick={d.refresh}>새로고침</Button>;
/**
 * External link as a button (SEC-1: admin screens never render a data-supplied href). Only this repository's own
 * github.com pages open; anything else renders as plain text, so a tampered API value cannot become a link.
 */
const GITHUB_OK = /^https:\/\/github\.com\/oyueo-mm\/YachtLab(?:[/?#][\w./?#=&%~:+@-]*)?$/;
const Link = ({ href, children }: { href: string; children: React.ReactNode }) =>
  GITHUB_OK.test(href)
    ? <button type="button" className="dev-link" title={href.replace("https://github.com/", "")} onClick={() => { window.open(href, "_blank", "noopener,noreferrer"); }}>{children}<span aria-hidden> ↗</span></button>
    : <span>{children}</span>;
const prLink = (n: number) => <Link key={n} href={`${REPO_URL}/pull/${n}`}>#{n}</Link>;

const STAGE: Record<string, [string, Tone]> = {
  plan: ["기획", "neutral"], research: ["연구", "info"], dev: ["개발", "accent"], verify: ["검증", "warn"], merge: ["병합", "warn"], deploy: ["배포됨(운영 검증 미기록)", "info"], live: ["운영 확인", "ok"], done: ["완료(기록)", "ok"], abandoned: ["중단", "neutral"],
};
const PIPE = ["plan", "research", "dev", "verify", "merge", "deploy", "live"] as const;
const STATUS: Record<string, [string, Tone]> = { planned: ["예정", "neutral"], in_progress: ["진행", "accent"], blocked: ["차단", "danger"], review: ["검토", "warn"], done: ["완료", "ok"], abandoned: ["중단", "neutral"] };
const runTone = (r: { status: string; conclusion: string | null } | null | undefined): [string, Tone] =>
  !r ? ["기록 없음", "neutral"] : r.status !== "completed" ? [r.status === "waiting" ? "승인 대기" : "진행 중", "warn"] : r.conclusion === "success" ? ["성공", "ok"] : r.conclusion === "failure" ? ["실패", "danger"] : r.conclusion === "cancelled" ? ["취소", "neutral"] : [r.conclusion ?? "—", "neutral"];
const RunBadge = ({ r }: { r: { status: string; conclusion: string | null; url?: string } | null | undefined }) => { const [l, t] = runTone(r); return <Badge tone={t} dot>{l}</Badge>; };

/** GitHub-confirmed state of a task's PRs (live) — used only to flag records that lag behind GitHub. */
function prStates(live: Live | undefined) {
  const m = new Map<number, { state: "open" | "merged" | "closed"; draft?: boolean; ci?: PrOpen["ci"]; url: string }>();
  if (!live) return m;
  if (!isErr(live.prs.open)) for (const p of live.prs.open) m.set(p.number, { state: "open", draft: p.draft, ci: p.ci, url: p.url });
  if (!isErr(live.prs.recent)) for (const p of live.prs.recent) if (!m.has(p.number)) m.set(p.number, { state: p.merged ? "merged" : "closed", url: p.url });
  return m;
}
function PrChips({ prs, st }: { prs: number[]; st: ReturnType<typeof prStates> }) {
  if (!prs.length) return <span className="ui-muted">PR 없음</span>;
  return (
    <span className="dev-prs">
      {prs.slice(0, 4).map((n) => {
        const s = st.get(n);
        const tone: Tone = !s ? "neutral" : s.state === "merged" ? "ok" : s.state === "closed" ? "neutral" : s.draft ? "neutral" : "info";
        const label = !s ? "" : s.state === "merged" ? " 병합" : s.state === "closed" ? " 닫힘" : s.draft ? " 초안" : " 열림";
        return <Badge key={n} tone={tone} title={s ? "GitHub 상태" : "최근 조회 범위 밖(상태 미확인)"}>{prLink(n)}{label}</Badge>;
      })}
      {prs.length > 4 && <span className="ui-muted">+{prs.length - 4}</span>}
    </span>
  );
}
/** record says active but every PR is merged on GitHub → the record lags (AGENTS §8 상태 동기화). */
const lagging = (t: Task, st: ReturnType<typeof prStates>) => ["in_progress", "review", "blocked"].includes(t.status) && t.prs.length > 0 && t.prs.every((n) => st.get(n)?.state === "merged");

const EMPTY: Snapshot = { counts: { tasks: 0, active: 0, byStage: {} }, tasks: [], roadmap: [], owner: { open: [], doneRecent: [] }, decisions: { total: 0, latest: [], legacyCount: 0 }, quality: null };
/** One half failing must not blank the screen: the record snapshot and GitHub's live state load separately. */
function SnapNotice({ err, onRetry, liveErr }: { err: string | null; onRetry: () => void; liveErr?: string | null }) {
  if (liveErr) return <Callout tone="warn" title="GitHub 상태를 불러오지 못했어요" action={<Button size="sm" onClick={onRetry}>다시 시도</Button>}>{liveErr} · 작업 기록은 아래에 그대로 보여요.</Callout>;
  if (!err) return null;
  return <Callout tone="warn" title="작업 기록을 불러오지 못했어요" action={<Button size="sm" onClick={onRetry}>다시 시도</Button>}>{err} · GitHub에서 읽는 항목은 아래에 그대로 보여요.</Callout>;
}

/* ------------------------------------------------------------------ 개발 현황 ------------------------------------------------------------------ */
export function DevStatus({ ctx }: { ctx: Ctx }) {
  const d = useDev(ctx);
  const snapLoaded = d.snap.data?.data, live = d.live.data?.data;
  const s = snapLoaded ?? EMPTY, snapErr = snapLoaded ? null : d.snap.error;
  const st = useMemo(() => prStates(live), [live]);
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<string>("active");
  const [prio, setPrio] = useState<string>("all");
  const [open, setOpen] = useState<Task | null>(null);
  const [limit, setLimit] = useState(30);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return s.tasks.filter((t) => {
      if (stage === "active" ? !["planned", "in_progress", "blocked", "review"].includes(t.status) : stage !== "all" && t.stage !== stage) return false;
      if (prio !== "all" && t.priority !== prio) return false;
      return !needle || (t.id + " " + t.goal + " " + t.thread + " " + t.track + " " + t.prs.map((n) => "#" + n).join(" ")).toLowerCase().includes(needle);
    }).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }, [s, q, stage, prio]);
  if (!snapLoaded && !d.snap.error) return <><PageHeader title="개발 현황" /><Loading rows={6} /></>;
  const nowTodos = s.owner.open.filter((o) => o.state === "now").length;
  const awaiting = live && !isErr(live.deploy.awaitingApproval) ? live.deploy.awaitingApproval.length : null;
  const openPrs = live && !isErr(live.prs.open) ? live.prs.open : null;
  const main = live && !isErr(live.main) ? live.main : null;
  const p0 = s.tasks.filter((t) => t.priority === "P0" && ["planned", "in_progress", "blocked", "review"].includes(t.status));
  const stale = s.tasks.filter((t) => lagging(t, st));
  const cols: Column<Task>[] = [
    { key: "id", header: "작업", render: (t) => <div className="dev-task"><b>{t.id}</b><span className="ui-muted">{t.goal.slice(0, 110)}{t.goal.length > 110 ? "…" : ""}</span></div>, sort: (t) => t.id },
    { key: "stage", header: "단계", render: (t) => <Badge tone={STAGE[t.stage]?.[1]} title={t.stageBasis}>{STAGE[t.stage]?.[0] ?? t.stage}</Badge>, nowrap: true },
    { key: "prio", header: "우선", render: (t) => (t.priority ? <Badge tone={t.priority === "P0" ? "danger" : "neutral"}>{t.priority}</Badge> : <span className="ui-muted">미기록</span>), nowrap: true, hideBelow: "md" },
    { key: "pr", header: "PR", render: (t) => <PrChips prs={t.prs} st={st} />, hideBelow: "md" },
    { key: "who", header: "담당", render: (t) => <span className="ui-muted">{t.agent ? `${t.agent.model.replace("claude-", "")} · ${t.agent.effort}` : "미기록"}</span>, hideBelow: "lg" },
    { key: "upd", header: "기록 갱신", render: (t) => <span title={t.updatedAt}>{relative(ts(t.updatedAt))}</span>, sort: (t) => t.updatedAt, nowrap: true },
    { key: "next", header: "다음 단계", render: (t) => <span className="ui-muted">{lagging(t, st) ? <Badge tone="warn">PR 병합됨 · 기록 갱신 필요</Badge> : (t.nextStep ?? "—").slice(0, 80)}</span>, hideBelow: "lg" },
  ];
  return (
    <>
      <PageHeader title="개발 현황" description="작업 기록·로드맵·GitHub를 합친 읽기 전용 화면이에요. 값은 기록이나 GitHub가 말한 것만 보여 주고, 진행률은 추정하지 않아요." meta={<Meta d={d} />} actions={<Refresh d={d} />} />
      <SnapNotice err={snapErr} onRetry={d.refresh} liveErr={live ? null : d.live.error || null} />
      {nowTodos > 0 && (
        <Callout tone="warn" title={`지금 OWNER가 할 일 ${nowTodos}건`} action={<Button size="sm" onClick={() => { window.location.hash = "#/owner"; }}>OWNER 할 일 열기</Button>}>
          승인·실기기 확인처럼 사람만 할 수 있는 조작이에요. {awaiting ? `배포 승인 대기 ${awaiting}건 포함.` : ""}
        </Callout>
      )}
      <StatGrid>
        <StatCard primary icon="dashboard" label="진행 중 작업" value={s.counts.active} hint={`전체 기록 ${s.counts.tasks}건`} />
        <StatCard primary icon="alert" label="P0 진행" value={p0.length} tone={p0.length ? "warn" : undefined} hint="우선순위 기록 기준" />
        <StatCard primary icon="match" label="열린 PR" value={openPrs ? openPrs.length : null} state={openPrs ? "ok" : "unsupported"} hint={openPrs ? `초안 ${openPrs.filter((p) => p.draft).length}` : "GitHub 조회 실패"} />
        <StatCard primary icon="shield" label="main CI" value={main ? runTone(main.ci)[0] : null} state={main ? "ok" : "unsupported"} tone={main ? runTone(main.ci)[1] === "danger" ? "danger" : undefined : undefined} hint={main ? `${main.short} · ${relative(ts(main.at))}` : undefined} />
      </StatGrid>
      <Card title="파이프라인 단계별 작업" description="기획 → 연구 → 개발 → 검증 → 병합 → 배포 → 운영 확인. 단계는 각 작업 기록 필드에서 규칙으로 정해요(마우스를 올리면 근거).">
        <div className="dev-pipe" role="list">
          {PIPE.map((k) => (
            <button key={k} type="button" role="listitem" className={"dev-pipe-step" + (stage === k ? " on" : "")} onClick={() => setStage(stage === k ? "active" : k)}>
              <b>{s.counts.byStage[k] ?? 0}</b><span>{STAGE[k]![0].replace("(운영 검증 미기록)", "")}</span>
            </button>
          ))}
        </div>
        <p className="ui-muted dev-note">완료로 기록된 작업 {s.counts.byStage.done ?? 0}건은 배포·운영 검증 기록이 따로 없는 것이에요. 필터에서 &quot;완료&quot;로 볼 수 있어요.</p>
      </Card>
      {stale.length > 0 && <Callout tone="info" title={`기록 갱신이 필요한 작업 ${stale.length}건`}>모든 PR이 GitHub에서 병합됐지만 작업 기록은 아직 진행 중이에요: {stale.slice(0, 8).map((t) => t.id).join(", ")}{stale.length > 8 ? " …" : ""}</Callout>}
      <Card title="작업 목록" description="행을 누르면 근거와 연결 링크를 볼 수 있어요." pad={false}>
        <div className="dev-filters">
          <FilterBar>
            <SearchInput value={q} onChange={setQ} placeholder="작업 ID·목표·PR 번호 검색" label="작업 검색" />
            <Select label="단계" value={stage} onChange={setStage} options={[{ value: "active", label: "진행 중(기본)" }, { value: "all", label: "전체" }, ...[...PIPE, "done", "abandoned"].map((k) => ({ value: k, label: STAGE[k]![0] }))]} />
            <Select label="우선순위" value={prio} onChange={setPrio} options={[{ value: "all", label: "전체" }, ...["P0", "P1", "P2", "P3"].map((p) => ({ value: p, label: p }))]} />
          </FilterBar>
        </div>
        <DataTable columns={cols} rows={rows.slice(0, limit)} rowKey={(t) => t.id} onRowClick={setOpen} caption="작업 목록" dense empty="조건에 맞는 작업이 없어요." />
        {rows.length > limit && <div className="dev-filters"><Button size="sm" onClick={() => setLimit(limit + 40)}>더 보기 ({limit}/{rows.length})</Button></div>}
      </Card>
      <Grid min={360}>
        <Card title="최근 개발 활동" description="GitHub에서 최근 병합·닫힌 PR과 작업 기록 갱신을 시간순으로 모았어요.">
          <Timeline s={s} live={live} />
        </Card>
        <Card title="긴급·우선 작업(P0)" description="우선순위가 P0로 기록된 진행 중 작업이에요.">
          {p0.length === 0 ? <EmptyState compact title="진행 중인 P0 작업이 없어요" /> : (
            <ul className="dev-list">{p0.slice(0, 10).map((t) => <li key={t.id}><button type="button" className="dev-link" onClick={() => setOpen(t)}><b>{t.id}</b></button> <span className="ui-muted">{(t.wait?.detail ?? t.nextStep ?? t.lastStep ?? "").slice(0, 90)}</span></li>)}</ul>
          )}
        </Card>
      </Grid>
      <TaskDrawer t={open} onClose={() => setOpen(null)} st={st} />
    </>
  );
}

function Timeline({ s, live }: { s: Snapshot; live: Live | undefined }) {
  const ev: { at: number; text: React.ReactNode; tone: Tone }[] = [];
  if (live && !isErr(live.prs.recent)) for (const p of live.prs.recent.slice(0, 14)) { const a = ts(p.at); if (a) ev.push({ at: a, tone: p.merged ? "ok" : "neutral", text: <>{p.merged ? "병합" : "닫힘"} <Link href={p.url}>#{p.number}</Link> {p.title}</> }); }
  for (const t of [...s.tasks].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 8)) { const a = ts(t.updatedAt); if (a) ev.push({ at: a, tone: "info", text: <>기록 갱신 <b>{t.id}</b> — {(t.lastStep ?? "").slice(0, 80)}</> }); }
  ev.sort((a, b) => b.at - a.at);
  if (!ev.length) return <EmptyState compact title="표시할 활동이 없어요" />;
  return <ol className="dev-timeline">{ev.slice(0, 16).map((e, i) => <li key={i}><Badge tone={e.tone} dot>{relative(e.at)}</Badge> <span>{e.text}</span></li>)}</ol>;
}

function TaskDrawer({ t, onClose, st }: { t: Task | null; onClose: () => void; st: ReturnType<typeof prStates> }) {
  return (
    <Drawer open={!!t} onClose={onClose} title={t?.id ?? ""} subtitle={t ? <>{STATUS[t.status]?.[0]} · {STAGE[t.stage]?.[0]}</> : null} width="lg">
      {t && (
        <Stack gap={4}>
          <p>{t.goal}</p>
          <KeyValue cols={1} items={[
            ["단계 근거", t.stageBasis],
            ["우선·위험도", `${t.priority ?? "미기록"} · ${t.risk ?? "미기록"}`],
            ["스레드·브랜치", <>{t.thread}{t.branch && <> · <Link href={`${REPO_URL}/tree/${t.branch}`}>{t.branch}</Link></>}</>],
            ["PR", <PrChips prs={t.prs} st={st} />],
            ["검증", t.verification ? `${t.verification.status}${t.verification.sha ? " @" + t.verification.sha.slice(0, 7) : ""}` : "미기록"],
            ["병합", t.merge ? `${t.merge.state}${t.merge.blockedBy ? " · 차단: " + t.merge.blockedBy : ""}` : "미기록"],
            ["배포", t.deploy ? `${t.deploy.path} · ${t.deploy.state}${t.deploy.liveCheck ? " · 운영 검증 " + t.deploy.liveCheck : ""}${t.deploy.blockedBy ? " · 차단: " + t.deploy.blockedBy : ""}` : "미기록"],
            ["테스트 기록", t.tests.total ? `통과 ${t.tests.pass} · 실패 ${t.tests.fail} · 전체 ${t.tests.total}` : "기록 없음"],
            ["모델 배정", t.agent ? `${t.agent.model} · ${t.agent.effort} (확인: ${t.agent.verified})` : "미기록"],
            ["마지막 성공 단계", t.lastStep ?? "—"],
            ["다음 단계", t.nextStep ?? "—"],
            ["미완료", t.remaining ? `${t.remaining}건 — ${t.remainingFirst.join(" / ")}` : "없음"],
            ["의존", t.dependsOn.length ? t.dependsOn.join(", ") : "없음"],
            ["대기", t.wait ? `${t.wait.kind}: ${t.wait.detail}${t.wait.action ? " → " + t.wait.action : ""}` : t.blockedBy ?? "없음"],
            ["목표일·마일스톤", t.targetDate || t.milestone ? `${t.targetDate ?? "목표일 미기록"} · ${t.milestone ?? "—"}` : "미기록"],
            ["기록 갱신", `${t.updatedAt} (${relative(ts(t.updatedAt))})`],
          ]} />
          <Row2>
            <Link href={`${REPO_URL}/blob/main/docs/context/tasks/${t.id}.json`}>작업 기록</Link>
            <Link href={`${REPO_URL}/actions`}>Actions</Link>
          </Row2>
        </Stack>
      )}
    </Drawer>
  );
}
const Row2 = ({ children }: { children: React.ReactNode }) => <div className="dev-links">{children}</div>;

/* ------------------------------------------------------------------ OWNER 할 일 ------------------------------------------------------------------ */
const CAT: Record<string, string> = { worker: "Worker 배포 승인", "admin-auth": "관리자 인증 확인", device: "실기기 검증", external: "외부 서비스·시크릿 설정", legal: "법률·사업 절차", decision: "디자인·제품 정책 결정", other: "기타" };
export function OwnerTodo({ ctx }: { ctx: Ctx }) {
  const d = useDev(ctx);
  const snapLoaded = d.snap.data?.data, live = d.live.data?.data;
  const s = snapLoaded ?? EMPTY, snapErr = snapLoaded ? null : d.snap.error;
  const [cat, setCat] = useState("all");
  if (!snapLoaded && !d.snap.error) return <><PageHeader title="OWNER 할 일" /><Loading rows={5} /></>;
  const approvals = live && !isErr(live.deploy.awaitingApproval) ? live.deploy.awaitingApproval : [];
  const okCat = (c: string) => cat === "all" || c === cat;
  const now = s.owner.open.filter((o) => o.state === "now" && okCat(o.category));
  const prep = s.owner.open.filter((o) => o.state === "prep" && okCat(o.category));
  const item = (o: OwnerItem, i: number) => (
    <li key={i} className="dev-todo">
      <Badge tone={o.state === "now" ? "warn" : "neutral"}>{CAT[o.category] ?? o.category}</Badge>
      <div><b>{o.action.slice(0, 220)}</b>{o.detail && <p className="ui-muted">{o.detail.slice(0, 200)}</p>}
        <p className="ui-muted">{o.tasks.map((t) => <Link key={t} href={`${REPO_URL}/blob/main/docs/context/tasks/${t}.json`}>{t}</Link>)} {o.since && <>· 대기 시작 {relative(ts(o.since))}</>} {!o.tasks.length && <>· {o.sources[0]}</>}</p></div>
    </li>
  );
  return (
    <>
      <PageHeader title="OWNER 할 일" description="Claude가 대신할 수 없는 조작만 모았어요. 같은 요청은 하나로 합치고, 이미 승인된 항목은 다시 요청하지 않아요." meta={<Meta d={d} />} actions={<Refresh d={d} />} />
      <SnapNotice err={snapErr} onRetry={d.refresh} liveErr={live ? null : d.live.error || null} />
      <FilterBar><Select label="종류" value={cat} onChange={setCat} options={[{ value: "all", label: "전체" }, ...Object.entries(CAT).map(([v, l]) => ({ value: v, label: l }))]} /></FilterBar>
      {approvals.length > 0 && okCat("worker") && (
        <Card title={`Worker 배포 승인 대기 · GitHub에서 확인된 ${approvals.length}건`} description="GitHub Actions가 승인을 기다리는 실행이에요. 승인은 GitHub의 보호된 Environment에서 직접 눌러야 하고, 이 화면은 링크만 열어요.">
          <ul className="dev-list">{approvals.map((r) => <li key={r.id}><Badge tone="warn" dot>승인 대기</Badge> {r.name} <span className="ui-muted">@{r.sha} · {relative(ts(r.at))}</span> <Link href={r.url}>승인 페이지 열기 ↗</Link></li>)}</ul>
        </Card>
      )}
      <Card title={`즉시 필요 · ${now.length}건`} description="작업 기록이 OWNER 조작을 기다린다고 적은 항목이에요.">
        {now.length ? <ul className="dev-todos">{now.map(item)}</ul> : <EmptyState compact icon="success" title="지금 필요한 OWNER 조작이 없어요" />}
      </Card>
      <Card title={`준비 대기 · ${prep.length}건`} description="앞선 작업이 끝나면 필요해질 승인·설정이에요. 지금은 하지 않아도 돼요.">
        {prep.length ? <ul className="dev-todos">{prep.map(item)}</ul> : <EmptyState compact title="준비 대기 항목이 없어요" />}
      </Card>
      <Card title="최근 승인·완료" description="작업 기록에 승인 근거(ref)가 남은 항목이에요.">
        {s.owner.doneRecent.length ? <ul className="dev-list">{s.owner.doneRecent.map((x, i) => <li key={i}><Badge tone="ok" dot>승인됨</Badge> <b>{x.task}</b> {x.item.slice(0, 100)} <span className="ui-muted">{relative(ts(x.at))}</span></li>)}</ul> : <EmptyState compact title="기록된 승인이 없어요" />}
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ 로드맵 ------------------------------------------------------------------ */
export function Roadmap({ ctx }: { ctx: Ctx }) {
  const d = useDev(ctx);
  const snapLoaded = d.snap.data?.data;
  const s = snapLoaded ?? EMPTY, snapErr = snapLoaded ? null : d.snap.error;
  const [tab, setTab] = useState<"now" | "old" | "tracks" | "decisions">("now");
  const [q, setQ] = useState("");
  if (!snapLoaded && !d.snap.error) return <><PageHeader title="개발 로드맵" /><Loading rows={6} /></>;
  const needle = q.trim().toLowerCase();
  const road = s.roadmap.filter((r) => (tab === "now" ? r.section.startsWith("0.5") : !r.section.startsWith("0.5")) && (!needle || (r.title + (r.id ?? "") + r.current + r.next).toLowerCase().includes(needle)));
  const cols: Column<RoadRow>[] = [
    { key: "t", header: "트랙", render: (r) => <div className="dev-task"><b>{r.id ?? r.title}</b><span className="ui-muted">{r.id ? r.title.slice(0, 100) : ""}</span></div> },
    { key: "c", header: "분류·상태", render: (r) => <span>{r.class ?? r.status.slice(0, 10)}</span>, nowrap: true },
    { key: "p", header: "우선", render: (r) => r.priority ?? "—", nowrap: true },
    { key: "d", header: "의존", render: (r) => <span className="ui-muted">{r.deps || "—"}</span>, hideBelow: "lg" },
    { key: "cur", header: "현황", render: (r) => <span className="ui-muted">{r.current.slice(0, 140)}</span>, hideBelow: "md" },
    { key: "n", header: "다음·완료 조건", render: (r) => <span className="ui-muted">{r.next.slice(0, 140)}</span>, hideBelow: "lg" },
  ];
  const byTrack = new Map<string, Task[]>();
  for (const t of s.tasks) byTrack.set(t.track, [...(byTrack.get(t.track) ?? []), t]);
  const tracks = [...byTrack.entries()].sort((a, b) => b[1].length - a[1].length);
  const dated = s.tasks.filter((t) => t.targetDate || t.milestone).sort((a, b) => (a.targetDate ?? "9").localeCompare(b.targetDate ?? "9"));
  return (
    <>
      <PageHeader title="개발 로드맵" description="MASTER-ROADMAP, 작업 기록, 결정 기록을 그대로 읽어 와요(별도 로드맵을 새로 만들지 않았어요)." meta={<Meta d={d} />} actions={<Refresh d={d} />} />
      <SnapNotice err={snapErr} onRetry={d.refresh} />
      {dated.length > 0 ? (
        <Card title="목표일·마일스톤" description="작업 기록에 target_date 또는 milestone이 적힌 작업만 보여요.">
          <ul className="dev-list">{dated.map((t) => <li key={t.id}><Badge tone="info">{t.targetDate ?? "날짜 미기록"}</Badge> <b>{t.id}</b> {t.milestone ?? ""} <span className="ui-muted">{STATUS[t.status]?.[0]}</span></li>)}</ul>
        </Card>
      ) : <MissingMetrics items={[{ label: "목표일·마일스톤", reason: "작업 기록에 target_date·milestone이 적힌 작업이 아직 없어요. 적히면 여기에 나타나요." }]} />}
      <Tabs label="로드맵 보기" value={tab} onChange={setTab} tabs={[{ value: "now", label: "현재 트랙(§0.5)" }, { value: "old", label: "이전 표", count: s.roadmap.filter((r) => !r.section.startsWith("0.5")).length }, { value: "tracks", label: "기능별 이력", count: tracks.length }, { value: "decisions", label: "결정", count: s.decisions.total }]} />
      {(tab === "now" || tab === "old") && (
        <Card pad={false} description={tab === "old" ? "11-30 기준 표라 상태가 낡았을 수 있어요(현재 트랙이 우선)." : undefined}>
          <div className="dev-filters"><FilterBar><SearchInput value={q} onChange={setQ} placeholder="트랙·ID 검색" label="로드맵 검색" /></FilterBar></div>
          <DataTable columns={cols} rows={road} rowKey={(r, i) => r.section + (r.id ?? r.title) + i} dense caption="로드맵" empty="표시할 로드맵 행이 없어요." />
        </Card>
      )}
      {tab === "tracks" && (
        <Card title="기능(트랙)별 개발 이력" description="같은 트랙의 작업 기록을 묶었어요. PR은 작업 기록에 적힌 번호예요.">
          <ul className="dev-list">{tracks.slice(0, 60).map(([track, ts2]) => (
            <li key={track}><b>{track}</b> <span className="ui-muted">완료 {ts2.filter((t) => t.status === "done").length} · 진행 {ts2.filter((t) => ["in_progress", "review", "blocked", "planned"].includes(t.status)).length}</span> {ts2.flatMap((t) => t.prs).slice(0, 8).map(prLink)}</li>
          ))}</ul>
        </Card>
      )}
      {tab === "decisions" && (
        <Card title={`주요 결정 · 전체 ${s.decisions.total}건`} description="최근 번호순. D-679 이후는 결정 파일, 이전은 DECISIONS.md.">
          <ul className="dev-list">{s.decisions.latest.map((x) => <li key={x.id}><Link href={`${REPO_URL}/blob/main/${x.file}`}>{x.id}</Link> {x.title}</li>)}</ul>
        </Card>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ 배포·버전 ------------------------------------------------------------------ */
export function Deploy({ ctx }: { ctx: Ctx }) {
  const d = useDev(ctx);
  const live = d.live.data?.data;
  if (d.live.error && !live) return <><PageHeader title="배포·버전" /><ErrorState message={d.live.error} onRetry={d.refresh} /></>;
  if (!live) return <><PageHeader title="배포·버전" /><Loading rows={6} /></>;
  const main = isErr(live.main) ? null : live.main;
  const w = live.deploy.worker;
  const awaiting = isErr(live.deploy.awaitingApproval) ? null : live.deploy.awaitingApproval;
  const fail = live.deploy.failure && !isErr(live.deploy.failure) ? live.deploy.failure : null;
  const hist: Column<RunOut>[] = [
    { key: "n", header: "워크플로", render: (r) => <Link href={r.url}>{r.name.replace(/\(Cloudflare Workers static assets\)/, "")}</Link> },
    { key: "r", header: "결과", render: (r) => <RunBadge r={r} />, nowrap: true },
    { key: "s", header: "커밋", render: (r) => <code>{r.sha}</code>, nowrap: true, hideBelow: "md" },
    { key: "a", header: "시각", render: (r) => relative(ts(r.at)), nowrap: true },
  ];
  const prs = isErr(live.prs.open) ? null : live.prs.open;
  return (
    <>
      <PageHeader title="배포·버전" description="배포 성공과 운영 검증 완료는 다르게 보여요. 이 화면은 읽기만 하고, 승인·재배포는 GitHub에서 해요." meta={<Meta d={d} />} actions={<Refresh d={d} />} />
      <StatGrid>
        <StatCard primary icon="match" label="main 최신 커밋" value={main ? <code>{main.short}</code> : null} state={main ? "ok" : "unsupported"} hint={main ? `${relative(ts(main.at))} · ${main.subject.slice(0, 50)}` : undefined} />
        <StatCard primary icon="shield" label="main CI" value={main ? runTone(main.ci)[0] : null} state={main ? "ok" : "unsupported"} tone={main && runTone(main.ci)[1] === "danger" ? "danger" : undefined} />
        <StatCard primary icon="actions" label="배포 승인 대기" value={awaiting ? awaiting.length : null} state={awaiting ? "ok" : "unsupported"} tone={awaiting?.length ? "warn" : undefined} hint="GitHub에서 확인된 실행" />
        <StatCard primary icon="rewards" label="Worker 최근 배포" value={w.lastSuccess ? <code>{w.lastSuccess.sha}</code> : null} state={w.lastSuccess ? "ok" : "unsupported"} tone={w.behindMain ? "warn" : undefined} hint={w.behindMain === null ? undefined : w.behindMain ? "main보다 뒤(관리자·지급 변경은 수동 승인 대기일 수 있음)" : "main과 같음"} />
      </StatGrid>
      {awaiting && awaiting.length > 0 && (
        <Callout tone="warn" title="승인을 기다리는 배포가 있어요">
          <ul className="dev-list">{awaiting.map((r) => <li key={r.id}>{r.name} <span className="ui-muted">@{r.sha}</span> <Link href={r.url}>승인 페이지 열기 ↗</Link></li>)}</ul>
        </Callout>
      )}
      {fail && (
        <Callout tone="danger" title={`최근 배포 실패 · ${fail.run.name}`}>
          <p>커밋 <code>{fail.run.sha}</code> · <Link href={fail.run.url}>실행 보기 ↗</Link></p>
          {fail.jobs.length ? <ul className="dev-list">{fail.jobs.map((j) => <li key={j.name}>실패한 작업 <Link href={j.url}>{j.name}</Link>{j.step ? <> — 단계 &quot;{j.step}&quot;</> : null}</li>)}</ul> : <p className="ui-muted">실패한 작업 상세를 가져오지 못했어요. 실행 페이지에서 확인해 주세요.</p>}
        </Callout>
      )}
      <Grid min={360}>
        <Card title="운영 프론트엔드" description="각 주소가 실제로 내려주는 version.json의 빌드 id를 main 커밋과 비교해요.">
          <ul className="dev-list">{live.deploy.frontends.map((f) => (
            <li key={f.id}>
              <b>{f.label}</b>{" "}
              {"error" in f ? <Badge tone="danger">조회 실패</Badge> : f.matchesMain ? <Badge tone="ok" dot>main과 같음 <code>{f.sha}</code></Badge> : <Badge tone="warn" dot>main과 다름 <code>{f.sha}</code></Badge>}
              <p className="ui-muted">{"error" in f ? f.error : `빌드 ${f.build} · 문서만 바뀐 커밋은 Pages를 다시 배포하지 않아 main과 달라 보일 수 있어요.`}</p>
            </li>
          ))}</ul>
        </Card>
        <Card title="Worker(게임 서버)" description={w.source}>
          <KeyValue cols={1} items={[
            ["마지막 성공 배포", w.lastSuccess ? <><Link href={w.lastSuccess.url}><code>{w.lastSuccess.sha}</code></Link> · {relative(ts(w.lastSuccess.at))}</> : "기록 없음"],
            ["최근 자동 배포", <RunBadge r={w.latestAuto} />],
            ["최근 수동 배포", <RunBadge r={w.latestManual} />],
            ["사이트 배포", <RunBadge r={live.deploy.site} />],
            ["운영 검증", live.quality.liveCheckAfterDeploy === null ? "라이브 검사 기록 없음" : live.quality.liveCheckAfterDeploy ? "마지막 배포 뒤 라이브 검사 성공" : "마지막 배포 뒤 성공한 라이브 검사 없음"],
          ]} />
        </Card>
      </Grid>
      <Card title="최근 배포·CI 이력(main)" pad={false}><DataTable columns={hist} rows={live.deploy.history} rowKey={(r) => String(r.id)} dense caption="배포 이력" empty="이력이 없어요." /></Card>
      <Card title="열린 PR의 CI" description="PR 머리 커밋 기준이에요. 목록 밖이면 ‘미확인’으로 표시해요." pad={false}>
        {prs ? <DataTable columns={[
          { key: "n", header: "PR", render: (p: PrOpen) => <Link href={p.url}>#{p.number} {p.title.slice(0, 70)}</Link> },
          { key: "ci", header: "CI", render: (p: PrOpen) => (p.ci ? <RunBadge r={p.ci} /> : <span className="ui-muted">미확인</span>), nowrap: true },
          { key: "d", header: "상태", render: (p: PrOpen) => (p.draft ? "초안" : p.autoMerge ? "자동 병합 예약" : "검토 대기"), nowrap: true, hideBelow: "md" },
          { key: "u", header: "갱신", render: (p: PrOpen) => relative(ts(p.updatedAt)), nowrap: true },
        ]} rows={prs} rowKey={(p) => String(p.number)} dense caption="열린 PR" empty="열린 PR이 없어요." /> : <ErrorState compact message="PR 목록을 가져오지 못했어요." onRetry={d.refresh} />}
      </Card>
      <p className="ui-muted dev-note">{live.rateRemaining !== null ? `GitHub 남은 호출 ${live.rateRemaining}회 · ` : ""}Cloudflare의 실제 활성 Worker 버전은 읽기 자격 증명이 없어 조회하지 않아요(배포 기록과 구분해서 표시).</p>
    </>
  );
}

/* ------------------------------------------------------------------ 품질 검증 ------------------------------------------------------------------ */
export function Quality({ ctx }: { ctx: Ctx }) {
  const d = useDev(ctx);
  const snapLoaded = d.snap.data?.data, live = d.live.data?.data;
  const s = snapLoaded ?? EMPTY, snapErr = snapLoaded ? null : d.snap.error;
  if (!snapLoaded && !d.snap.error) return <><PageHeader title="품질 검증" /><Loading rows={5} /></>;
  const q = s.quality;
  const task = (id: string) => s.tasks.find((t) => t.id === id);
  return (
    <>
      <PageHeader title="품질 검증" description="VISUAL-QA-1의 자동 검증과 알려진 결함을 보여 줘요. QUALITY-LAB·TEST-LAB 화면이 저장소에 들어오면 이 화면에서 연결해요." meta={<Meta d={d} />} actions={<Refresh d={d} />} />
      <SnapNotice err={snapErr} onRetry={d.refresh} liveErr={live ? null : d.live.error || null} />
      <StatGrid>
        <StatCard primary icon="match" label="UI 매트릭스(최근 main)" value={live ? runTone(live.quality.visualQa)[0] : null} state={live ? "ok" : "unsupported"} hint={live?.quality.visualQa ? <Link href={live.quality.visualQa.url}>실행·스크린샷 보기 ↗</Link> : "실행 기록 없음"} />
        <StatCard primary icon="alert" label="알려진 UI 결함 시나리오" value={q ? q.scenarios : null} state={q ? "ok" : "unsupported"} tone={q?.scenarios ? "warn" : undefined} hint={q ? "래칫: 늘어나면 CI가 막아요" : "known-issues 기록 없음"} />
        <StatCard primary icon="shield" label="운영 라이브 검사" value={live ? runTone(live.quality.liveCheck)[0] : null} state={live ? "ok" : "unsupported"} hint={live?.quality.liveCheck ? <Link href={live.quality.liveCheck.url}>실행 보기 ↗</Link> : undefined} />
      </StatGrid>
      {q ? (
        <Grid min={360}>
          <Card title="결함 종류별" description={q.source}>
            <ul className="dev-list">{Object.entries(q.byRule).sort((a, b) => b[1] - a[1]).map(([rule, n]) => <li key={rule}><b>{rule}</b> <Badge tone="warn">{n}개 시나리오</Badge></li>)}</ul>
          </Card>
          <Card title="해결 담당 작업" description="결함마다 지정된 수정 작업과 그 PR이에요.">
            <ul className="dev-list">{Object.entries(q.byOwner).sort((a, b) => b[1] - a[1]).map(([owner, n]) => { const t = task(owner); return <li key={owner}><b>{owner}</b> <span className="ui-muted">{n}건</span> {t ? <>{t.prs.map(prLink)} <Badge tone={STATUS[t.status]?.[1]}>{STATUS[t.status]?.[0]}</Badge></> : <span className="ui-muted">작업 기록 없음</span>}</li>; })}</ul>
          </Card>
        </Grid>
      ) : <Callout tone="info" title="알려진 UI 결함 기록이 아직 main에 없어요">VISUAL-QA-1(#414)이 병합되면 tests/ui/layout/known-issues.json을 읽어 자동으로 채워져요.</Callout>}
      <MissingMetrics title="아직 없는 항목" items={[
        { label: "버전별 품질 변화", reason: "known-issues는 현재 값만 있어 과거 추이는 측정하지 않았어요. 기록이 쌓이면 표시해요." },
        { label: "TEST-LAB·QUALITY-LAB 실행 화면", reason: "해당 화면이 아직 저장소에 없어요. 생기면 이 화면에서 링크해요." },
        { label: "자동 검증 스크린샷 미리보기", reason: "스크린샷은 Actions 아티팩트에 있어요(실행 페이지의 Artifacts). 이 화면은 링크만 연결해요." },
      ]} />
    </>
  );
}
