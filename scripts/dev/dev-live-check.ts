/**
 * DEV-DASHBOARD-1: run the REAL admin development routes against the real GitHub API (no mocks) and print what the
 * console would receive. Read only. A token is optional: GITHUB_TOKEN / GH_TOKEN from the environment is used when
 * set and never printed.   npx tsx scripts/dev/dev-live-check.ts
 */
import { execFileSync } from "node:child_process";
import { devDashboardRoutes, DEFAULT_PAGES_URLS, resetDevCache } from "../../worker/src/admin/dev-dashboard";

const token = process.env.DEV_GITHUB_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN || undefined;
// --gh: send api.github.com requests through the `gh` CLI (for sandboxes where gh holds the credential); same URLs, same parsing
const viaGh: typeof fetch = async (input, init) => {
  if (process.env.DEBUG_URLS) console.error("fetch", String(input).slice(0, 110));
  const url = String(input);
  if (!process.argv.includes("--gh") || !url.startsWith("https://api.github.com/")) return fetch(input, init);
  try { return new Response(execFileSync("gh", ["api", url.slice("https://api.github.com/".length)], { encoding: "utf8", maxBuffer: 20_000_000 }), { status: 200 }); }
  catch { return new Response("", { status: 502 }); }
};
const routes = devDashboardRoutes({ fetch: viaGh, ...(token ? { token } : {}), repo: "oyueo-mm/YachtLab", now: Date.now, pagesUrls: DEFAULT_PAGES_URLS });
let bad = 0;
for (const part of ["live", "snapshot"]) {
  resetDevCache();
  const route = routes.find((r) => r.path.test(`/api/admin/dev/${part}`))!;
  const res = await route.handle({ url: new URL(`https://x/api/admin/dev/${part}`), match: route.path.exec(`/api/admin/dev/${part}`)!, body: null, actor: "check", now: Date.now() });
  const b = res.body as { data?: Record<string, unknown>; error?: { message: string } };
  if (res.status !== 200) { bad++; console.log(part, res.status, b.error?.message); continue; }
  if (part === "live") {
    const d = b.data as { main: { short?: string; error?: string }; prs: { open: unknown[] | { error: string } }; deploy: { frontends: { label: string; sha?: string; matchesMain?: boolean | null; error?: string }[]; awaitingApproval: unknown[] | { error: string }; worker: { lastSuccess: { sha: string } | null } }; rateRemaining: number | null };
    const sec = { main: d.main.error ?? d.main.short, openPrs: Array.isArray(d.prs.open) ? d.prs.open.length : d.prs.open.error, awaiting: Array.isArray(d.deploy.awaitingApproval) ? d.deploy.awaitingApproval.length : d.deploy.awaitingApproval.error, frontends: d.deploy.frontends.map((f) => `${f.label}: ${f.error ?? f.sha}`), worker: d.deploy.worker.lastSuccess?.sha ?? null, rateRemaining: d.rateRemaining };
    console.log("live", JSON.stringify(sec));
    if (d.main.error) bad++;
  } else console.log("snapshot ok, tasks:", (b.data as { tasks: unknown[] }).tasks.length);
}
console.log(token ? "(token used, not shown)" : "(no token: public API)");
process.exit(bad ? 1 : 0);
