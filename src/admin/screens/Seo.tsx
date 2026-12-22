import { TrafficTabs } from "./TrafficTabs";
import { type Ctx, useLoad } from "../core";
import { Badge, Button, Callout, Card, DataTable, EmptyState, ErrorState, Loading, PageHeader, StatCard, StatGrid, UpdatedAt, type Column } from "../ui/components";

/**
 * SEO-GSC-1 (D-1160~): Google Search Console — performance, URL index status and sitemap status. Read-only.
 * Data is collected once a day by the `seo-search-console` workflow (Workload Identity Federation) and read from the
 * seo-state branch; nothing here calls Google. Values are Google's own (about two days late), not estimates.
 */
type Row = { clicks: number; impressions: number; ctr: number | null; position: number | null };
type Perf = { range: { from: string; to: string; days: number }; totals: Row; daily: (Row & { date: string })[]; queries: (Row & { query: string })[]; pages: (Row & { page: string })[]; devices: (Row & { device: string })[] };
type Inspect = { url: string; verdict?: string | null; coverageState?: string | null; lastCrawlTime?: string | null; canonicalMatches?: boolean | null; error?: string };
type Sitemap = { path: string; lastSubmitted: string | null; lastDownloaded: string | null; pending: boolean; errors: number; warnings: number; contents: { type: string; submitted: number; indexed: number }[] };
type Data = { generatedAt: string; permission: string; performance: Perf | null; sitemaps: Sitemap[] | null; index: { summary: { inspected: number; failed: number; indexed: number; notIndexed: number; canonicalMismatch: number }; urls: Inspect[] } | null; errors: string[] };
type Resp = { fetchedAt: number; data: Data | null };

const nf = new Intl.NumberFormat("ko-KR");
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
const pos = (v: number | null) => (v === null ? "—" : v.toFixed(1));
const path = (u: string) => { try { const x = new URL(u); return x.pathname + x.search || "/"; } catch { return u; } };
const perfCols = <R extends Row>(key: string, header: string, render: (r: R) => string): Column<R>[] => [
  { key, header, render: (r) => <span title={render(r)}>{render(r)}</span> },
  { key: "clicks", header: "클릭", align: "right", render: (r) => nf.format(r.clicks), sort: (r) => r.clicks },
  { key: "imp", header: "노출", align: "right", render: (r) => nf.format(r.impressions), sort: (r) => r.impressions },
  { key: "ctr", header: "클릭률", align: "right", hideBelow: "md", render: (r) => pct(r.ctr), sort: (r) => r.ctr },
  { key: "pos", header: "순위", align: "right", hideBelow: "md", render: (r) => pos(r.position), sort: (r) => r.position },
];

export function Seo({ ctx }: { ctx: Ctx }) {
  const { data, error, loading, at, reload } = useLoad<Resp>(ctx, "/api/admin/seo");
  const d = data?.data ?? null;
  return (
    <>
      <TrafficTabs ctx={ctx} active="seo" />
      <PageHeader title="검색 노출" description="Google Search Console의 검색 실적, 색인 상태, 사이트맵 상태예요. 하루 한 번 자동으로 모으고, 값은 Google 기준(약 2일 지연)이에요."
        meta={<UpdatedAt at={at} basis={d ? `수집 ${d.generatedAt.slice(0, 16).replace("T", " ")}Z` : "수집 전"} />}
        actions={<Button icon="refresh" loading={loading && !!data} onClick={reload}>새로고침</Button>} />
      {error && !data ? <ErrorState message={error} onRetry={reload} />
        : !data ? <Loading rows={6} />
        : !d ? <EmptyState title="아직 수집한 데이터가 없어요" body="GitHub Actions의 ‘SEO Search Console’ 워크플로가 처음 실행되면 여기에 나와요(매일 04:17 KST, 수동 실행 가능)." />
        : (
          <>
            {d.errors.length > 0 && <Callout tone="warn" title="일부 항목을 수집하지 못했어요">{d.errors.join(" · ")}</Callout>}
            {d.performance ? (
              <>
                <StatGrid>
                  <StatCard label="클릭" value={nf.format(d.performance.totals.clicks)} hint={`${d.performance.range.from} ~ ${d.performance.range.to}`} />
                  <StatCard label="노출" value={nf.format(d.performance.totals.impressions)} />
                  <StatCard label="클릭률" value={pct(d.performance.totals.ctr)} />
                  <StatCard label="평균 순위" value={pos(d.performance.totals.position)} />
                  {d.index && <StatCard label="색인된 URL" value={`${d.index.summary.indexed}/${d.index.summary.inspected}`} hint={d.index.summary.canonicalMismatch ? `대표 URL 불일치 ${d.index.summary.canonicalMismatch}` : undefined} tone={d.index.summary.notIndexed ? "warn" : "ok"} />}
                </StatGrid>
                <Card title="검색어 상위" description="최근 28일, 노출 순">
                  <DataTable<Row & { query: string }> rows={d.performance.queries} rowKey={(r) => r.query} columns={perfCols("q", "검색어", (r) => r.query)} empty="아직 검색어 데이터가 없어요(신규 사이트는 노출이 적어요)." dense />
                </Card>
                <Card title="페이지 상위" description="최근 28일">
                  <DataTable<Row & { page: string }> rows={d.performance.pages} rowKey={(r) => r.page} columns={perfCols("p", "페이지", (r) => path(r.page))} empty="아직 페이지 데이터가 없어요." dense />
                </Card>
              </>
            ) : <Callout tone="warn" title="검색 실적을 가져오지 못했어요" />}
            <Card title="URL 색인 상태" description="사이트맵의 URL을 Google URL 검사로 확인한 결과예요.">
              {d.index ? (
                <DataTable<Inspect> rows={d.index.urls} rowKey={(r) => r.url} dense empty="검사한 URL이 없어요."
                  columns={[
                    { key: "u", header: "URL", render: (r) => <span title={r.url}>{path(r.url)}</span> },
                    { key: "v", header: "상태", render: (r) => r.error ? <Badge tone="danger">검사 실패 {r.error}</Badge> : <Badge tone={r.verdict === "PASS" ? "ok" : "warn"}>{r.coverageState ?? r.verdict ?? "알 수 없음"}</Badge> },
                    { key: "c", header: "대표 URL", hideBelow: "md", render: (r) => r.canonicalMatches === null || r.canonicalMatches === undefined ? "—" : r.canonicalMatches ? "일치" : "불일치" },
                    { key: "t", header: "마지막 수집", hideBelow: "md", render: (r) => r.lastCrawlTime ? r.lastCrawlTime.slice(0, 10) : "—" },
                  ]} />
              ) : <EmptyState title="색인 상태를 가져오지 못했어요" />}
            </Card>
            <Card title="사이트맵" description="Search Console에 제출된 사이트맵 상태예요.">
              {d.sitemaps?.length ? (
                <DataTable<Sitemap> rows={d.sitemaps} rowKey={(r) => r.path} dense
                  columns={[
                    { key: "p", header: "경로", render: (r) => <span title={r.path}>{path(r.path)}</span> },
                    { key: "n", header: "제출·색인", render: (r) => r.contents.length ? r.contents.map((c) => `${c.type} ${c.indexed}/${c.submitted}`).join(", ") : "—" },
                    { key: "e", header: "오류·경고", align: "right", render: (r) => <Badge tone={r.errors ? "danger" : r.warnings ? "warn" : "ok"}>{r.errors}·{r.warnings}</Badge> },
                    { key: "d", header: "마지막 읽음", hideBelow: "md", render: (r) => r.lastDownloaded ? r.lastDownloaded.slice(0, 10) : r.pending ? "대기" : "—" },
                  ]} />
              ) : <EmptyState title={d.sitemaps ? "제출된 사이트맵이 없어요" : "사이트맵 상태를 가져오지 못했어요"} />}
            </Card>
            <p className="ui-muted">같은 내용이 ‘통계 내보내기’의 홍보·성장 구획에도 들어가요. Bing·네이버 수치는 수집하지 않아요.</p>
          </>
        )}
    </>
  );
}
