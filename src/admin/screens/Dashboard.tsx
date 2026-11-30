import { useMemo } from "react";
import { useCtx, useLoad, type Ctx } from "../core";
import { Meter, TimeChart, Donut } from "../ui/charts";
import { Button, Card, Count, ErrorState, Grid, Loading, PageHeader, PeriodFilter, StatCard, StatGrid, UpdatedAt } from "../ui/components";
import { Icon } from "../ui/icons";
import { delta, num, pct, ratio, relative } from "../ui/format";
import { useSavedFilter, useZone } from "../ui/prefs";
import { daySeries, firstDay, measuredDays, sumPoints, type Point } from "../ui/series";
import { menuById, type Badge, type Menu } from "../shell/nav";
import "./screens.css";

type Activity = { timezone: string; since: string | null; indexedMembers: number; days: { day: string; dau: number; wau: number; mau: number; signups: number; deleted: number; returns: Record<string, number> }[] };
type Overview = {
  activity: Activity;
  live: { playing?: Record<string, number>; spectators?: number } | null;
  usage: { roomsToday: number; dailyRoomLimit: number; aiRoomsToday: number; dailyAiLimit: number; liveRooms: number; maxRooms: number } | null;
  matches?: { total: number; daily: { day: string; value: number }[]; byKind: Record<string, { completed: number; forfeit: number; total: number }> };
  matching?: { requests: number; successRate: number | null; waitingNow: number | null };
  hubNow?: { waiting?: number } | null;
  /** ANALYTICS-1: people connected to the game server now (players in rooms + spectators + queue). */
  concurrent?: { total: number; players: number; spectators: number; waiting: number } | null;
};
const KIND: Record<string, string> = { random: "무작위 매칭", friend: "친구 대전", ai: "AI 대전" };

/**
 * ADMIN-4C reference screen: how a data page uses the design system. KPI hierarchy (primary vs secondary tiles),
 * day series with 집계 전 bands, labelled day bases (activity = KST, MatchHub = UTC), previous-period change only
 * when the previous window was fully measured, and queues linking to their screens. One request per period change
 * (the period is fetched twice as long so the previous window comes from the same call); no polling.
 */
export function Dashboard({ ctx }: { ctx: Ctx }) {
  const [days, setDays] = useSavedFilter<number>("dashboard.days", 30);
  const fetchDays = Math.min(120, days * 2);
  const { data, error, loading, at, reload } = useLoad<Overview>(ctx, `/api/admin/overview?days=${fetchDays}&tz=kst`);
  const zone = useZone();
  const a = data?.activity;
  const view = useMemo(() => {
    if (!data || !a) return null;
    const pick = (k: "dau" | "wau" | "mau" | "signups") => (r: Activity["days"][number]) => r[k];
    const all = (k: "dau" | "wau" | "mau" | "signups") => daySeries(fetchDays, "kst", a.days ?? [], pick(k), a.since);
    const cut = (p: Point[]) => [p.slice(0, p.length - days), p.slice(p.length - days)] as const;
    const [prevDau, dau] = cut(all("dau")), [, wau] = cut(all("wau")), [, mau] = cut(all("mau")), [prevSign, sign] = cut(all("signups"));
    const hubDays = data.matches?.daily ?? [];
    const [prevMatches, matches] = cut(daySeries(fetchDays, "kst", hubDays, (r) => r.value, firstDay(hubDays)));
    const comparable = (prev: Point[]) => prev.length === days && measuredDays(prev) === days;
    const avg = (p: Point[]) => { const m = measuredDays(p); const s = sumPoints(p); return m && s !== null ? s / m : null; };
    const today = dau[dau.length - 1];
    const kinds = Object.entries(data.matches?.byKind ?? {});
    const done = kinds.reduce((x, [, k]) => x + k.completed, 0), total = kinds.reduce((x, [, k]) => x + k.total, 0);
    return {
      dau, wau, mau, sign, matches,
      today: today?.state === "pre" ? null : today?.value ?? null,
      wauToday: wau.at(-1)?.state === "pre" ? null : wau.at(-1)?.value ?? null,
      mauToday: mau.at(-1)?.state === "pre" ? null : mau.at(-1)?.value ?? null,
      signups: sumPoints(sign), signDelta: comparable(prevSign) ? delta(sumPoints(sign), sumPoints(prevSign)) : null,
      dauAvgDelta: comparable(prevDau) ? delta(avg(dau), avg(prevDau)) : null,
      matchTotal: sumPoints(matches), matchDelta: comparable(prevMatches) ? delta(sumPoints(matches), sumPoints(prevMatches)) : null,
      measured: measuredDays(dau),
      completion: ratio(done, total, 5),
      kinds: data.matches ? kinds.map(([k, v]) => ({ label: KIND[k] ?? k, value: v.total })) : null,
      playing: data.live?.playing ? Object.values(data.live.playing).reduce((x, y) => x + y, 0) : null,
    };
  }, [data, a, days, fetchDays]);

  return (
    <>
      <PageHeader title="서비스 개요" description="회원 활동, 경기, 매칭과 서버 사용량. 집계되지 않는 값은 추정하지 않고 미집계로 표시해요."
        meta={<UpdatedAt at={at} basis={a?.since ? `회원 활동 ${a.since}부터 집계 · 모두 KST 일 단위(시간 단위 집계 이전 날짜는 기존 UTC 일 기록)` : "회원 활동 집계 시작 전"} />}
        actions={<><PeriodFilter value={days} onChange={setDays} /><Button icon="refresh" loading={loading && !!data} onClick={reload}>새로고침</Button></>} />
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : !view || !data ? <Loading rows={6} /> : (
        <>
          <StatGrid>
            <StatCard primary icon="users" label="오늘 활성 회원(DAU)" value={num(view.today)} state={view.today === null ? "pre" : "ok"} delta={view.dauAvgDelta} hint={view.dauAvgDelta !== null ? `일평균, 이전 ${days}일 대비` : `최근 ${days}일 중 ${view.measured}일 집계`} />
            <StatCard primary icon="user" label={`신규 가입 · ${days}일`} value={num(view.signups)} state={view.signups === null ? "pre" : "ok"} delta={view.signDelta} hint={view.signDelta !== null ? `이전 ${days}일 대비` : "이전 기간 비교는 집계가 충분할 때 표시"} />
            <StatCard primary icon="match" label="진행 중 경기" value={num(view.playing)} state={view.playing === null ? "unsupported" : "ok"} hint="지금 진행 중인 방" />
            <StatCard primary icon="matching" label="매칭 대기" value={num(data.hubNow?.waiting)} state={data.hubNow?.waiting === undefined ? "unsupported" : "ok"} hint="지금 대기열 인원" />
          </StatGrid>
          <StatGrid dense>
            <StatCard label="WAU(이번 주)" value={num(view.wauToday)} state={view.wauToday === null ? "pre" : "ok"} />
            <StatCard label="MAU(이번 달)" value={num(view.mauToday)} state={view.mauToday === null ? "pre" : "ok"} />
            <StatCard label="회원 수(색인)" value={num(a?.indexedMembers)} hint="활동 집계가 시작된 뒤 한 번이라도 활동한 계정 · 탈퇴 제외 · 그 전 가입 후 미활동 계정은 빠짐" />
            <StatCard label="동시 접속자" value={num(data.concurrent?.total)} state={data.concurrent ? "ok" : "unsupported"}
              hint={data.concurrent ? `게임 서버 연결 기준 · 경기방 ${num(data.concurrent.players)} · 관전 ${num(data.concurrent.spectators)} · 매칭 대기 ${num(data.concurrent.waiting)} (메뉴만 보는 방문자는 제외)` : "방 정보가 아직 다 모이지 않았어요(배포 직후)"} />
            <StatCard label={`종료 경기 · ${days}일`} value={num(view.matchTotal)} delta={view.matchDelta} state={view.matchTotal === null ? "pre" : "ok"} />
            <StatCard label="경기 완료율" value={pct(view.completion)} state={view.completion !== null ? "ok" : view.kinds && view.kinds.some((k) => k.value > 0) ? "insufficient" : "unsupported"} hint={`최근 ${fetchDays}일 · 정상 종료 / (정상 + 기권), 5경기 미만은 표시 안 함`} />
          </StatGrid>
          <div className="adm-dash-row">
            <TimeChart title="활성 회원 추이" subtitle="KST 일 단위 · DAU는 그날, WAU·MAU는 그 주·달 누적" unit="명" kind="line"
              series={[{ id: "dau", name: "DAU", points: view.dau }, { id: "wau", name: "WAU", points: view.wau }, { id: "mau", name: "MAU", points: view.mau }]} csvName="활성회원" />
            <TimeChart title="신규 가입" subtitle="KST 일 단위" unit="명" kind="bar" series={[{ id: "s", name: "신규 가입", points: view.sign }]} csvName="신규가입" />
          </div>
          <div className="adm-dash-row">
            <TimeChart title="일별 종료 경기" subtitle="KST 일 단위(경기 서버 카운터)" unit="경기" kind="bar" series={[{ id: "m", name: "종료 경기", points: view.matches }]} csvName="일별경기" />
            <Donut title={`경기 유형 · 최근 ${fetchDays}일`} subtitle="서버 카운터 합계(비교 기간 포함 조회 범위)" unit="경기" items={view.kinds} csvName="경기유형" />
          </div>
          <div className="adm-dash-row">
            <Card title="서버 사용량" description="오늘(UTC 0시 초기화) 기준 사용량과 한도">
              <div className="ui-stack ui-gap-4">
                <Meter label="방 생성" used={data.usage?.roomsToday} limit={data.usage?.dailyRoomLimit} unit="개" />
                <Meter label="AI 방 생성" used={data.usage?.aiRoomsToday} limit={data.usage?.dailyAiLimit} unit="개" />
                <Meter label="동시 활성 방" used={data.usage?.liveRooms} limit={data.usage?.maxRooms} unit="개" hint="지금" />
              </div>
            </Card>
            <Queues />
          </div>
          {ctx.admin.permissions.includes("audit.read") && <RecentEvents ctx={ctx} zone={zone} />}
        </>
      )}
    </>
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
    <Card title="최근 운영 이벤트" description="감사 로그 최신 8건" actions={<Button size="sm" variant="ghost" iconRight="chevronRight" onClick={() => ctx.go("audit")}>감사 로그</Button>}>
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
    </Card>
  );
}
