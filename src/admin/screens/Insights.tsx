import { type Ctx, useLoad } from "../core";
import { Badge, Button, Callout, Card, DataTable, PageHeader, type Column, type Tone } from "../ui/components";
import type { Menu } from "../shell/nav";

/**
 * CF-ANALYTICS-1 (D-1172): 분석 종합 — every analytics source in one place with what it measures, how it counts, when it was
 * collected and how far to trust it. Each source keeps its own number; nothing here adds or compares different visit
 * measures (a Cloudflare visit, a Search Console click, a client-reported visit and a server-counted match are not the
 * same thing). A source that does not exist or is off is listed as such, never filled with an estimate. No new request
 * path: it reads the same read-only endpoints as the detail screens.
 */
type Overview = { activity?: { since: string | null; days: { day: string; dau: number }[] }; matches?: { total: number }; generatedAt?: number };
type PlayReply = { status: "off" | "failed" | "ok"; generatedAt?: number };
type SeoReply = { data: { generatedAt: string; performance: null | { range: { from: string; to: string; days: number }; totals: { clicks: number; impressions: number } } } | null };
type WebReply = { data: { generatedAt: string; rum: null | { range: { from: string; to: string; days: number }; totals: { pageviews: number; visits: number; sampleInterval: number | null } }; http: null | { range: { from: string; to: string; days: number }; totals: { requests: number; sampleInterval: number | null } } } | null };

type Row = { id: string; source: string; measures: string; value: string; basis: string; collected: string; trust: { label: string; tone: Tone }; detail?: Menu; state: "ok" | "off" | "missing" | "failed" };
const nf = new Intl.NumberFormat("ko-KR");
const stamp = (iso?: string | null) => (iso ? `${iso.slice(0, 16).replace("T", " ")}Z` : "—");
const range = (r?: { from: string; to: string; days: number }) => (r ? `${r.from} ~ ${r.to} (${r.days}일)` : "");
const est = (si: number | null | undefined) => (si && si > 1 ? " · 샘플링 추정" : "");

export function buildRows(o: Overview | null, p: PlayReply | null, s: SeoReply | null, w: WebReply | null): Row[] {
  const web = w?.data ?? null, seo = s?.data ?? null;
  const dau = o?.activity?.days.at(-1);
  return [
    { id: "cf-rum", source: "Cloudflare 웹 분석", measures: "방문·페이지 조회·유입·웹 성능", state: web?.rum ? "ok" : "missing",
      value: web?.rum ? `조회 ${nf.format(web.rum.totals.pageviews)} · 방문 ${nf.format(web.rum.totals.visits)}` : "수집 전", basis: web?.rum ? `UTC 완료일 ${range(web.rum.range)}${est(web.rum.totals.sampleInterval)}` : "토큰 설정 후 매일 수집",
      collected: stamp(web?.generatedAt), trust: { label: "보통(추정)", tone: "neutral" }, detail: "web" },
    { id: "cf-http", source: "Cloudflare HTTP 분석", measures: "요청·전송량·응답 코드·캐시", state: web?.http ? "ok" : "missing",
      value: web?.http ? `요청 ${nf.format(web.http.totals.requests)}` : "수집 전", basis: web?.http ? `UTC 완료일 ${range(web.http.range)}${est(web.http.totals.sampleInterval)}` : "토큰 설정 후 매일 수집",
      collected: stamp(web?.generatedAt), trust: { label: "보통(추정)", tone: "neutral" }, detail: "web" },
    { id: "gsc", source: "Google Search Console", measures: "검색 노출·클릭·색인", state: seo?.performance ? "ok" : "missing",
      value: seo?.performance ? `클릭 ${nf.format(seo.performance.totals.clicks)} · 노출 ${nf.format(seo.performance.totals.impressions)}` : "수집 전", basis: seo?.performance ? `${range(seo.performance.range)} · 약 2일 지연` : "매일 수집",
      collected: stamp(seo?.generatedAt), trust: { label: "높음(Google 값)", tone: "ok" }, detail: "seo" },
    { id: "bing", source: "Bing 웹마스터", measures: "검색 노출·클릭", state: "missing", value: "수집하지 않음", basis: "읽기 전용 OAuth·공식 API 연동 검토 중", collected: "—", trust: { label: "해당 없음", tone: "neutral" } },
    { id: "naver", source: "네이버 서치어드바이저", measures: "검색 노출·클릭", state: "missing", value: "수집하지 않음", basis: "공개 성과 API가 확인되지 않아 자동 수집 안 함(수동 가져오기 검토)", collected: "—", trust: { label: "해당 없음", tone: "neutral" } },
    { id: "play", source: "자체 이용 통계(PLAY_STATS)", measures: "기기 보고 방문·화면·경기 시작/완료·기능 이용", state: p?.status === "ok" ? "ok" : p?.status === "failed" ? "failed" : "off",
      value: p?.status === "ok" ? "수집 중" : p?.status === "failed" ? "조회 실패" : "꺼짐", basis: "기기 보고(합계만, 개별 행동 없음) · KST 일 · 운영자·자동화 기기 제외", collected: p?.generatedAt ? stamp(new Date(p.generatedAt).toISOString()) : "—",
      trust: { label: p?.status === "ok" ? "참고(기기 보고 표본)" : "해당 없음", tone: "neutral" }, detail: "behavior" },
    { id: "server", source: "서버 통계(회원·경기·매칭)", measures: "활동 회원·종료 경기·매칭", state: o ? "ok" : "failed",
      value: o ? `${dau ? `활동 회원 ${nf.format(dau.dau)}(${dau.day}) · ` : ""}종료 경기 ${nf.format(o.matches?.total ?? 0)}` : "조회 실패", basis: "서버가 직접 센 값 · KST 일 · 최근 30일", collected: o?.generatedAt ? stamp(new Date(o.generatedAt).toISOString()) : "—",
      trust: { label: "높음(서버 집계)", tone: "ok" }, detail: "dashboard" },
    { id: "economy", source: "경제·상품", measures: "코인·보석 발행/소비, 상품 구매·뽑기", state: "ok", value: "상세 화면에서 확인", basis: "서버 원장·카운터 · KST 일", collected: "화면별", trust: { label: "높음(서버 집계)", tone: "ok" }, detail: "economy" },
  ];
}

const STATE: Record<Row["state"], [string, Tone]> = { ok: ["수집됨", "ok"], off: ["꺼짐", "neutral"], missing: ["없음", "warn"], failed: ["실패", "danger"] };

export function Insights({ ctx }: { ctx: Ctx }) {
  const o = useLoad<Overview>(ctx, "/api/admin/overview?days=30");
  const p = useLoad<PlayReply>(ctx, "/api/admin/stats/play?days=30");
  const s = useLoad<SeoReply>(ctx, "/api/admin/seo");
  const w = useLoad<WebReply>(ctx, "/api/admin/web-analytics");
  const reload = () => { o.reload(); p.reload(); s.reload(); w.reload(); };
  const loading = o.loading || p.loading || s.loading || w.loading;
  const rows = buildRows(o.data, p.data, s.data, w.data);
  const cols: Column<Row>[] = [
    { key: "s", header: "출처", render: (r) => <><strong>{r.source}</strong><div className="ui-muted">{r.measures}</div></> },
    { key: "v", header: "핵심 수치", render: (r) => r.value },
    { key: "b", header: "집계 기준", hideBelow: "md", render: (r) => r.basis },
    { key: "c", header: "수집 시각", hideBelow: "md", render: (r) => r.collected },
    { key: "st", header: "상태", render: (r) => <Badge tone={STATE[r.state][1]}>{STATE[r.state][0]}</Badge> },
    { key: "t", header: "신뢰", hideBelow: "md", render: (r) => <Badge tone={r.trust.tone}>{r.trust.label}</Badge> },
    { key: "d", header: "", align: "right", render: (r) => (r.detail && ctx.can(r.detail) ? <Button size="sm" onClick={() => ctx.go(r.detail!)}>상세</Button> : null) },
  ];
  return (
    <>
      <PageHeader title="데이터 출처·수집 상태" description="분석에 쓰는 모든 출처를 한곳에서 봐요. 출처마다 세는 대상이 달라서 숫자를 합치거나 서로 비교하지 않아요."
        actions={<Button icon="refresh" loading={loading} onClick={reload}>새로고침</Button>} />
      <Callout tone="info" title="방문 수는 출처마다 뜻이 달라요">
        Cloudflare 방문(다른 사이트·직접 진입 조회), Search Console 클릭, 기기 보고 방문, 회원 활동 수는 서로 다른 단위예요. 사람 수와도 같지 않고, 운영자·테스트·지인 방문이 섞인 출처(Cloudflare)는 외부 이용자 수로 읽지 않아요.
      </Callout>
      <Card title="출처별 현황" description="값이 없는 출처는 비어 있는 그대로 표시해요(가짜 수치·추정 없음).">
        <DataTable<Row> rows={rows} rowKey={(r) => r.id} columns={cols} dense empty="" />
      </Card>
      <Card title="이 화면으로 알 수 있는 것과 없는 것">
        <ul className="ui-muted">
          <li>알 수 있어요: 어느 출처가 켜져 있고 언제 마지막으로 모았는지, 각 출처의 대표 수치와 집계 기준.</li>
          <li>알 수 없어요: 외부 신규 이용자 수, 사람 수·세션 수(Cloudflare), 진입 페이지·UTM(Cloudflare), 비회원 개별 행동(수집하지 않음), Bing·네이버 수치.</li>
          <li>유입·전환·리텐션은 자체 이용 통계가 켜진 뒤 표본 기준으로만 볼 수 있어요.</li>
        </ul>
      </Card>
    </>
  );
}
