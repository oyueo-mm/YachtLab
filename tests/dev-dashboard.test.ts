import { beforeEach, describe, expect, it } from "vitest";
import { resolve } from "node:path";
// @ts-expect-error plain ESM script without types
import { buildSnapshot, stageOf, ownerTodos, parseRoadmap, ownerCategory } from "../scripts/dev/dev-snapshot.mjs";
import { readFileSync } from "node:fs";
import { devDashboardRoutes, resetDevCache, SNAPSHOT_SOURCES, WF, type DevDeps } from "../worker/src/admin/dev-dashboard";
import { MENUS, GROUPS, SECTIONS } from "../src/admin/shell/nav";

/** DEV-DASHBOARD-1 (D-930): the snapshot only restates records, the Worker routes are GET-only and leak no credential. */
const ROOT = resolve(import.meta.dirname, "..");

describe("snapshot (scripts/dev/dev-snapshot.mjs)", () => {
  const snap = buildSnapshot(ROOT);
  it("restates every task record and invents no progress number", () => {
    expect(snap.schema).toBe("yachtlab-dev-snapshot-v1");
    expect(snap.tasks.length).toBe(snap.counts.tasks);
    expect(snap.tasks.length).toBeGreaterThan(50);
    for (const t of snap.tasks) {
      expect(Object.keys(t)).not.toContain("progress");
      expect(Object.keys(t)).not.toContain("percent");
      expect(typeof t.stageBasis).toBe("string");
    }
    expect(JSON.stringify(snap)).not.toMatch(/ghp_|github_pat_|-----BEGIN|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/); // public repo: nothing private
  });
  it("is deterministic (no clock), so Context sync does not churn", () => {
    expect(JSON.stringify(buildSnapshot(ROOT))).toBe(JSON.stringify(snap));
  });
  it("derives the stage from record fields only", () => {
    const mk = (o: object) => ({ goal: "x", prs: [], status: "in_progress", ...o });
    expect(stageOf(mk({ status: "planned" })).stage).toBe("plan");
    expect(stageOf(mk({ status: "done" })).stage).toBe("done");
    expect(stageOf(mk({ status: "done", delivery: { deploy: { state: "deployed" } } })).stage).toBe("deploy");
    expect(stageOf(mk({ status: "done", delivery: { deploy: { state: "deployed", live_check: "pass" } } })).stage).toBe("live"); // 배포 성공과 운영 검증 구분
    expect(stageOf(mk({ prs: [1], delivery: { verification: { status: "pending" }, merge: { state: "waiting" } } })).stage).toBe("merge");
    expect(stageOf(mk({ prs: [1], delivery: { verification: { status: "pending" } } })).stage).toBe("verify");
    expect(stageOf(mk({ goal: "연구 후보 비교" })).stage).toBe("research");
    expect(stageOf(mk({ goal: "화면 구현", prs: [3] })).stage).toBe("dev");
    expect(stageOf(mk({ status: "abandoned" })).stage).toBe("abandoned");
  });
  it("collapses duplicate OWNER requests and skips finished work and old roadmap tables", () => {
    const task = (id: string, o: object) => ({ id, status: "in_progress", approvals: [], ...o });
    const rows = [
      { section: "0.5.2", title: "A", class: "⑨", ownerNeeded: "● 수동 Worker 승인", status: "", current: "", next: "" },
      { section: "3", title: "도메인", class: null, ownerNeeded: "도메인 구매", status: "", current: "", next: "" }, // dated table: ignored
    ];
    const r = ownerTodos([
      task("T1", { wait: { kind: "user_action", detail: "d", action: "Worker 배포 승인 1회" } }),
      task("T2", { wait: { kind: "user_action", detail: "d", action: "Worker 배포 승인 1회" } }),
      task("T3", { status: "done", approvals: [{ item: "Worker 배포 승인", state: "pending" }] }),
      task("T4", { approvals: [{ item: "실기기 확인", state: "approved", ref: "cmsg" }] }),
    ], rows);
    const worker = r.open.filter((o: { category: string; action: string }) => o.action.startsWith("Worker 배포"));
    expect(worker).toHaveLength(1);
    expect(worker[0].tasks.sort()).toEqual(["T1", "T2"]);
    expect(r.open.some((o: { action: string }) => /도메인 구매/.test(o.action))).toBe(false);
    expect(r.open.some((o: { detail: string | null }) => o.detail === "A")).toBe(true);
    expect(ownerCategory("패스키 로그인 확인")).toBe("admin-auth");
    expect(ownerCategory("iPhone Safari 실기기")).toBe("device");
  });
  it("parses roadmap tables by header and skips unknown tables", () => {
    const md = "### 0.5.2 x\n\n| 트랙 | 분류 | 현재 상태 | 다음 실행 작업 | OWNER 필요 |\n|---|---|---|---|---|\n| T | ② | s | n | ● 승인 |\n\n| 임의 | 표 |\n|---|---|\n| a | b |\n";
    const rows = parseRoadmap(md);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: "T", class: "②", ownerNeeded: "● 승인" });
  });
});

describe("admin menu", () => {
  it("puts the five development screens in one group and every group in a section", () => {
    const dev = MENUS.filter((m) => m.group === "devops").map((m) => m.id);
    expect(dev).toEqual(["dev", "labs", "owner", "roadmap", "deploy", "quality"]);
    for (const g of GROUPS) expect(SECTIONS.some((s) => s.groups.includes(g.id)), g.id).toBe(true);
    for (const m of MENUS.filter((x) => x.group === "devops")) expect(m.writes).toBeFalsy(); // read only
  });
});

describe("Worker routes", () => {
  const TOKEN = "github_pat_TESTSECRETTESTSECRETTESTSECRET";
  let calls: { url: string; auth: string | undefined }[];
  let now = 1_000_000;
  const run = (name: string, extra: Record<string, unknown> = {}) => ({ id: 1, name, status: "completed", conclusion: "success", head_sha: "abcdef0123456", head_branch: "main", event: "push", html_url: "https://github.com/o/r/actions/runs/1", created_at: "2026-12-02T00:00:00Z", updated_at: "2026-12-02T00:10:00Z", ...extra });
  const fakeFetch = (failing: string[] = []): typeof fetch => (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, auth: (init?.headers as Record<string, string> | undefined)?.authorization });
    if (failing.some((f) => url.includes(f))) return new Response("secret body " + TOKEN, { status: 500 });
    const body = (b: unknown, headers: Record<string, string> = {}) => new Response(typeof b === "string" ? b : JSON.stringify(b), { status: 200, headers: { "x-ratelimit-remaining": "4900", ...headers } });
    if (url.includes("/pulls?state=open")) return body([{ number: 7, title: "open pr", draft: false, head: { sha: "1111111aaaa", ref: "b" }, updated_at: "2026-12-02T00:00:00Z", html_url: "https://github.com/o/r/pull/7", user: { login: "x" }, auto_merge: null }]);
    if (url.includes("/pulls?state=closed")) return body([{ number: 6, title: "done pr", merged_at: "2026-12-01T00:00:00Z", closed_at: "2026-12-01T00:00:00Z", html_url: "https://github.com/o/r/pull/6", merge_commit_sha: "9999999aaaa" }]);
    if (url.endsWith("/commits/main")) return body({ sha: "abcdef0123456", html_url: "https://github.com/o/r/commit/abcdef0", commit: { message: "subject\nbody", committer: { date: "2026-12-02T00:00:00Z" } } });
    if (url.includes("/actions/runs?branch=main")) return body({ workflow_runs: [run(WF.ci), run(WF.workerManual, { id: 2, head_sha: "0000000aaaa", updated_at: "2026-12-01T00:00:00Z" }), run(WF.workerAuto, { id: 3, conclusion: "failure" })] });
    if (url.includes("event=pull_request")) return body({ workflow_runs: [run(WF.ci, { head_sha: "1111111aaaa", event: "pull_request", conclusion: null, status: "in_progress" })] });
    if (url.includes("status=waiting")) return body({ workflow_runs: [run(WF.workerManual, { id: 9, status: "waiting", conclusion: null })] });
    if (url.includes("/jobs")) return body({ jobs: [{ name: "deploy", conclusion: "failure", html_url: "https://github.com/o/r/actions/runs/3/job/1", steps: [{ name: "Release", conclusion: "failure" }] }] });
    if (url.includes("version.json")) return body({ build: "abcdef0-m1" });
    if (url.includes("dev-snapshot.json")) return body({ schema: "yachtlab-dev-snapshot-v1", tasks: [] });
    return new Response("nf", { status: 404 });
  }) as typeof fetch;
  const deps = (over: Partial<DevDeps> = {}): DevDeps => ({ fetch: fakeFetch(), token: TOKEN, repo: "o/r", now: () => now, pagesUrls: [{ id: "pages", label: "p", url: "https://pages.example/version.json" }], ...over });
  const call = async (routes: ReturnType<typeof devDashboardRoutes>, part: string, q = "") => {
    const route = routes.find((r) => r.path.test(`/api/admin/dev/${part}`))!;
    const m = route.path.exec(`/api/admin/dev/${part}`)!;
    return route.handle({ url: new URL(`https://w.example/api/admin/dev/${part}${q}`), match: m, body: null, actor: "u", now });
  };
  beforeEach(() => { resetDevCache(); calls = []; now += 3_600_000; });

  it("exposes only GET routes under stats.read, no writes, no high risk", () => {
    const routes = devDashboardRoutes(deps());
    expect(routes.map((r) => r.path.source)).toEqual(["^\\/api\\/admin\\/dev\\/live$", "^\\/api\\/admin\\/dev\\/snapshot$"]);
    for (const r of routes) expect(r).toMatchObject({ method: "GET", permission: "stats.read", write: false });
    expect(routes.some((r) => r.path.test("/api/admin/dev/anything-else"))).toBe(false);
  });
  it("merges PRs, CI, deploy runs and the awaiting-approval link; never calls a write endpoint", async () => {
    const r = await call(devDashboardRoutes(deps()), "live");
    expect(r.status).toBe(200);
    const b = r.body as { authenticated: boolean; data: any };
    expect(b.authenticated).toBe(true);
    expect(b.data.main.short).toBe("abcdef0");
    expect(b.data.prs.open[0]).toMatchObject({ number: 7, ci: { status: "in_progress" } });
    expect(b.data.deploy.awaitingApproval[0]).toMatchObject({ id: 9, status: "waiting", url: expect.stringContaining("github.com") });
    expect(b.data.deploy.frontends[0]).toMatchObject({ sha: "abcdef0", matchesMain: true });
    expect(b.data.deploy.worker.lastSuccess.sha).toBe("0000000");
    expect(b.data.deploy.worker.behindMain).toBe(true); // 배포됨 ≠ main과 동일
    expect(b.data.deploy.failure.jobs[0]).toMatchObject({ name: "deploy", step: "Release" });
    expect(b.data.quality.liveCheckAfterDeploy).toBeNull(); // no live-check run → not "verified"
    expect(calls.every((c) => /^https:\/\/(api\.github\.com|raw\.githubusercontent\.com|pages\.example)\//.test(c.url))).toBe(true);
  });
  it("sends the token only to GitHub hosts and never returns it, even when GitHub errors", async () => {
    const r = await call(devDashboardRoutes(deps({ fetch: fakeFetch(["/pulls?state=open", "status=waiting"]) })), "live");
    expect(calls.filter((c) => c.auth).every((c) => c.url.startsWith("https://api.github.com/"))).toBe(true);
    expect(calls.find((c) => c.url.includes("raw.githubusercontent.com"))?.auth).toBeUndefined(); // public raw: a bad token would turn it into a 404
    expect(calls.some((c) => c.auth)).toBe(true);
    expect(calls.find((c) => c.url.includes("pages.example"))!.auth).toBeUndefined();
    const text = JSON.stringify(r.body);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain("secret body");
    expect((r.body as any).data.prs.open.error).toMatch(/HTTP 500/); // one failing section does not hide the others
    expect((r.body as any).data.main.short).toBe("abcdef0");
  });
  it("caches (no GitHub calls inside the TTL), limits forced refresh, and serves stale data on failure", async () => {
    const routes = devDashboardRoutes(deps());
    await call(routes, "live");
    const n = calls.length;
    await call(routes, "live");
    expect(calls.length).toBe(n); // cached
    now += 10_000;
    await call(routes, "live", "?refresh=1");
    expect(calls.length).toBe(n); // forced refresh inside 30 s is ignored (API budget)
    now += 200_000;
    const stale = await devDashboardRoutes(deps({ fetch: (async () => new Response("x", { status: 500 })) as typeof fetch })).find((r) => r.path.test("/api/admin/dev/snapshot"))!;
    expect((await call(devDashboardRoutes(deps()), "snapshot")).status).toBe(200);
    now += 400_000;
    const again = await call([stale], "snapshot", "?refresh=1");
    expect(again.status).toBe(200);
    expect((again.body as any).stale).toBe(true);
    expect(JSON.stringify(again.body)).not.toContain("secret");
  });
  it("answers 502 with a plain message when there is nothing cached and GitHub is down", async () => {
    const r = await call(devDashboardRoutes(deps({ fetch: (async () => new Response(TOKEN, { status: 403 })) as typeof fetch })), "snapshot");
    expect(r.status).toBe(502);
    expect(JSON.stringify(r.body)).not.toContain(TOKEN);
  });
  it("rejects a snapshot with another schema", async () => {
    const f = (async () => new Response(JSON.stringify({ schema: "other" }), { status: 200 })) as typeof fetch;
    expect((await call(devDashboardRoutes(deps({ fetch: f })), "snapshot")).status).toBe(502);
  });

  it("reads the dev-snapshot branch first and falls back to main's generated copy (production 404 regression)", async () => {
    const seen: string[] = [];
    const only = (ok: string): typeof fetch => (async (input: RequestInfo | URL) => {
      const u = String(input); seen.push(u);
      return u.includes(ok) ? new Response(JSON.stringify({ schema: "yachtlab-dev-snapshot-v1", tasks: [] }), { status: 200 }) : new Response("nf", { status: 404 });
    }) as typeof fetch;
    expect((await call(devDashboardRoutes(deps({ fetch: only("/dev-snapshot/dev-snapshot.json") })), "snapshot")).status).toBe(200);
    resetDevCache(); seen.length = 0;
    expect((await call(devDashboardRoutes(deps({ fetch: only("/main/docs/context/_generated/") })), "snapshot")).status).toBe(200);
    expect(seen).toHaveLength(SNAPSHOT_SOURCES.length); // tried the branch, then main
    resetDevCache();
    const none = await call(devDashboardRoutes(deps({ fetch: only("never") })), "snapshot");
    expect(none.status).toBe(502);
    expect(JSON.stringify(none.body)).toContain("스냅샷 파일이 아직 없어요"); // a clear cause, not "token or permission"
    expect(JSON.stringify(none.body)).not.toContain("토큰 권한");
  });
  it("the snapshot is independent of the live part: one failing does not fail the other", async () => {
    const routes = devDashboardRoutes(deps({ fetch: ((input: RequestInfo | URL) => String(input).includes("raw.githubusercontent") ? Promise.resolve(new Response("nf", { status: 404 })) : fakeFetch()(input)) as typeof fetch }));
    expect((await call(routes, "snapshot")).status).toBe(502);
    expect((await call(routes, "live")).status).toBe(200);
  });
});

describe("dev-snapshot workflow", () => {
  const wf = readFileSync(resolve(ROOT, ".github/workflows/dev-snapshot.yml"), "utf8");
  it("publishes only the dev-snapshot branch, never main, with no secrets", () => {
    expect(wf).toMatch(/git push origin dev-snapshot/);
    expect(wf).not.toMatch(/git push[^\n]*(main|HEAD)/);
    expect(wf).not.toMatch(/secrets\./);
    expect(wf).toMatch(/github\.ref == 'refs\/heads\/main'/);
    expect(wf).toMatch(/contents: write # push ONLY the dev-snapshot branch/);
  });
});
