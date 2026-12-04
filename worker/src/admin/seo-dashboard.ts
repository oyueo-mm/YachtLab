import type { AdminExtensionRoute } from "./api";

/**
 * SEO-GSC-1 (D-1160~): Search Console data for the admin console. Read-only, `stats.read`, GET only.
 *
 * The Worker holds no Google credential. The daily workflow `seo-search-console.yml` authenticates with Workload
 * Identity Federation, collects and commits `seo-state/search-console.json` to the public `seo-state` branch; this
 * module only reads that file (aggregates, top queries and pages, URL index states — no member data) and caches it.
 */
export const SEO_SCHEMA = "yachtlab-search-console-v1";
export type Row = { clicks: number; impressions: number; ctr: number | null; position: number | null };
export type SearchConsoleData = {
  schema: string; generatedAt: string; site: string; permission: string;
  performance: null | { range: { from: string; to: string; days: number }; totals: Row; daily: (Row & { date: string })[]; queries: (Row & { query: string })[]; pages: (Row & { page: string })[]; devices: (Row & { device: string })[] };
  sitemaps: null | { path: string; type: string | null; lastSubmitted: string | null; lastDownloaded: string | null; pending: boolean; errors: number; warnings: number; contents: { type: string; submitted: number; indexed: number }[] }[];
  index: null | { summary: { inspected: number; failed: number; indexed: number; notIndexed: number; canonicalMismatch: number }; urls: { url: string; verdict?: string | null; coverageState?: string | null; indexingState?: string | null; robotsTxtState?: string | null; pageFetchState?: string | null; lastCrawlTime?: string | null; canonicalMatches?: boolean | null; error?: string }[] };
  errors: string[];
};
export type SeoDeps = { fetch: typeof fetch; repo: string; now: () => number };
export const SEO_SOURCE = "seo-state/seo-state/search-console.json";
const TTL_MS = 15 * 60_000;
const FETCH_MS = 8_000;
const MAX_BYTES = 512 * 1024;

const box: { at: number; value: SearchConsoleData | null } = { at: 0, value: null };
export const resetSeoCache = () => { box.at = 0; box.value = null; };

/** null = nothing collected yet (the file does not exist); throws on an unreadable or foreign file. Stale copy on failure. */
export async function loadSearchConsole(deps: SeoDeps, force = false): Promise<SearchConsoleData | null> {
  const now = deps.now();
  if (box.value && now - box.at < TTL_MS && !force) return box.value;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_MS);
  try {
    const r = await deps.fetch(`https://raw.githubusercontent.com/${deps.repo}/${SEO_SOURCE}`, { headers: { accept: "application/json", "user-agent": "yachtdicelab-admin-seo" }, signal: ctl.signal, redirect: "follow" });
    if (r.status === 404) return box.value;
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    if (text.length > MAX_BYTES) throw new Error("too large");
    const j = JSON.parse(text) as SearchConsoleData;
    if (j?.schema !== SEO_SCHEMA) throw new Error("schema");
    box.value = j; box.at = now;
    return j;
  } catch (e) {
    if (box.value) return box.value; // stale beats blank
    throw new Error(e instanceof Error && e.name === "AbortError" ? "시간 초과" : "검색 콘솔 데이터를 읽지 못했어요");
  } finally { clearTimeout(timer); }
}

export function seoRoutes(deps: SeoDeps): AdminExtensionRoute[] {
  return [{
    method: "GET",
    path: /^\/api\/admin\/seo$/,
    permission: "stats.read",
    write: false,
    action: "seo.search-console",
    async handle({ url, now }) {
      try {
        const data = await loadSearchConsole(deps, url.searchParams.get("refresh") === "1");
        return { status: 200, body: { source: "google-search-console", fetchedAt: now, data } };
      } catch (e) {
        return { status: 502, body: { error: { code: "UPSTREAM", message: e instanceof Error ? e.message.slice(0, 120) : "조회 실패" } } };
      }
    },
  }];
}
