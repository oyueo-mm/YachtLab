import type { AdminExtensionRoute } from "./api";
import type { SeoDeps } from "./seo-dashboard";

/**
 * CF-ANALYTICS-1 (D-1170~): Cloudflare Web Analytics and HTTP analytics for the admin console. Read-only, `stats.read`, GET only.
 *
 * The daily `Cloudflare Analytics` workflow saves a snapshot to the private search-data repository (the same storage
 * as the Search Console snapshot). The Worker only reads it with the existing read-only token: it holds no Cloudflare
 * credential and calls no Cloudflare API.
 */
export const CF_SCHEMA = "yachtlab-cloudflare-analytics-v1";
export type Counted = { key: string; count: number; visits: number | null; bytes: number | null; sampleInterval: number | null };
export type Quantiles = { events: number; sampleInterval: number | null; quantiles: Record<string, number | null> };
export type RumData = {
  range: { from: string; to: string; days: number; timezone: string };
  hourlyRange: { from: string; to: string; days: number } | null;
  totals: { pageviews: number; visits: number; sampleInterval: number | null };
  daily: { date: string; pageviews: number; visits: number | null; sampleInterval: number | null }[];
  hourly: { hour: string; pageviews: number; visits: number | null; sampleInterval: number | null }[] | null;
  referers: Counted[] | null; paths: Counted[] | null; countries: Counted[] | null; devices: Counted[] | null; browsers: Counted[] | null; os: Counted[] | null;
  vitals: Quantiles | null; performance: Quantiles | null;
};
export type HttpData = {
  range: { from: string; to: string; days: number; timezone: string };
  totals: { requests: number; bytes: number; sampleInterval: number | null; status2xx: number | null; status3xx: number | null; status4xx: number | null; status5xx: number | null; cacheHitRatio: number | null };
  daily: { date: string; requests: number; bytes: number | null; sampleInterval: number | null }[];
  status: Counted[] | null; cache: Counted[] | null; source: Counted[] | null; hosts: Counted[] | null; paths: Counted[] | null; countries: Counted[] | null; devices: Counted[] | null; errorPaths: Counted[] | null;
  /** GROWTH-MEASURE-1: `source|medium|campaign|content` (closed lists) → requests with utm parameters. Absent in older snapshots. */
  campaigns?: Counted[] | null;
  /** `channel id|creative` → requests to the short entry path /go/<channel id>/<creative>/ (registry ids only). Absent in older snapshots. */
  goLinks?: Counted[] | null;
  bots: { supported: { field: string; rows: Counted[] }[]; unsupported: { field: string; reason: string }[]; note?: string } | null;
};
export type CloudflareAnalyticsData = {
  schema: string; generatedAt: string; host: string; notes: string[];
  rum: RumData | null; http: HttpData | null; errors: string[];
  history?: { rum: RumData["daily"]; http: HttpData["daily"] };
};

const PATH = "seo-state/cloudflare-analytics.json";
const TTL_MS = 15 * 60_000;
const FETCH_MS = 8_000;
const MAX_BYTES = 512 * 1024;

let cached: { repo: string; at: number; value: CloudflareAnalyticsData } | undefined;
export const resetWebAnalyticsCache = () => { cached = undefined; };

class StorageAccessError extends Error {}

/** A missing snapshot yields null. Transient failures can use the cached snapshot for the same repository. */
export async function loadWebAnalytics(deps: SeoDeps, force = false): Promise<CloudflareAnalyticsData | null> {
  const { repo, readToken } = deps;
  if (!repo && !readToken) return null;
  if (!repo || !/^oyueo-mm\/[a-z0-9_.-]+$/i.test(repo) || /\/\.{1,2}$/.test(repo) || !readToken) throw new Error("검색 데이터 저장소 설정을 확인해 주세요");
  const now = deps.now();
  const prior = cached?.repo === repo ? cached : undefined;
  if (prior && now - prior.at < TTL_MS && !force) return prior.value;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_MS);
  try {
    const base = `https://api.github.com/repos/${repo}`;
    const read = (url: string, accept: string) => deps.fetch(url, {
      headers: { accept, authorization: `Bearer ${readToken}`, "user-agent": "yachtdicelab-admin-web-analytics" },
      signal: ctl.signal,
      redirect: "manual",
    });
    const denied = (status: number) => (status >= 300 && status < 400) || status === 401 || status === 403;
    const info = await read(base, "application/vnd.github+json");
    if (denied(info.status) || info.status === 404) throw new StorageAccessError();
    if (!info.ok) throw new Error(`HTTP ${info.status}`);
    const storage = await info.json() as { private?: boolean; visibility?: string; full_name?: string };
    if (storage.private !== true || storage.visibility !== "private" || storage.full_name?.toLowerCase() !== repo.toLowerCase()) throw new StorageAccessError();
    const r = await read(`${base}/contents/${PATH}`, "application/vnd.github.raw+json");
    if (r.status === 404) {
      if (cached === prior) resetWebAnalyticsCache();
      return null;
    }
    if (denied(r.status)) throw new StorageAccessError();
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (Number(r.headers.get("content-length")) > MAX_BYTES) throw new Error("too large");
    const bytes = await r.arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) throw new Error("too large");
    const data = JSON.parse(new TextDecoder().decode(bytes)) as CloudflareAnalyticsData;
    if (data?.schema !== CF_SCHEMA || data.host !== "yachtdicelab.app" || !Array.isArray(data.errors)) throw new Error("schema");
    cached = { repo, at: now, value: data };
    return data;
  } catch (error) {
    if (error instanceof StorageAccessError) {
      if (cached === prior) resetWebAnalyticsCache();
      throw new Error("검색 데이터 저장소에 접근할 수 없어요");
    }
    if (prior) return prior.value;
    throw new Error(error instanceof Error && error.name === "AbortError" ? "시간 초과" : "Cloudflare 통계 데이터를 읽지 못했어요");
  } finally {
    clearTimeout(timer);
  }
}

export function webAnalyticsRoutes(deps: SeoDeps): AdminExtensionRoute[] {
  return [{
    method: "GET",
    path: /^\/api\/admin\/web-analytics$/,
    permission: "stats.read",
    write: false,
    action: "analytics.cloudflare",
    async handle({ url, now }) {
      try {
        const data = await loadWebAnalytics(deps, url.searchParams.get("refresh") === "1");
        return { status: 200, body: { source: "cloudflare-analytics", fetchedAt: now, data } };
      } catch (e) {
        return { status: 502, body: { error: { code: "UPSTREAM", message: e instanceof Error ? e.message.slice(0, 120) : "조회 실패" } } };
      }
    },
  }];
}
