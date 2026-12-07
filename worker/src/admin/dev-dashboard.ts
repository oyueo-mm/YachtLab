import type { AdminExtensionRoute } from "./api";

/**
 * DEV-DASHBOARD-1 (D-930~D-939): read-only development status for the admin console (docs/admin/DEV-DASHBOARD-1.md).
 *
 * Two sources, nothing else:
 *   1. the committed snapshot docs/context/_generated/dev-snapshot.json (derived from the repository's task records,
 *      MASTER-ROADMAP and decisions by scripts/dev/dev-snapshot.mjs) — fetched from the public repository;
 *   2. GitHub's REST API for what only GitHub knows: open/merged PRs, CI of main, deploy workflow runs, runs waiting for
 *      an approval, and the published Pages build id.
 * Security: GET only (no route can start a workflow, approve a deployment or write to GitHub), permission `stats.read`
 * like every statistics screen. The optional token (Worker secret `DEV_GITHUB_TOKEN`) is a fine-grained, read-only
 * token; it is only ever sent to api.github.com and never appears in a response, an error
 * text or the audit log. Without it the public API still answers (60 requests/hour per Cloudflare egress address), so the
 * cache below is what keeps the call count low: ≈9 GitHub calls per refresh, one refresh per TTL per isolate.
 * Statuses are evidence, not progress: a value GitHub or a record does not state is `null`.
 */
/** The two public addresses whose version.json shows which build is live (read without credentials). */
export const DEFAULT_PAGES_URLS: DevDeps["pagesUrls"] = [
  { id: "pages", label: "게임 화면(GitHub Pages)", url: "https://oyueo-mm.github.io/YachtLab/version.json" },
  { id: "site", label: "공식 주소 yachtdicelab.app", url: "https://yachtdicelab.app/version.json" },
];
export type DevDeps = {
  fetch: typeof fetch;
  /** DEV_GITHUB_TOKEN (optional, read only). */
  token?: string;
  /** "owner/name" */
  repo: string;
  now(): number;
  /** Published frontend build ids to compare with main. */
  pagesUrls: { id: string; label: string; url: string }[];
};

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";
/** Workflow names (the `name:` of each file under .github/workflows) the deploy view groups by. */
export const WF = {
  ci: "Test and deploy YachtLab",
  site: "Deploy YachtDiceLab site (Cloudflare Workers static assets)",
  workerManual: "Deploy YachtLab Online Worker (manual)",
  workerAuto: "Deploy YachtLab Online Worker (automatic)",
  liveCheck: "YachtLab Online live check (manual)",
  visualQa: "Visual QA matrix",
} as const;
const TTL_TOKEN_MS = 120_000, TTL_ANON_MS = 600_000, MIN_FORCE_MS = 30_000, SNAPSHOT_TTL_MS = 300_000, FETCH_MS = 8_000;

export type Section<T> = { ok: true; data: T } | { ok: false; error: string };
type Gh = { json: unknown; remaining: number | null };

class Cache<T> { at = 0; value: T | null = null; }
const live = new Cache<unknown>();
const snap = new Cache<unknown>();
export const resetDevCache = () => { live.at = 0; live.value = null; snap.at = 0; snap.value = null; };

async function get(deps: DevDeps, url: string, accept = "application/vnd.github+json"): Promise<Gh & { text?: string }> {
  const headers: Record<string, string> = { accept, "user-agent": "yachtdicelab-admin-dev-dashboard", "x-github-api-version": "2022-11-28" };
  // The credential goes to the GitHub API only: never to the Pages / site hosts, and not to raw.githubusercontent.com either —
  // the repository is public, and raw answers 404 (not 401) to a bad or too-narrow token, which hid the snapshot behind a
  // misleading "token" error. Raw reads are unauthenticated and not counted against the API rate limit.
  if (deps.token && new URL(url).hostname === "api.github.com") headers.authorization = `Bearer ${deps.token}`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_MS);
  try {
    const r = await deps.fetch(url, { headers, signal: ctl.signal, redirect: "follow" });
    // never include the response body or the URL query in an error: they may echo a credential or private text
    if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? "GitHub 사용량 한도 또는 권한 부족(HTTP " + r.status + ")" : r.status === 404 ? "찾을 수 없음 또는 토큰 권한 부족(HTTP 404)" : "GitHub 응답 오류(HTTP " + r.status + ")");
    const remaining = Number(r.headers.get("x-ratelimit-remaining"));
    const text = await r.text();
    return { json: url.endsWith(".json") || accept.includes("json") ? JSON.parse(text) : null, text, remaining: Number.isFinite(remaining) && r.headers.has("x-ratelimit-remaining") ? remaining : null };
  } finally { clearTimeout(timer); }
}
const section = async <T>(f: () => Promise<T>): Promise<Section<T>> => {
  try { return { ok: true, data: await f() }; }
  catch (e) { return { ok: false, error: e instanceof Error && e.name !== "AbortError" ? e.message.slice(0, 160) : "시간 초과 또는 연결 실패" }; }
};

type Run = { id: number; name: string; status: string; conclusion: string | null; head_sha: string; head_branch: string; event: string; html_url: string; created_at: string; updated_at: string; run_attempt?: number };
const runOut = (r: Run) => ({ id: r.id, name: r.name, status: r.status, conclusion: r.conclusion, sha: r.head_sha.slice(0, 7), branch: r.head_branch, event: r.event, url: r.html_url, at: r.updated_at });
const first = (s: unknown) => String(s ?? "").split("\n")[0]!.slice(0, 160);

export type LiveData = Awaited<ReturnType<typeof collectLive>>;
async function collectLive(deps: DevDeps) {
  const r = deps.repo;
  let remaining: number | null = null;
  const g = async (path: string) => { const x = await get(deps, API + path); if (x.remaining !== null) remaining = remaining === null ? x.remaining : Math.min(remaining, x.remaining); return x.json as never; };
  const [open, closed, main, runsMain, runsPr, waiting, pages] = await Promise.all([
    section(async () => (await g(`/repos/${r}/pulls?state=open&per_page=50&sort=updated&direction=desc`) as { number: number; title: string; draft: boolean; head: { sha: string; ref: string }; updated_at: string; html_url: string; user: { login: string } | null; auto_merge: unknown }[])
      .map((p) => ({ number: p.number, title: p.title.slice(0, 140), draft: p.draft, sha: p.head.sha, branch: p.head.ref, updatedAt: p.updated_at, url: p.html_url, author: p.user?.login ?? null, autoMerge: !!p.auto_merge }))),
    section(async () => (await g(`/repos/${r}/pulls?state=closed&per_page=40&sort=updated&direction=desc`) as { number: number; title: string; merged_at: string | null; closed_at: string | null; html_url: string; merge_commit_sha: string | null }[])
      .map((p) => ({ number: p.number, title: p.title.slice(0, 140), merged: !!p.merged_at, at: p.merged_at ?? p.closed_at, url: p.html_url, mergeSha: p.merge_commit_sha?.slice(0, 7) ?? null }))),
    section(async () => { const c = await g(`/repos/${r}/commits/main`) as { sha: string; html_url: string; commit: { message: string; committer: { date: string } } }; return { sha: c.sha, short: c.sha.slice(0, 7), url: c.html_url, subject: first(c.commit.message), at: c.commit.committer.date }; }),
    section(async () => ((await g(`/repos/${r}/actions/runs?branch=main&per_page=60`)) as { workflow_runs: Run[] }).workflow_runs),
    section(async () => ((await g(`/repos/${r}/actions/runs?event=pull_request&per_page=60`)) as { workflow_runs: Run[] }).workflow_runs),
    section(async () => ((await g(`/repos/${r}/actions/runs?status=waiting&per_page=20`)) as { workflow_runs: Run[] }).workflow_runs),
    Promise.all(deps.pagesUrls.map(async (p) => ({ id: p.id, label: p.label, url: p.url, ...(await section(async () => { const v = JSON.parse((await get(deps, p.url + "?t=" + Math.floor(deps.now() / 60_000), "application/json")).text ?? "{}") as { build?: string }; return { build: String(v.build ?? "").slice(0, 40) }; })) }))),
  ]);

  const mainRuns = runsMain.ok ? runsMain.data : [];
  const latest = (name: string) => mainRuns.find((x) => x.name === name) ?? null;
  const lastSuccess = (name: string) => mainRuns.find((x) => x.name === name && x.conclusion === "success") ?? null;
  const failedRun = mainRuns.find((x) => [WF.ci, WF.site, WF.workerAuto, WF.workerManual].includes(x.name as never) && x.conclusion === "failure" && x.event !== "pull_request") ?? null;
  const failure = failedRun ? await section(async () => {
    const jobs = ((await g(`/repos/${r}/actions/runs/${failedRun.id}/jobs?per_page=30`)) as { jobs: { name: string; conclusion: string | null; html_url: string; steps?: { name: string; conclusion: string | null }[] }[] }).jobs;
    const bad = jobs.filter((j) => j.conclusion === "failure");
    return { run: runOut(failedRun), jobs: bad.slice(0, 5).map((j) => ({ name: j.name, url: j.html_url, step: j.steps?.find((s) => s.conclusion === "failure")?.name ?? null })) };
  }) : null;

  const prCi: Record<string, { status: string; conclusion: string | null; url: string }> = {};
  if (runsPr.ok) for (const x of runsPr.data) if (x.name === WF.ci && !prCi[x.head_sha]) prCi[x.head_sha] = { status: x.status, conclusion: x.conclusion, url: x.html_url };
  const openPrs = open.ok ? open.data.map((p) => ({ ...p, ci: prCi[p.sha] ?? null })) : null;

  const mainSha = main.ok ? main.data.short : null;
  const frontends = pages.map((p) => {
    if (!p.ok) return { id: p.id, label: p.label, url: p.url, error: p.error };
    const sha = p.data.build.split("-")[0] ?? "";
    return { id: p.id, label: p.label, url: p.url, build: p.data.build, sha, matchesMain: mainSha ? sha === mainSha : null };
  });
  const wkAuto = latest(WF.workerAuto), wkManual = latest(WF.workerManual);
  const lastWorker = [lastSuccess(WF.workerAuto), lastSuccess(WF.workerManual)].filter(Boolean).sort((a, b) => (a!.updated_at < b!.updated_at ? 1 : -1))[0] ?? null;
  return {
    main: main.ok ? { ...main.data, ci: latest(WF.ci) ? runOut(latest(WF.ci)!) : null } : { error: main.error },
    prs: { open: openPrs ?? { error: (open as { error: string }).error }, recent: closed.ok ? closed.data : { error: (closed as { error: string }).error } },
    deploy: {
      frontends,
      /** what the repository's own deploy workflows recorded — NOT a read of the active Cloudflare version (no Cloudflare credential here) */
      worker: {
        source: "GitHub Actions 배포 기록(Cloudflare 활성 버전을 직접 조회한 값이 아님)",
        lastSuccess: lastWorker ? runOut(lastWorker) : null,
        behindMain: lastWorker && mainSha ? lastWorker.head_sha.slice(0, 7) !== mainSha : null,
        latestAuto: wkAuto ? runOut(wkAuto) : null,
        latestManual: wkManual ? runOut(wkManual) : null,
      },
      site: latest(WF.site) ? runOut(latest(WF.site)!) : null,
      awaitingApproval: waiting.ok ? waiting.data.map(runOut) : { error: (waiting as { error: string }).error },
      failure: failure && (failure.ok ? failure.data : { error: failure.error }),
      history: mainRuns.filter((x) => [WF.ci, WF.site, WF.workerAuto, WF.workerManual].includes(x.name as never) && x.status === "completed").slice(0, 14).map(runOut),
    },
    quality: {
      visualQa: latest(WF.visualQa) ? runOut(latest(WF.visualQa)!) : null,
      liveCheck: latest(WF.liveCheck) ? runOut(latest(WF.liveCheck)!) : null,
      /** success of the last live check is the only "운영 검증" evidence in Actions; a deploy success alone is not */
      liveCheckAfterDeploy: (() => { const l = latest(WF.liveCheck); return l && lastWorker ? l.updated_at > lastWorker.updated_at && l.conclusion === "success" : null; })(),
    },
    rateRemaining: remaining,
  };
}

/**
 * The snapshot lives on the `dev-snapshot` branch (workflow dev-snapshot.yml: refreshed on every main push that changes
 * a record). main's docs/context/_generated copy is only a fallback: it reaches main through the Context sync PR,
 * which may stay open for days (that dependence was the 404 found in production verification).
 */
export const SNAPSHOT_SOURCES = ["dev-snapshot/dev-snapshot.json", "main/docs/context/_generated/dev-snapshot.json"];
async function collectSnapshot(deps: DevDeps) {
  let missing = 0;
  for (const src of SNAPSHOT_SOURCES) {
    let x: Awaited<ReturnType<typeof get>>;
    try { x = await get(deps, `${RAW}/${deps.repo}/${src}`, "application/json"); }
    catch (e) { if (e instanceof Error && /HTTP 404/.test(e.message)) { missing++; continue; } throw e; }
    const j = x.json as { schema?: string };
    if (j?.schema !== "yachtlab-dev-snapshot-v1") throw new Error("스냅샷 형식 불일치");
    return j;
  }
  throw new Error(missing === SNAPSHOT_SOURCES.length ? "작업 기록 스냅샷 파일이 아직 없어요(dev-snapshot 브랜치 미생성)" : "스냅샷을 읽지 못했어요");
}

async function cached<T>(box: Cache<unknown>, ttl: number, force: boolean, now: number, load: () => Promise<T>): Promise<{ value: T; ageMs: number; stale: boolean; error?: string }> {
  const age = now - box.at;
  if (box.value && (age < ttl && !(force && age >= MIN_FORCE_MS))) return { value: box.value as T, ageMs: age, stale: false };
  try { box.value = await load(); box.at = now; return { value: box.value as T, ageMs: 0, stale: false }; }
  catch (e) {
    if (box.value) return { value: box.value as T, ageMs: age, stale: true, error: e instanceof Error ? e.message.slice(0, 160) : "갱신 실패" };
    throw e;
  }
}

export function devDashboardRoutes(deps: DevDeps): AdminExtensionRoute[] {
  const ttl = deps.token ? TTL_TOKEN_MS : TTL_ANON_MS;
  const route = (part: "live" | "snapshot"): AdminExtensionRoute => ({
    method: "GET",
    path: new RegExp(`^/api/admin/dev/${part}$`),
    permission: "stats.read",
    write: false,
    action: `dev.${part}`,
    async handle({ url, now }) {
      const force = url.searchParams.get("refresh") === "1";
      try {
        const r = part === "live"
          ? await cached(live, ttl, force, now, () => collectLive(deps))
          : await cached(snap, SNAPSHOT_TTL_MS, force, now, () => collectSnapshot(deps));
        return { status: 200, body: { part, authenticated: !!deps.token, ttlMs: part === "live" ? ttl : SNAPSHOT_TTL_MS, ageMs: r.ageMs, stale: r.stale, ...(r.error ? { refreshError: r.error } : {}), at: now - r.ageMs, data: r.value } };
      } catch (e) {
        return { status: 502, body: { error: { code: "UPSTREAM", message: e instanceof Error ? e.message.slice(0, 160) : "GitHub 조회 실패" } } };
      }
    },
  });
  return [route("live"), route("snapshot")];
}
