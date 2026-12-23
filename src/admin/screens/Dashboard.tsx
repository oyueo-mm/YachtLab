import { useMemo } from "react";
import { useCtx, useLoad, type Ctx } from "../core";
import { Meter, TimeChart, Donut } from "../ui/charts";
import { Button, Card, CollapsibleCard, Count, ErrorState, Grid, Loading, PageHeader, PeriodPicker, StatCard, StatGrid, UpdatedAt } from "../ui/components";
import { Icon } from "../ui/icons";
import { delta, num, pct, ratio, relative } from "../ui/format";
import { useZone } from "../ui/prefs";
import { addDays, inRange, kstToday, MAX_DAYS, periodLabel, periodQuery, previous, spanDays, usePeriod } from "../ui/period";
import { daySeries, firstDay, measuredDays, sumPoints, trimPre, type Point } from "../ui/series";
import { menuById, type Badge, type Menu } from "../shell/nav";
import { buildModel, type StatRow } from "./behavior-model";
import "./screens.css";

type Activity = { timezone: string; since: string | null; indexedMembers: number; days: { day: string; dau: number; wau: number; mau: number; signups: number; deleted: number; returns: Record<string, number> }[] };
type Overview = {
  activity: Activity;
  live: { playing?: Record<string, number>; spectators?: number } | null;
  usage: { roomsToday: number; dailyRoomLimit: number; liveRooms: number; maxRooms: number } | null;
  matches?: { total: number; daily: { day: string; value: number }[]; byKind: Record<string, { completed: number; forfeit: number; total: number }> };
  matching?: { requests: number; successRate: number | null; waitingNow: number | null };
  hubNow?: { waiting?: number } | null;
  /** ANALYTICS-1: people connected to the game server now (players in rooms + spectators + queue). */
  concurrent?: { total: number; players: number; spectators: number; waiting: number } | null;
};
const KIND: Record<string, string> = { random: "무작위 매칭", friend: "친구 대전", ai: "AI 대전" };
/** Trend charts always show at least this many days (a 1-day window would otherwise draw a single point). */
const TREND_MIN = 7;

/**
 * 서비스 개요 — ADMIN-5 layout (D-620 계층형 + 컴팩트): headline KPIs that open their detail screen, a compact
 * secondary strip, uncollected metrics as one chip line, then "지금 할 일"(대기열·서버 사용량) before the trend charts.
 * Charts drop leading 집계 전 days (D-624) so a young counter does not fill the card with hatching. The period is the
 * console-wide filter (D-621); the previous window comes from the same request. One request per period change, no polling.
 */
export function Dashboard({ ctx }: { ctx: Ctx }) {
  const [period, setPeriod] = usePeriod();
  const span = spanDays(period.from, period.to);
  const trendFrom = span >= TREND_MIN ? period.from : addDays(period.to, -(TREND_MIN - 1));
  // cover the window, its comparison window and the trend window, all ending today (KST)
  const fetchDays = Math.min(MAX_DAYS, spanDays([previous(period).from, trendFrom].sort()[0], kstToday()));
  const query = periodQuery(period, true).replace(/^days=\d+/, `days=${fetchDays}`) + "&tz=kst";
  const { data, error, loading, at, reload } = useLoad<Overview>(ctx, `/api/admin/overview?${query}`);
  const zone = useZone();
  const a = data?.activity;
  const view = useMemo(() => {
    if (!data || !a) return null;
    type K = "dau" | "wau" | "mau" | "signups";
    const all = (k: K) => daySeries(fetchDays, "kst", a.days ?? [], (r) => r[k], a.since);
    const prevR = previous(period), trendR = { from: trendFrom, to: period.to };
    const hubDays = data.matches?.daily ?? [];
    const hub = daySeries(fetchDays, "kst", hubDays, (r) => r.value, firstDay(hubDays));
    const series = { dau: all("dau"), wau: all("wau"), mau: all("mau"), sign: all("signups") };
    const cur = (p: Point[]) => inRange(p, period), prev = (p: Point[]) => inRange(p, prevR);
    const comparable = (p: Point[]) => p.length === span && measuredDays(p) === span;
    const avg = (p: Point[]) => { const m = measuredDays(p); const s = sumPoints(p); return m && s !== null ? s / m : null; };
    const last = (p: Point[]) => { const x = cur(p).at(-1); return !x || x.state === "pre" ? null : x.value; };
    const dauCur = cur(series.dau), dauPrev = prev(series.dau), signCur = cur(series.sign), signPrev = prev(series.sign), mCur = cur(hub), mPrev = prev(hub);
    const kinds = Object.entries(data.matches?.byKind ?? {});
    const done = kinds.reduce((x, [, k]) => x + k.completed, 0), total = kinds.reduce((x, [, k]) => x + k.total, 0);
    const active = trimPre([inRange(series.dau, trendR), inRange(series.wau, trendR), inRange(series.mau, trendR)]);
    const sign = trimPre([inRange(series.sign, trendR)]);
    const matches = trimPre([inRange(hub, trendR)]);
    return {
      active, sign, matches,
      dauAvg: avg(dauCur), dauLast: last(series.dau), single: span === 1,
      wau: last(series.wau), mau: last(series.mau),
      signups: sumPoints(signCur), signDelta: comparable(signPrev) ? delta(sumPoints(signCur), sumPoints(signPrev)) : null,
      dauDelta: comparable(dauPrev) ? delta(avg(dauCur), avg(dauPrev)) : null,
      matchTotal: sumPoints(mCur), matchDelta: comparable(mPrev) ? delta(sumPoints(mCur), sumPoints(mPrev)) : null,
      measured: measuredDays(dauCur),
      completion: ratio(done, total, 5),
      kinds: data.matches ? kinds.map(([k, v]) => ({ label: KIND[k] ?? k, value: v.total })) : null,
      playing: data.live?.playing ? Object.values(data.live.playing).reduce((x, y) => x + y, 0) : null,
    };
  }, [data, a, period, span, trendFrom, fetchDays]);
  const label = periodLabel(period);
  const cutNote = (cut: number) => (cut > 0 ? `앞쪽 ${cut}일은 집계 전이라 생략` : undefined);
  const open = (m: Menu) => (ctx.can(m) ? () => ctx.go(m) : undefined);

  return (
    <>
      <PageHeader title="서비스 개요" description="핵심 지표와 지금 처리할 일. 집계하지 않는 값은 추정하지 않아요."
        meta={<UpdatedAt at={at} basis={a?.since ? `회원 활동 ${a.since}부터 집계 · 모두 KST 일 단위(시간 단위 집계 이전 날짜는 기존 UTC 일 기록)` : "회원 활동 집계 시작 전"} />}
        actions={<><PeriodPicker value={period} onChange={setPeriod} /><Button icon="refresh" loading={loading && !!data} onClick={reload}>새로고침</Button></>} />
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : !view || !data ? <Loading rows={6} /> : (
        <>
          <StatGrid fill>
            <StatCard primary icon="users" label={view.single ? "활성 회원(DAU)" : "일평균 활성 회원"} value={num(view.single ? view.dauLast : view.dauAvg === null ? null : Math.round(view.dauAvg * 10) / 10)}
              state={(view.single ? view.dauLast : view.dauAvg) === null ? "pre" : "ok"} delta={view.dauDelta}
              hint={view.dauDelta !== null ? "이전 기간 대비" : view.single ? label : `${span}일 중 ${view.measured}일 집계`}
              help="KST 하루 동안 활동한 회원 수. 여러 날이면 집계된 날의 평균이에요." onOpen={open("users")} openLabel="사용자 관리 열기" />
            <StatCard primary icon="user" label="신규 가입" value={num(view.signups)} state={view.signups === null ? "pre" : "ok"} delta={view.signDelta}
              hint={view.signDelta !== null ? "이전 기간 대비" : label} help="이전 기간 대비는 이전 기간이 모두 집계됐을 때만 표시해요." onOpen={open("users")} openLabel="사용자 관리 열기" />
            <StatCard primary icon="match" label="종료 경기" value={num(view.matchTotal)} state={view.matchTotal === null ? "pre" : "ok"} delta={view.matchDelta}
              hint={view.matchDelta !== null ? "이전 기간 대비" : label} help="온라인 경기 서버 카운터(KST 일 단위, 시간 단위 집계 이전 날짜는 기존 UTC 일 기록)로 센 종료 경기." onOpen={open("matches")} openLabel="경기 통계 열기" />
            <StatCard primary icon="success" label="경기 완료율" value={pct(view.completion)}
              state={view.completion !== null ? "ok" : view.kinds && view.kinds.some((k) => k.value > 0) ? "insufficient" : "unsupported"}
              hint={`최근 ${fetchDays}일`} help="정상 종료 / (정상 종료 + 기권). 5경기 미만이면 표본 부족으로 표시해요. 조회 범위 전체 기준이에요." onOpen={open("matches")} openLabel="경기 통계 열기" />
          </StatGrid>
          <StatGrid dense fill>
            <StatCard label="진행 중 경기" icon="match" value={num(view.playing)} state={view.playing === null ? "unsupported" : "ok"} help="지금 진행 중인 온라인 방" onOpen={open("matches")} openLabel="경기 통계 열기" />
            <StatCard label="매칭 대기" icon="matching" value={num(data.hubNow?.waiting)} state={data.hubNow?.waiting === undefined ? "unsupported" : "ok"} help="지금 매칭 대기열 인원" onOpen={open("matching")} openLabel="매칭 통계 열기" />
            <StatCard label="WAU" value={num(view.wau)} state={view.wau === null ? "pre" : "ok"} help="기간 마지막 날이 속한 주(KST)의 활동 회원" />
            <StatCard label="MAU" value={num(view.mau)} state={view.mau === null ? "pre" : "ok"} help="기간 마지막 날이 속한 달(KST)의 활동 회원" />
            <StatCard label="회원 수(색인)" value={num(a?.indexedMembers)} help="활동 집계가 시작된 뒤 한 번이라도 활동한 계정 · 탈퇴 제외 · 그 전 가입 후 미활동 계정은 빠짐" />
            <StatCard label="동시 접속자" icon="users" value={num(data.concurrent?.total)} state={data.concurrent ? "ok" : "unsupported"}
              help={data.concurrent ? `게임 서버 연결 기준 · 경기방 ${num(data.concurrent.players)} · 관전 ${num(data.concurrent.spectators)} · 매칭 대기 ${num(data.concurrent.waiting)} (메뉴만 보는 방문자는 제외)` : "방 정보가 아직 다 모이지 않았어요(배포 직후)"} />
          </StatGrid>
          {ctx.can("behavior") && <PlayStatsCard ctx={ctx} query={periodQuery(period)} label={label} />}
          {ctx.can("economy") && <EconomyCard ctx={ctx} query={periodQuery(period)} label={label} />}
          <div className="adm-dash-row adm-dash-now">
            <Queues />
            <CollapsibleCard id="dash.usage" title="서버 사용량" description="오늘(UTC 0시 초기화) 사용량과 한도"
              summary={data.usage ? <span className="num">방 {num(data.usage.roomsToday)}/{num(data.usage.dailyRoomLimit)} · 활성 {num(data.usage.liveRooms)}/{num(data.usage.maxRooms)}</span> : "미집계"}>
              <div className="ui-stack ui-gap-3">
                <Meter label="방 생성" used={data.usage?.roomsToday} limit={data.usage?.dailyRoomLimit} unit="개" />
                <Meter label="동시 활성 방(지금)" used={data.usage?.liveRooms} limit={data.usage?.maxRooms} unit="개" />
              </div>
            </CollapsibleCard>
          </div>
          <div className="adm-dash-row">
            <TimeChart title="활성 회원 추이" subtitle={["KST 일 단위 · WAU·MAU는 그 주·달 누적", cutNote(view.active.cut)].filter(Boolean).join(" · ")} unit="명" kind="line" height={170}
              series={[{ id: "dau", name: "DAU", points: view.active.series[0] }, { id: "wau", name: "WAU", points: view.active.series[1] }, { id: "mau", name: "MAU", points: view.active.series[2] }]} csvName="활성회원" />
            <TimeChart title="신규 가입" subtitle={["KST 일 단위", cutNote(view.sign.cut)].filter(Boolean).join(" · ")} unit="명" kind="bar" height={170} series={[{ id: "s", name: "신규 가입", points: view.sign.series[0] }]} csvName="신규가입" />
          </div>
          <div className="adm-dash-row">
            <TimeChart title="일별 종료 경기" subtitle={["KST 일 단위(경기 서버 카운터)", cutNote(view.matches.cut)].filter(Boolean).join(" · ")} unit="경기" kind="bar" height={170} series={[{ id: "m", name: "종료 경기", points: view.matches.series[0] }]} csvName="일별경기" />
            <Donut title="경기 유형" subtitle={`최근 ${fetchDays}일 서버 카운터 합계`} unit="경기" items={view.kinds} csvName="경기유형" />
          </div>
          {ctx.admin.permissions.includes("audit.read") && <RecentEvents ctx={ctx} zone={zone} />}
        </>
      )}
    </>
  );
}

type EconomyReply = { economy?: { issued: { coins: number; gems: number }; spent: { coins: number; gems: number } | null; spentSince: string | null } };
/** 재화 발행·소비 요약: the 경제 통계 server counters for the same period. 소비는 집계 시작 전이면 0이 아니라 "집계 전". */
function EconomyCard({ ctx, query, label }: { ctx: Ctx; query: string; label: string }) {
  const { data, error, reload } = useLoad<EconomyReply>(ctx, `/api/admin/stats?${query}&tz=kst`);
  const e = data?.economy;
  const spentState = e?.spent ? "ok" : "pre";
  return (
    <Card title="재화 발행·소비" description={`${label} · 서버 카운터`} actions={<Button size="sm" variant="ghost" iconRight="chevronRight" onClick={() => ctx.go("economy")}>경제 통계 열기</Button>}>
      {error ? <ErrorState message={error} onRetry={reload} compact /> : !data ? <Loading rows={2} /> : !e ? <p className="ui-muted">재화 통계를 읽지 못했어요.</p> : (
        <StatGrid dense fill>
          <StatCard label="코인 발행" icon="economy" value={num(e.issued.coins)} onOpen={() => ctx.go("economy")} openLabel="경제 통계 열기" />
          <StatCard label="코인 소비" value={num(e.spent?.coins)} state={spentState} hint={e.spent ? undefined : "소비 집계 시작 전"} />
          <StatCard label="보석 발행" value={num(e.issued.gems)} />
          <StatCard label="보석 소비" value={num(e.spent?.gems)} state={spentState} hint={e.spent ? undefined : "소비 집계 시작 전"} />
        </StatGrid>
      )}
    </Card>
  );
}

/** 이용 행동(PLAY_STATS) summary so the operator finds it from the first screen: off → says so, on → headline counts + link. */
function PlayStatsCard({ ctx, query, label }: { ctx: Ctx; query: string; label: string }) {
  const { data, error, reload } = useLoad<{ status: "off" | "failed" | "ok"; rows?: StatRow[] }>(ctx, `/api/admin/stats/play?${query}`);
  const m = useMemo(() => (data?.status === "ok" ? buildModel(data.rows ?? [], "all") : null), [data]);
  const open = <Button size="sm" variant="ghost" iconRight="chevronRight" onClick={() => ctx.go("behavior")}>이용 행동 열기</Button>;
  return (
    <Card title="이용 행동" description={`${label} · 이용 통계를 켠 기기의 합계(표본)`} actions={open}>
      {error ? <ErrorState message={error} onRetry={reload} compact />
        : !data ? <Loading rows={2} />
        : data.status === "off" ? <p className="ui-muted">이용 통계 수집이 꺼져 있어요. 켜지면 방문·첫 경기·튜토리얼 요약이 여기에 나와요.</p>
        : !m ? <p className="ui-muted">이용 통계를 읽지 못했어요. 이용 행동 화면에서 다시 시도해 주세요.</p>
        : (
          <StatGrid dense fill>
            <StatCard label="방문" value={num(m.visits)} hint={`신규 ${num(m.newVisits)} · 재방문 ${num(m.returnVisits)}`} onOpen={() => ctx.go("behavior")} openLabel="이용 행동 열기" />
            <StatCard label="세션" value={num(m.sessions)} />
            <StatCard label="게임 시작" value={num(m.starts)} hint={`종료 ${num(m.finishes)} · 중도 포기 ${num(m.abandons)}`} />
            <StatCard label="튜토리얼" value={num(m.tutStart)} hint={`완료 ${num(m.tutFinish)}`} help="튜토리얼 시작 수와 완료 수예요." />
          </StatGrid>
        )}
    </Card>
  );
}

/** 처리할 운영 업무: the shell's queue counts (same requests, no extra polling), each linking to its screen. */
function Queues() {
  const ctx = useCtx();
  const rows: [Badge, Menu, string][] = [["actions", "actions", "승인 대기 작업"], ["reports", "reports", "접수된 신고"], ["appeals", "appeals", "접수된 이의제기"], ["suggestions", "suggestions", "새 사용자 제안"]];
  const shown = rows.filter(([, m]) => ctx.can(m));
  return (
    <Card title="처리할 운영 업무" description="목록 첫 페이지 기준 건수(50건 이상이면 50+)">
      {shown.length ? (
        <ul className="adm-todo">
          {shown.map(([b, m, label]) => {
            const c = ctx.counts[b];
            return (
              <li key={b}><button type="button" onClick={() => ctx.go(m)}>
                <Icon name={menuById(m)!.icon} size={18} /><span>{label}</span>
                {c === undefined || c === null ? <span className="ui-muted">—</span> : c.n ? <Count n={c.n} more={c.more} tone={b === "actions" ? "accent" : "warn"} /> : <span className="ui-muted">없음</span>}
                <Icon name="chevronRight" size={16} />
              </button></li>
            );
          })}
        </ul>
      ) : <p className="ui-muted">이 역할로 처리할 대기열이 없어요.</p>}
    </Card>
  );
}

const ACTION: Record<string, string> = { "session.create": "관리자 로그인", "session.end": "로그아웃", "action.draft": "초안 작성", "action.approve": "승인", "action.reject": "반려", "member.view": "회원 조회", "notice.save": "공지 저장", "passkey.assert": "패스키 확인", denied: "권한 거부" };
function RecentEvents({ ctx, zone }: { ctx: Ctx; zone: string }) {
  const { data, error, reload } = useLoad<{ entries: { at: number; actor: string; action: string; target: string; result: string }[] }>(ctx, "/api/admin/audit?action=");
  const list = data?.entries.slice(0, 8);
  return (
    <CollapsibleCard id="dash.events" title="최근 운영 이벤트" description="감사 로그 최신 8건" summary={list?.length ? `최근 ${relative(list[0].at)} · ${ACTION[list[0].action] ?? list[0].action}` : undefined}
      actions={<Button size="sm" variant="ghost" iconRight="chevronRight" onClick={() => ctx.go("audit")}>감사 로그</Button>}>
      {error ? <ErrorState message={error} onRetry={reload} compact /> : !list ? <Loading rows={4} /> : (
        <Grid min={240}>
          {list.map((e, i) => (
            <div key={i} className="ui-row ui-nowrap" data-zone={zone}>
              <span className="ui-muted num">{relative(e.at)}</span>
              <span>{ACTION[e.action] ?? e.action}</span>
              <span className="ui-muted">{e.result}</span>
            </div>
          ))}
        </Grid>
      )}
    </CollapsibleCard>
  );
}
