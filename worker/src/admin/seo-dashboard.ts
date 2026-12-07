import type { AdminExtensionRoute } from "./api";

/**
 * SEO-GSC-1 (D-1160~): Search Console data for the admin console. Read-only, `stats.read`, GET only.
 *
 * The Worker reads the private snapshot through the GitHub Contents API. It has no Google credential
 * and uses the same authenticated data source for the search screen and statistics export.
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
export type SeoDeps = { fetch: typeof fetch; repo?: string; readToken?: string; now: () => number };
const SEO_PATH = "seo-state/search-console.json";
const TTL_MS = 15 * 60_000;
const FETCH_MS = 8_000;
const MAX_BYTES = 512 * 1024;

let cached: { repo: string; at: number; value: SearchConsoleData } | undefined;
export const resetSeoCache = () => { cached = undefined; };

class StorageAccessError extends Error {}

/** A missing snapshot yields null. Transient failures can use the cached snapshot for the same repository. */
export async function loadSearchConsole(deps: SeoDeps, force = false): Promise<SearchConsoleData | null> {
  const { repo, readToken } = deps;
  if (!repo && !readToken) return null;
  if (!repo || !/^oyueo-mm\/[a-z0-9_.-]+$/i.test(repo) || /\/\.{1,2}$/.test(repo) || !readToken) {
    throw new Error("검색 데이터 저장소 설정을 확인해 주세요");
  }
  const now = deps.now();
  const prior = cached?.repo === repo ? cached : undefined;
  if (prior && now - prior.at < TTL_MS && !force) return prior.value;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_MS);
  try {
    const base = `https://api.github.com/repos/${repo}`;
    const read = (url: string, accept: string) => deps.fetch(url, {
      headers: { accept, authorization: `Bearer ${readToken}`, "user-agent": "yachtdicelab-admin-seo" },
      signal: ctl.signal,
      // Workerd supports "manual" and "follow". Reject redirects before processing the response.
      redirect: "manual",
    });
    const denied = (status: number) => (status >= 300 && status < 400) || status === 401 || status === 403;
    const info = await read(base, "application/vnd.github+json");
    if (denied(info.status) || info.status === 404) throw new StorageAccessError();
    if (!info.ok) throw new Error(`HTTP ${info.status}`);
    const storage = await info.json() as { private?: boolean; visibility?: string; full_name?: string };
    if (storage.private !== true || storage.visibility !== "private" || storage.full_name?.toLowerCase() !== repo.toLowerCase()) {
      throw new StorageAccessError();
    }
    const r = await read(`${base}/contents/${SEO_PATH}`, "application/vnd.github.raw+json");
    if (r.status === 404) {
      if (cached === prior) resetSeoCache();
      return null;
    }
    if (denied(r.status)) throw new StorageAccessError();
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (Number(r.headers.get("content-length")) > MAX_BYTES) throw new Error("too large");
    const bytes = await r.arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) throw new Error("too large");
    const data = JSON.parse(new TextDecoder().decode(bytes)) as SearchConsoleData;
    if (data?.schema !== SEO_SCHEMA || data.site !== "yachtdicelab.app" || !Array.isArray(data.errors)) throw new Error("schema");
    cached = { repo, at: now, value: data };
    return data;
  } catch (error) {
    if (error instanceof StorageAccessError) {
      if (cached === prior) resetSeoCache();
      throw new Error("검색 데이터 저장소에 접근할 수 없어요");
    }
    if (prior) return prior.value;
    throw new Error(error instanceof Error && error.name === "AbortError" ? "시간 초과" : "검색 콘솔 데이터를 읽지 못했어요");
  } finally {
    clearTimeout(timer);
  }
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
