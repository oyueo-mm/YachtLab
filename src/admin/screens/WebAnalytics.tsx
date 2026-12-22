import { TrafficTabs } from "./TrafficTabs";
import { useMemo, useState } from "react";
import { type Ctx, useLoad } from "../core";
import { BarList, Heatmap, TimeChart, type Cat } from "../ui/charts";
import { Badge, Button, Callout, Card, DataTable, EmptyState, ErrorState, Loading, PageHeader, StatCard, StatGrid, Tabs, UpdatedAt, type Column } from "../ui/components";

/**
 * CF-ANALYTICS-1 (D-1170~): Cloudflare Web Analytics (visits, page views, Core Web Vitals) and zone HTTP analytics
 * (requests, status, cache, bytes). Read-only. The `Cloudflare Analytics` workflow collects once a day through the
 * official GraphQL Analytics API and saves the snapshot to private storage; nothing here calls Cloudflare.
 * Values are Cloudflare's own sampled estimates (UTC days). Anything the API does not provide is shown as unavailable.
 */
type Counted = { key: string; count: number; visits: number | null; bytes: number | null; sampleInterval: number | null };
type Quantiles = { events: number; sampleInterval: number | null; quantiles: Record<string, number | null> };
type Rum = {
  range: { from: string; to: string; days: number; timezone: string };
  hourlyRange: { from: string; to: string; days: number } | null;
  totals: { pageviews: number; visits: number; sampleInterval: number | null };
  daily: { date: string; pageviews: number; visits: number | null; sampleInterval: number | null }[];
  hourly: { hour: string; pageviews: number }[] | null;
  /** Last 48 hours up to the collection time; the hour in `partialHour` is still running. Absent in older snapshots. */
  live?: { from: string; to: string; partialHour: string; hours: { hour: string; pageviews: number; visits: number | null }[]; totals: { pageviews: number; visits: number } } | null;
  referers: Counted[] | null; paths: Counted[] | null; countries: Counted[] | null; devices: Counted[] | null; browsers: Counted[] | null; os: Counted[] | null;
  vitals: Quantiles | null; performance: Quantiles | null;
};
type Http = {
  range: { from: string; to: string; days: number; timezone: string };
  totals: { requests: number; bytes: number; sampleInterval: number | null; status2xx: number | null; status3xx: number | null; status4xx: number | null; status5xx: number | null; cacheHitRatio: number | null };
  daily: { date: string; requests: number; bytes: number | null; sampleInterval: number | null }[];
  status: Counted[] | null; cache: Counted[] | null; source: Counted[] | null; hosts: Counted[] | null; paths: Counted[] | null; countries: Counted[] | null; devices: Counted[] | null; errorPaths: Counted[] | null; campaigns?: Counted[] | null; goLinks?: Counted[] | null;
  bots: { supported: { field: string; rows: Counted[] }[]; unsupported: { field: string; reason: string }[]; note?: string } | null;
};
type Data = { generatedAt: string; host: string; notes: string[]; rum: Rum | null; http: Http | null; errors: string[]; history?: { rum: Rum["daily"]; http: Http["daily"] } };
type Resp = { fetchedAt: number; data: Data | null };
type Tab = "visits" | "http" | "perf" | "about";

const nf = new Intl.NumberFormat("ko-KR");
const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${(b / 1e6).toFixed(1)} MB`);
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
const DOW = ["월", "화", "수", "목", "금", "토", "일"];
const cats = (rows: Counted[] | null | undefined): Cat[] | null => (rows ? rows.map((r) => ({ label: r.key || "(없음)", value: r.count })) : null);

const STALE_HOURS = 30;
/** Hours since the snapshot was written; null when the time cannot be read. */
export function snapshotAgeHours(generatedAt: string, now: number): number | null {
  const t = Date.parse(generatedAt);
  return Number.isFinite(t) ? Math.max(0, (now - t) / 3_600_000) : null;
}
/** "2026-12-15T09:00:00Z" → "12-15 18시" (KST). */
export function kstHourLabel(utcHour: string): string {
  const t = Date.parse(utcHour);
  if (!Number.isFinite(t)) return utcHour;
  const k = new Date(t + 9 * 3_600_000).toISOString();
  return `${k.slice(5, 10)} ${k.slice(11, 13)}시`;
}

/** UTC hour → KST day-of-week (월=0) × hour matrix. */
export function kstHeat(hourly: { hour: string; pageviews: number }[]): number[][] {
  const grid = DOW.map(() => Array.from({ length: 24 }, () => 0));
  for (const h of hourly) {
    const t = Date.parse(h.hour);
    if (!Number.isFinite(t)) continue;
    const k = new Date(t + 9 * 3_600_000);
    grid[(k.getUTCDay() + 6) % 7]![k.getUTCHours()]! += h.pageviews;
  }
  return grid;
}

/** Quantile field names differ by dataset; show what the API returned, grouped by metric. */
export function groupQuantiles(q: Record<string, number | null>): { metric: string; p50: number | null; p75: number | null; p90: number | null }[] {
  const m = new Map<string, { metric: string; p50: number | null; p75: number | null; p90: number | null }>();
  for (const [name, v] of Object.entries(q)) {
    const mt = /^(.*?)P(50|75|90)$/.exec(name);
    if (!mt) continue;
    const row = m.get(mt[1]!) ?? { metric: mt[1]!, p50: null, p75: null, p90: null };
    row[`p${mt[2]}` as "p50" | "p75" | "p90"] = v;
    m.set(mt[1]!, row);
  }
  return [...m.values()];
}
const isScore = (metric: string) => /cls|layoutshift/i.test(metric);
const fmtQ = (metric: string, v: number | null) => (v === null ? "—" : isScore(metric) ? v.toFixed(3) : `${nf.format(Math.round(v))} ms`);

const countedCols = (header: string, withVisits: boolean): Column<Counted>[] => [
  { key: "k", header, render: (r) => <span title={r.key}>{r.key || "(없음)"}</span> },
  { key: "c", header: "조회·요청", align: "right", render: (r) => nf.format(r.count), sort: (r) => r.count },
  ...(withVisits ? [{ key: "v", header: "방문", align: "right" as const, hideBelow: "md" as const, render: (r: Counted) => (r.visits === null ? "—" : nf.format(r.visits)), sort: (r: Counted) => r.visits }] : []),
];

export function WebAnalytics({ ctx }: { ctx: Ctx }) {
  const { data, error, loading, at, reload } = useLoad<Resp>(ctx, "/api/admin/web-analytics");
  const [tab, setTab] = useState<Tab>("visits");
  const d = data?.data ?? null;
  const heat = useMemo(() => (d?.rum?.hourly ? kstHeat(d.rum.hourly) : null), [d]);
  return (
    <>
      <TrafficTabs ctx={ctx} active="web" />
      <PageHeader title="웹 통계" description="Cloudflare가 집계한 방문·페이지 조회·웹 성능과 HTTP 요청이에요. 자동으로 여러 번 모으고, 값은 샘플링 추정이에요. 일별 값은 UTC 기준 완료된 날만, 최근 48시간은 진행 중인 시간까지 나와요."
        meta={<UpdatedAt at={at} basis={d ? `수집 ${d.generatedAt.slice(0, 16).replace("T", " ")}Z` : "수집 전"} />}
        actions={<Button icon="refresh" loading={loading && !!data} onClick={reload}>새로고침</Button>} />
      {error && !data ? <ErrorState message={error} onRetry={reload} />
        : !data ? <Loading rows={6} />
        : !d ? <EmptyState title="아직 수집한 데이터가 없어요" body="Cloudflare API 토큰을 설정하면 ‘Cloudflare Analytics’ 워크플로가 3시간마다 모아서 여기에 보여줘요(수동 실행 가능)." />
        : (
          <>
            <Callout tone="warn" title="이 숫자는 순수 외부 이용자 수가 아니에요">
              운영자 본인·개발 테스트·자동 검사·지인 방문이 섞여 있고 Cloudflare 집계로는 나눌 수 없어요. 방문 수는 사람 수가 아니며 회원·자체 통계와 합치지 않아요.
            </Callout>
            {(() => { const age = snapshotAgeHours(d.generatedAt, at ?? Date.now()); return age !== null && age > STALE_HOURS
              ? <Callout tone="warn" title="수집이 오래 멈춰 있어요">마지막 수집이 약 {Math.floor(age)}시간 전이에요. ‘Cloudflare Analytics’ 워크플로 실행 기록을 확인해야 해요.</Callout> : null; })()}
            {d.errors.length > 0 && <Callout tone="warn" title="일부 항목을 수집하지 못했어요">{d.errors.join(" · ")}</Callout>}
            <Tabs<Tab> value={tab} onChange={setTab} label="웹 통계 구분" tabs={[{ value: "visits", label: "방문·유입" }, { value: "http", label: "HTTP 요청" }, { value: "perf", label: "웹 성능" }, { value: "about", label: "집계 기준" }]} />
            {tab === "visits" && <Visits rum={d.rum} history={d.history?.rum} heat={heat} />}
            {tab === "http" && <HttpTab http={d.http} history={d.history?.http} />}
            {tab === "perf" && <Perf rum={d.rum} />}
            {tab === "about" && <About d={d} />}
          </>
        )}
    </>
  );
}

function LiveHours({ live }: { live: NonNullable<Rum["live"]> }) {
  return (
    <>
      <StatGrid>
        <StatCard label="최근 48시간 페이지 조회" value={nf.format(live.totals.pageviews)} hint={`${kstHourLabel(live.from)} ~ 수집 시각(KST)`} />
        <StatCard label="최근 48시간 방문" value={nf.format(live.totals.visits)} />
      </StatGrid>
      <TimeChart title="최근 48시간 시간별 페이지 조회" subtitle={`KST · ${kstHourLabel(live.partialHour)}시는 진행 중이라 값이 더 늘 수 있어요`} unit="회" kind="bar"
        series={[{ id: "live", name: "페이지 조회", points: live.hours.map((h) => ({ key: kstHourLabel(h.hour) + (h.hour === live.partialHour ? "(진행 중)" : ""), value: h.pageviews, state: "ok" as const })) }]} csvName="cloudflare-최근48시간" />
    </>
  );
}

function Visits({ rum, history, heat }: { rum: Rum | null; history?: Rum["daily"]; heat: number[][] | null }) {
  if (!rum) return <EmptyState title="Web Analytics를 가져오지 못했어요" body="수집 오류는 위 안내에서 확인해요." />;
  const series = (history && history.length > rum.daily.length ? history : rum.daily);
  const si = rum.totals.sampleInterval;
  return (
    <>
      <StatGrid>
        <StatCard label="페이지 조회" value={nf.format(rum.totals.pageviews)} hint={`${rum.range.from} ~ ${rum.range.to}`} />
        <StatCard label="방문" value={nf.format(rum.totals.visits)} help="다른 사이트나 직접 진입으로 시작한 페이지 조회예요. 사람 수가 아니에요." />
        <StatCard label="샘플링 간격(평균)" value={si === null ? "—" : String(si)} hint={si && si > 1 ? "추정치" : "전수"} />
      </StatGrid>
      {rum.live && rum.live.hours.length > 0 && <LiveHours live={rum.live} />}
      <TimeChart title="일별 페이지 조회·방문" subtitle={`UTC 일 기준${history && history.length > rum.daily.length ? ` · 누적 ${history.length}일` : ""}`} unit="회" kind="line"
        series={[{ id: "pv", name: "페이지 조회", points: series.map((r) => ({ key: r.date, value: r.pageviews, state: "ok" as const })) }, { id: "v", name: "방문", slot: 1, points: series.map((r) => ({ key: r.date, value: r.visits, state: r.visits === null ? "none" as const : "ok" as const })) }]} csvName="cloudflare-일별-방문" />
      {heat
        ? <Heatmap title="요일·시간대별 페이지 조회" subtitle={`KST, 최근 ${rum.hourlyRange?.days ?? 0}일(${rum.hourlyRange?.from ?? ""} ~ ${rum.hourlyRange?.to ?? ""})`} rows={DOW} cols={Array.from({ length: 24 }, (_, h) => String(h))} values={heat} unit="회" csvName="cloudflare-요일시간대" />
        : <EmptyState title="시간대별 데이터를 가져오지 못했어요" compact />}
      <BarList title="유입 참조 도메인" subtitle="다른 사이트에서 넘어온 조회(직접 진입은 비어 있음). UTM은 Cloudflare가 저장하지 않아 볼 수 없어요." items={cats(rum.referers)} unit="회" state={rum.referers ? undefined : "error"} csvName="cloudflare-참조" />
      <Card title="페이지" description="조회가 많은 경로(식별자처럼 보이는 부분은 :id로 묶음). 진입 페이지만 따로 구분하는 값은 제공되지 않아요.">
        <DataTable<Counted> rows={rum.paths ?? []} rowKey={(r) => r.key} columns={countedCols("경로", true)} empty="경로 데이터가 없어요." dense />
      </Card>
      <BarList title="국가" items={cats(rum.countries)} unit="회" limit={10} state={rum.countries ? undefined : "error"} csvName="cloudflare-국가" />
      <BarList title="기기" items={cats(rum.devices)} unit="회" state={rum.devices ? undefined : "error"} csvName="cloudflare-기기" />
      <BarList title="브라우저" items={cats(rum.browsers)} unit="회" state={rum.browsers ? undefined : "error"} csvName="cloudflare-브라우저" />
      <BarList title="운영체제" items={cats(rum.os)} unit="회" state={rum.os ? undefined : "error"} csvName="cloudflare-os" />
    </>
  );
}

function HttpTab({ http, history }: { http: Http | null; history?: Http["daily"] }) {
  if (!http) return <EmptyState title="HTTP 분석을 가져오지 못했어요" body="수집 오류는 위 안내에서 확인해요." />;
  const series = (history && history.length > http.daily.length ? history : http.daily);
  const t = http.totals;
  return (
    <>
      <StatGrid>
        <StatCard label="HTTP 요청" value={nf.format(t.requests)} hint={`${http.range.from} ~ ${http.range.to}`} />
        <StatCard label="전송량" value={mb(t.bytes)} />
        <StatCard label="캐시 적중" value={pct(t.cacheHitRatio)} help="캐시 상태 중 hit·stale·revalidated·updating의 비율(캐시 불가 요청 포함 분모)." />
        <StatCard label="5xx 서버 오류" value={t.status5xx === null ? "—" : nf.format(t.status5xx)} tone={t.status5xx ? "warn" : "ok"} hint={t.status4xx === null ? undefined : `4xx ${nf.format(t.status4xx)}`} />
      </StatGrid>
      <TimeChart title="일별 요청" subtitle="UTC 일 기준" unit="건" kind="bar" series={[{ id: "r", name: "요청", points: series.map((r) => ({ key: r.date, value: r.requests, state: "ok" as const })) }]} csvName="cloudflare-일별-요청" />
      <BarList title="응답 코드" items={cats(http.status)} unit="건" state={http.status ? undefined : "error"} csvName="cloudflare-응답코드" />
      <BarList title="캐시 상태" items={cats(http.cache)} unit="건" state={http.cache ? undefined : "error"} csvName="cloudflare-캐시" />
      <BarList title="요청 출처" subtitle="eyeball은 사용자 브라우저 쪽 요청이에요." items={cats(http.source)} unit="건" state={http.source ? undefined : "error"} csvName="cloudflare-출처" />
      <BarList title="호스트" items={cats(http.hosts)} unit="건" state={http.hosts ? undefined : "error"} csvName="cloudflare-호스트" />
      <Card title="요청 경로" description="상위 25개. 식별자처럼 보이는 부분은 :id로 묶고 쿼리 문자열은 저장하지 않아요.">
        <DataTable<Counted> rows={http.paths ?? []} rowKey={(r) => r.key} columns={countedCols("경로", false)} empty="경로 데이터가 없어요." dense />
      </Card>
      <Card title="캠페인 유입(채널별)" description="링크의 출처·매체·캠페인·소재 코드(미리 정한 목록만, 그 밖의 값은 other)별 요청 수예요. 방문자 단위 정보가 아니고, 한 방문이 요청을 여러 번 만들 수 있어 방문 수의 상한에 가까워요.">
        <DataTable<Counted> rows={http.campaigns ?? []} rowKey={(r) => r.key} columns={countedCols("출처 | 매체 | 캠페인 | 소재", false)} empty={http.campaigns ? "캠페인 링크로 들어온 요청이 아직 없어요." : "수집하지 못했어요(다음 수집 때 다시 시도해요)."} dense />
      </Card>
      <Card title="짧은 링크 유입(채널·소재별)" description="/go/채널/소재 경로로 들어온 요청 수예요. 등록된 채널 이름과 소재 코드만 집계하고, 방문 수의 상한에 가까워요.">
        <DataTable<Counted> rows={http.goLinks ?? []} rowKey={(r) => r.key} columns={countedCols("채널 | 소재", false)} empty={http.goLinks ? "짧은 링크로 들어온 요청이 아직 없어요." : "수집하지 못했어요(다음 수집 때 다시 시도해요)."} dense />
      </Card>
      <Card title="서버 오류(5xx) 경로">
        <DataTable<Counted> rows={http.errorPaths ?? []} rowKey={(r) => r.key} columns={countedCols("경로", false)} empty="5xx 응답이 없어요." dense />
      </Card>
      <Card title="봇·자동화 요청" description="Cloudflare 요금제가 제공하는 봇 항목만 표시해요. 제공되지 않으면 추정하지 않아요.">
        {http.bots && http.bots.supported.length > 0
          ? http.bots.supported.map((s) => <BarList key={s.field} title={s.field} items={cats(s.rows)} unit="건" />)
          : <EmptyState compact title="봇 구분 값을 제공하지 않아요" body={http.bots ? `Free 요금제에서는 접근할 수 없는 항목이에요${http.bots.unsupported.length ? `(${http.bots.unsupported.map((u) => `${u.field}: ${u.reason}`).join(", ")})` : ""}.` : "수집하지 못했어요."} />}
      </Card>
    </>
  );
}

function QuantileTable({ q, title }: { q: Quantiles | null; title: string }) {
  if (!q) return <Card title={title}><EmptyState compact title="이 항목은 수집하지 못했어요" /></Card>;
  const rows = groupQuantiles(q.quantiles);
  return (
    <Card title={title} description={`이벤트 ${nf.format(q.events)}건${q.sampleInterval && q.sampleInterval > 1 ? ` · 샘플링 간격 ${q.sampleInterval}` : ""}`}>
      <DataTable<(typeof rows)[number]> rows={rows} rowKey={(r) => r.metric} dense empty="값이 없어요."
        columns={[
          { key: "m", header: "지표", render: (r) => r.metric },
          { key: "50", header: "p50", align: "right", render: (r) => fmtQ(r.metric, r.p50) },
          { key: "75", header: "p75", align: "right", render: (r) => fmtQ(r.metric, r.p75) },
          { key: "90", header: "p90", align: "right", hideBelow: "md", render: (r) => fmtQ(r.metric, r.p90) },
        ]} />
    </Card>
  );
}

function Perf({ rum }: { rum: Rum | null }) {
  if (!rum) return <EmptyState title="Web Analytics를 가져오지 못했어요" />;
  return (
    <>
      <QuantileTable q={rum.vitals} title="Core Web Vitals (LCP·INP·CLS)" />
      <QuantileTable q={rum.performance} title="페이지 로딩 성능" />
      <p className="ui-muted">CLS는 Chromium 계열 브라우저만 보고해요. 값의 단위는 Cloudflare가 보고한 그대로예요(ms, CLS는 점수).</p>
    </>
  );
}

function About({ d }: { d: Data }) {
  const rows: { src: string; basis: string; range: string; level: string }[] = [
    { src: "Web Analytics(방문·조회·성능)", basis: "Cloudflare 샘플링 추정, 광고 차단기는 집계 제외", range: d.rum ? `${d.rum.range.from} ~ ${d.rum.range.to} UTC` : "수집 못 함", level: "보통(추정)" },
    { src: "HTTP 분석(요청·전송량·응답·캐시)", basis: "Cloudflare 엣지 요청, 샘플링 추정", range: d.http ? `${d.http.range.from} ~ ${d.http.range.to} UTC` : "수집 못 함", level: "보통(추정)" },
  ];
  return (
    <>
      <Card title="데이터 출처" description="서로 다른 방문 지표는 합산하지 않아요.">
        <DataTable<(typeof rows)[number]> rows={rows} rowKey={(r) => r.src} dense empty=""
          columns={[{ key: "s", header: "출처", render: (r) => r.src }, { key: "b", header: "집계 기준", render: (r) => r.basis }, { key: "r", header: "범위", hideBelow: "md", render: (r) => r.range }, { key: "l", header: "신뢰", hideBelow: "md", render: (r) => <Badge tone="neutral">{r.level}</Badge> }]} />
      </Card>
      <Card title="내 기기·테스트 방문 제외" description="자체 이용 통계(PLAY_STATS)에만 적용돼요. Cloudflare 숫자에서는 뺄 수 없어요.">
        <ul className="ui-muted">
          <li>내 기기마다 한 번 <code>https://yachtdicelab.app/?traffic=internal</code> 을 열면 그 브라우저는 이용 통계를 보내지 않아요(로그인 불필요). 되돌릴 때는 <code>?traffic=public</code>.</li>
          <li>Playwright·헤드리스 CI처럼 자동화 브라우저가 스스로 알리는 표시(<code>navigator.webdriver</code>)도 보내지 않아요. 기기 지문이나 IP는 쓰지 않아요.</li>
          <li>관리자 콘솔과 테스트 연구실 화면은 처음부터 집계에서 빠져 있어요.</li>
          <li>지인 홍보와 일반 홍보는 링크의 UTM 채널·캠페인 코드로 나눠요(캠페인 등록부 참고).</li>
        </ul>
      </Card>
      <Card title="알아둘 점">
        <ul className="ui-muted">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      </Card>
    </>
  );
}
