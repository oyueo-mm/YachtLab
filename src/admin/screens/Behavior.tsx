import { useMemo, useState } from "react";
import { type Ctx, useLoad } from "../core";
import { BarList, TimeChart, type Cat as ChartCat } from "../ui/charts";
import { Button, Callout, Card, DataTable, EmptyState, ErrorState, Loading, PageHeader, PeriodPicker, Segmented, StatCard, StatGrid, Tabs, UpdatedAt } from "../ui/components";
import { pct } from "../ui/format";
import { periodQuery, usePeriod } from "../ui/period";
import { useAudience } from "./audience";
import { buildModel, type Cat, type Model, type StatRow, type Who } from "./behavior-model";

/**
 * CF-ANALYTICS-1 (D-1173): 이용 행동 — what the client-reported PLAY_STATS counters say about visits, sessions, screen moves,
 * games, tutorial, features and acquisition. The collection is off by default and, when on, covers only devices that
 * report (a 동의 표본, not all players). There are no per-visitor records, so unique browsers, people and true D1/D7/D30
 * cohorts are not shown; return visits are shown by how long after the first visit they happened. Nothing is filled in
 * for a metric that has no counter.
 */
type Reply = { status: "off" | "failed" | "ok"; message?: string; rows?: StatRow[]; keptFrom?: string | null; clamped?: boolean; generatedAt?: number; from?: string; to?: string };
type Tab = "visits" | "screens" | "games" | "tutorial" | "acq";
const nf = new Intl.NumberFormat("ko-KR");
const WHO_OPTIONS: { value: Who; label: string }[] = [{ value: "all", label: "전체" }, { value: "member", label: "로그인" }, { value: "guest", label: "비로그인" }];
const toBars = (c: Cat[]): ChartCat[] => c.map((x) => ({ label: x.label, value: x.value }));
const MODE: Record<string, string> = { solo: "혼자", ai: "AI 대전", local: "로컬", quick: "빠른 대전", friend: "친구 대전", "online-multi": "온라인 다인전", "online-ai": "온라인 AI", spectate: "관전", daily: "오늘의 요트" };

export function Behavior({ ctx }: { ctx: Ctx }) {
  const [period, setPeriod] = usePeriod();
  const [who, setWho] = useAudience();
  const [tab, setTab] = useState<Tab>("visits");
  const { data, error, loading, at, reload } = useLoad<Reply>(ctx, `/api/admin/stats/play?${periodQuery(period)}`);
  const model = useMemo(() => (data?.status === "ok" ? buildModel(data.rows ?? [], who) : null), [data, who]);
  return (
    <>
      <PageHeader title="이용 행동" description="기기가 보고한 합계로 본 방문·세션·화면 이동·게임·튜토리얼·유입이에요. 이용 통계를 켠 기기만 포함된 표본이고, 개인별 기록은 없어요."
        meta={<UpdatedAt at={at} basis={data?.status === "ok" ? "기기 보고(KST 일)" : undefined} />}
        actions={<><PeriodPicker value={period} onChange={setPeriod} /><Button icon="refresh" loading={loading && !!data} onClick={reload}>새로고침</Button></>} />
      {error && !data ? <ErrorState message={error} onRetry={reload} />
        : !data ? <Loading rows={6} />
        : data.status === "off" ? <EmptyState title="이용 통계 수집이 꺼져 있어요" body="기기 보고 이용 통계(PLAY_STATS)는 처리방침 공개와 동의 방식이 정해진 뒤에 켜져요. 켜지기 전에는 이 화면에 숫자가 없어요. Cloudflare 방문 통계는 ‘웹 통계’에서 볼 수 있어요." />
        : data.status === "failed" || !model ? <ErrorState message="이용 통계를 읽지 못했어요" onRetry={reload} />
        : (
          <>
            <Callout tone="info" title="동의한 기기만 센 표본이에요">
              전체 이용자가 아니라 이용 통계를 켠 기기의 합계예요. 같은 사람이 여러 기기에서 오거나 하루에 여러 번 와도 ‘방문’은 기기·날짜마다 1이고, 사람 수·고유 브라우저 수는 알 수 없어요. 운영자·테스트 기기와 자동화 브라우저는 보내지 않아요.
              {data.keptFrom ? ` 보관은 ${data.keptFrom}부터(최대 90일).` : ""}{data.clamped ? " 조회 기간이 길어 최근 92일만 보여요." : ""}
            </Callout>
            <Segmented<Who> value={who} onChange={setWho} options={WHO_OPTIONS} label="회원·비회원" />
            <Tabs<Tab> value={tab} onChange={setTab} label="이용 행동 구분" tabs={[{ value: "visits", label: "방문·재방문" }, { value: "screens", label: "화면·이동" }, { value: "games", label: "게임 이용" }, { value: "tutorial", label: "튜토리얼·기능" }, { value: "acq", label: "유입·전환" }]} />
            {tab === "visits" && <Visits m={model} who={who} />}
            {tab === "screens" && <Screens m={model} />}
            {tab === "games" && <Games m={model} />}
            {tab === "tutorial" && <Tutorial m={model} />}
            {tab === "acq" && <Acquisition m={model} />}
          </>
        )}
    </>
  );
}

function Visits({ m, who }: { m: Model; who: Who }) {
  return (
    <>
      <StatGrid>
        <StatCard label="방문(기기·날짜)" value={nf.format(m.visits)} />
        <StatCard label="신규" value={nf.format(m.newVisits)} />
        <StatCard label="재방문" value={nf.format(m.returnVisits)} />
        <StatCard label="한 화면만 보고 종료" value={pct(m.bounceRate)} help="세션 중 화면이 1개뿐인 비율. 세션 수가 없으면 —." hint={`세션 ${nf.format(m.sessions)}`} />
      </StatGrid>
      <TimeChart title="일별 방문" subtitle={who === "all" ? "KST, 회원·비회원 합" : who === "member" ? "회원" : "비회원"} unit="회" kind="bar" series={[{ id: "v", name: "방문", points: m.visitDaily.map((d) => ({ key: d.day, value: d.value, state: "ok" as const })) }]} csvName="이용행동-일별방문" />
      <BarList title="첫 방문 뒤 몇 일 만에 돌아왔나" subtitle="재방문 기록만, 첫 방문일 기준. 같은 사람의 추적이 아니라 기기가 스스로 센 값이에요. D1·D7·D30 코호트 잔존율은 개인 기록이 없어 계산하지 않아요." items={toBars(m.returnAge)} unit="회" sort={false} csvName="이용행동-재방문시점" />
      <BarList title="세션 길이" items={toBars(m.sessionDur)} unit="세션" sort={false} csvName="이용행동-세션길이" />
      <BarList title="세션당 본 화면 수" items={toBars(m.sessionPages)} unit="세션" sort={false} csvName="이용행동-세션화면수" />
      <BarList title="기기" items={toBars(m.visitDevice)} unit="회" csvName="이용행동-기기" />
      <BarList title="언어" items={toBars(m.visitLang)} unit="회" csvName="이용행동-언어" />
      <BarList title="국가(서버가 접속 국가로 기록)" items={toBars(m.countries)} unit="회" limit={10} csvName="이용행동-국가" />
    </>
  );
}

function Screens({ m }: { m: Model }) {
  return (
    <>
      <BarList title="진입 화면" subtitle="세션의 첫 화면(회원·비회원 구분 없음)" items={toBars(m.entry)} unit="세션" csvName="이용행동-진입" />
      <BarList title="종료 화면" subtitle="세션의 마지막 화면(회원·비회원 구분 없음)" items={toBars(m.exit)} unit="세션" csvName="이용행동-종료" />
      <BarList title="화면별 조회" items={toBars(m.screenViews)} unit="회" csvName="이용행동-화면조회" />
      <BarList title="화면 이동 상위" subtitle="한 화면에서 다른 화면으로 옮긴 횟수(같은 화면 제외, 회원·비회원 구분 없음)" items={toBars(m.flows)} unit="회" limit={15} csvName="이용행동-이동" />
      <Card title="화면별 머문 시간" description="화면을 보고 있던 시간(앞에 보인 동안만)의 분포. ‘1분 이상’은 1–3분과 3분 이상의 합이에요.">
        <DataTable<Model["screenTime"][number]> rows={m.screenTime} rowKey={(r) => r.route} dense empty="머문 시간 기록이 없어요."
          columns={[
            { key: "r", header: "화면", render: (r) => r.route },
            { key: "n", header: "조회", align: "right", render: (r) => nf.format(r.total), sort: (r) => r.total },
            ...(["<10s", "10-30s", "30-60s", "1-3m", "3m+"] as const).map((b, i) => ({ key: b, header: b, align: "right" as const, hideBelow: "md" as const, render: (r: Model["screenTime"][number]) => nf.format(r.by[i]!.value) })),
            { key: "l", header: "1분 이상", align: "right", render: (r) => pct(r.longShare) },
          ]} />
      </Card>
    </>
  );
}

function Games({ m }: { m: Model }) {
  return (
    <>
      <StatGrid>
        <StatCard label="경기 시작" value={nf.format(m.starts)} />
        <StatCard label="완료" value={nf.format(m.finishes)} hint={`완료율 ${pct(m.completion)}`} />
        <StatCard label="중도 이탈" value={nf.format(m.abandons)} hint={`이탈률 ${pct(m.abandonRate)}`} />
      </StatGrid>
      <Card title="모드별 시작·완료·이탈" description="오늘의 요트(daily)의 시작·완료도 여기에 있어요. 정답률은 기기 보고에 없어요.">
        <DataTable<Model["byMode"][number]> rows={m.byMode} rowKey={(r) => r.mode} dense empty="경기 기록이 없어요."
          columns={[
            { key: "m", header: "모드", render: (r) => MODE[r.mode] ?? r.mode },
            { key: "s", header: "시작", align: "right", render: (r) => nf.format(r.starts), sort: (r) => r.starts },
            { key: "f", header: "완료", align: "right", render: (r) => nf.format(r.finishes) },
            { key: "c", header: "완료율", align: "right", render: (r) => pct(r.completion) },
            { key: "a", header: "이탈", align: "right", hideBelow: "md", render: (r) => nf.format(r.abandons) },
            { key: "r", header: "이탈률", align: "right", hideBelow: "md", render: (r) => pct(r.abandonRate) },
          ]} />
      </Card>
      <BarList title="AI 난이도별 시작" subtitle="0 매우 쉬움 … 4 매우 어려움" items={toBars(m.aiLevels)} unit="경기" sort={false} csvName="이용행동-AI난이도" />
      <BarList title="경기 시간" items={toBars(m.durations)} unit="경기" sort={false} csvName="이용행동-경기시간" />
    </>
  );
}

/** Step numbers the rules tutorial reports (tutorial.step, 0-9 in the shared contract). 0 = welcome, 6 = wrap-up; counted once per learning run. */
const TUTORIAL_STEP_NAMES: Record<string, string> = { "0": "환영·경험 선택", "1": "게임 목표", "2": "상단 족보", "3": "하단 족보", "4": "족보 판단", "5": "실전 판단", "6": "정리" };

function Tutorial({ m }: { m: Model }) {
  return (
    <>
      <Callout tone="info" title="튜토리얼 집계의 한계">
        통계 동의 카드는 홈 화면에서만 나와요. 동의 전에는 아무것도 저장하지 않아서, 첫 방문 환영 창에서 곧바로 튜토리얼이나 첫 경기로 간 신규 이용자는 이 숫자에 없어요. 시작·완료율은 동의한 기기만의 표본이고, 건너뛰기는 완료에 넣지 않아요.
      </Callout>
      <StatGrid>
        <StatCard label="튜토리얼 시작" value={nf.format(m.tutStart)} />
        <StatCard label="튜토리얼 완료" value={nf.format(m.tutFinish)} hint={`완료율 ${pct(m.tutCompletion)}`} />
      </StatGrid>
      <BarList title="튜토리얼 단계별 도달" subtitle="단계 번호는 튜토리얼 구성 순서예요. 뒤로 갈수록 줄어드는 폭이 이탈 지점이에요." items={toBars(m.tutorialSteps).map((c) => ({ ...c, label: TUTORIAL_STEP_NAMES[c.label] ? `${c.label} · ${TUTORIAL_STEP_NAMES[c.label]}` : `${c.label}단계` }))} unit="회" sort={false} csvName="이용행동-튜토리얼단계" />
      <BarList title="기능 이용" items={toBars(m.features)} unit="회" limit={20} csvName="이용행동-기능" />
    </>
  );
}

function Acquisition({ m }: { m: Model }) {
  return (
    <>
      <StatGrid>
        <StatCard label="첫 경기 전환(근사)" value={pct(m.firstGameRate)} help="첫 경기를 시작한 신규 기기 ÷ 캠페인이 붙은 신규 방문. 캠페인 코드가 있는 방문만 분모예요." />
      </StatGrid>
      <BarList title="신규 방문 유입 채널" subtitle="처음 온 기기의 첫 접촉 채널(닫힌 목록). 링크에 UTM이 없으면 none." items={toBars(m.sources)} unit="회" csvName="이용행동-유입채널" />
      <Card title="캠페인별 신규 방문과 첫 경기" description="캠페인·소재는 등록부 코드(cNNN)만 집계해요. 표본이 작을 때의 비율은 참고만 하세요.">
        <DataTable<Model["campaigns"][number]> rows={m.campaigns} rowKey={(r) => `${r.source}|${r.campaign}`} dense empty="캠페인 유입이 없어요."
          columns={[
            { key: "s", header: "채널", render: (r) => r.source },
            { key: "c", header: "캠페인", render: (r) => r.campaign },
            { key: "v", header: "신규 방문", align: "right", render: (r) => nf.format(r.visitors), sort: (r) => r.visitors },
            { key: "g", header: "첫 경기", align: "right", render: (r) => nf.format(r.firstGame) },
            { key: "p", header: "전환", align: "right", render: (r) => (r.visitors >= 5 ? pct(r.firstGame / r.visitors) : "표본 부족") },
          ]} />
      </Card>
    </>
  );
}

