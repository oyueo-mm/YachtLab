import { useMemo, type ReactNode } from "react";
import { useLoad, type Ctx } from "../core";
import { BarList, Donut, Heatmap, TimeChart, type Cat } from "../ui/charts";
import { Button, Callout, Card, DataTable, ErrorState, Loading, NotCollected, PageHeader, PeriodFilter, StatCard, StatGrid, UpdatedAt, type Column } from "../ui/components";
import { duration, num, pct, ratio, ZONE_LABEL, type Zone } from "../ui/format";
import { useSavedFilter, useZone } from "../ui/prefs";
import { daySeries, firstDay, sumPoints, type BlockState } from "../ui/series";
import { menuById } from "../shell/nav";
import { ACHIEVEMENTS, QUESTS, TIERS } from "../../economy/live/config";
import "./screens.css";

/**
 * ADMIN-4C·4D statistics (D-493 · D-497). Every number here comes from MatchHub day counters (UTC days, stored only
 * on days that had an event, 120-day retention) returned by GET /api/admin/stats — one request per period change,
 * no polling. Days before the first stored day are "집계 전" (hatched), never 0; counters added later carry their own
 * start day (`*Since`). Ratios use `ratio(a, b, MIN_N)` so a tiny or zero denominator shows "표본 부족", never NaN.
 */
type Section = "matches" | "matching" | "economy" | "items" | "quests";
type Kind = { completed: number; forfeit: number; total: number; completionRate: number | null; forfeitRate: number | null; avgDurationSec: number | null };
type Day<K extends string> = { day: string } & Record<K, number | null>;
type StatsReply = {
  days: number;
  from: string | null;
  matches: { total: number; daily: Day<"value">[]; byKind: Record<string, Kind>; players: Record<string, number> | null; playersSince: string | null; missing: string[] };
  matching: {
    requests: number; matchedPlayers: number; successRate: number | null; cancels: number; cancelRate: number | null; left: number; expired: number; ghosts: number; failures: number;
    avgWaitMs: number | null; waitToday: { n: number; p50: number | null; p90: number | null } | null; waitingNow: number | null;
    daily: Day<"requests" | "matches">[]; byHour: Record<string, number> | null; byHourSince: string | null; missing: string[];
  };
  economy: {
    issued: { coins: number; gems: number; welcomeGrants: number; adminCoins: number | null; adminGems: number | null };
    spent: { coins: number; gems: number } | null; spentSince: string | null;
    daily: Day<"coinsIssued" | "gemsIssued" | "coinsSpent">[];
    rewardSources: Record<string, number>; balanceBuckets: Record<string, number>; maxCoinsOneAccountOneDay: number; ledgerProblems: number | null; notes: string[];
  };
  items: {
    purchasesByTier: Record<string, number>; purchasesByItem: Record<string, number> | null; upgrades: number; upgradeLevels: Record<string, number> | null;
    slots: Record<string, number>; draws: number; drawDuplicates: number | null; drawHands: Record<string, number> | null; since: string | null; missing: string[];
  };
  quests: {
    questsDone: number; dailyAllDone: number; rerolls: number; achievements: number; byQuest: Record<string, number> | null; byAchievement: Record<string, number> | null;
    dailyAllRate: number | null; daily: Day<"done" | "allDaily">[]; since: string | null; missing: string[];
  };
};

/** Smallest denominator for a shown ratio / percentile. */
const MIN_N = 5;
const UTC_DAY = "UTC 일 단위";
const KIND: Record<string, string> = { random: "무작위 매칭", friend: "친구 대전", ai: "AI 대전" };
const TITLES: Record<Section, string> = { matches: "경기 통계", matching: "매칭 통계", economy: "경제 통계", items: "상품 통계", quests: "퀘스트·업적 통계" };
const TIER = Object.fromEntries(TIERS.map((t) => [t.id, t.label])) as Record<string, string>;
const QUEST = Object.fromEntries(QUESTS.map((q) => [q.id, `${q.period === "weekly" ? "주간" : "일일"} · ${q.label}`])) as Record<string, string>;
const ACH = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a.label])) as Record<string, string>;
const HAND: Record<string, string> = { none: "노 페어", pair: "원 페어", twoPair: "투 페어", triple: "트리플", small: "스몰 스트레이트", full: "풀 하우스", four: "포카드", large: "라지 스트레이트", yacht: "요트" };
const HAND_ORDER = Object.keys(HAND);
const BALANCE_ORDER = ["0-99", "100-499", "500-1999", "2000-9999", "10k-49k", "50k+"];
const BALANCE_LABEL: Record<string, string> = { "0-99": "0~99", "100-499": "100~499", "500-1999": "500~1,999", "2000-9999": "2,000~9,999", "10k-49k": "1만~4.9만", "50k+": "5만 이상" };
const REASON: Record<string, string> = { win: "승리", lose: "패배", loss: "패배", draw: "무승부", play: "참가", complete: "완료", completed: "완료", daily: "일일", weekly: "주간", welcome: "가입" };
const SLOT: Record<string, string> = { emote: "이모티콘 슬롯", chat: "채팅 문구 슬롯" };

/** A single number for a counter that might not exist yet: `null` + "pre" before the first stored day. */
const known = (first: string | null, v: number | null | undefined): [number | null, BlockState] =>
  !first ? [null, "pre"] : typeof v === "number" && Number.isFinite(v) ? [v, "ok"] : [null, "pre"];
/** Category chart state: the counter group has not started yet ("pre") vs started with nothing in it ("empty"). */
const catState = (o: Record<string, number> | null | undefined, first: string | null): BlockState | undefined =>
  !first ? "pre" : !o ? "pre" : Object.values(o).every((v) => !v) ? "empty" : undefined;
const fixedOrder = (o: Record<string, number> | null, order: string[], label: (k: string) => string): Cat[] | null =>
  o ? [...order.filter((k) => k in o), ...Object.keys(o).filter((k) => !order.includes(k)).sort()].map((k) => ({ label: label(k), value: o[k] ?? 0 })) : null;
const labelled = (o: Record<string, number> | null | undefined, label: (k: string) => string): Cat[] | null =>
  o ? Object.entries(o).map(([k, v]) => ({ label: label(k), value: v, hint: label(k) === k ? undefined : k })) : null;
const sinceText = (since: string | null) => (since ? `${since}부터 집계` : "집계 시작 전");

export function Stats({ ctx, section }: { ctx: Ctx; section: Section }) {
  const [days, setDays] = useSavedFilter<number>(`stats.${section}.days`, 30);
  const { data, error, loading, at, reload } = useLoad<StatsReply>(ctx, `/api/admin/stats?days=${days}`);
  const zone = useZone();
  const first = data ? firstDay(data.matches.daily) ?? data.from : null;
  const body: Record<Section, (d: StatsReply) => ReactNode> = {
    matches: (d) => <Matches s={d.matches} days={days} first={first} />,
    matching: (d) => <Matching s={d.matching} days={days} first={first} zone={zone} />,
    economy: (d) => <Economy s={d.economy} days={days} first={first} />,
    items: (d) => <Items s={d.items} first={first} />,
    quests: (d) => <Quests s={d.quests} days={days} first={first} />,
  };
  return (
    <>
      <PageHeader title={TITLES[section]} description={menuById(section)?.description}
        meta={<UpdatedAt at={at} basis={`경기 서버 카운터 · ${UTC_DAY} · 최근 ${days}일 · ${first ? `조회 기간 첫 기록 ${first}` : "조회 기간에 기록 없음"}`} />}
        actions={<><PeriodFilter value={days} onChange={setDays} /><Button icon="refresh" loading={loading && !!data} onClick={reload}>새로고침</Button></>} />
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : !data ? <Loading rows={6} /> : (
        <>
          {!first && <Callout tone="info" title="이 기간에는 집계된 기록이 없어요">경기 서버는 이벤트가 있던 날만 저장해요. 집계 시작 전이거나 활동이 없던 기간이라 0으로 그리지 않고 빗금(집계 전)으로 표시해요.</Callout>}
          {body[section](data)}
          <p className="ui-muted">
            날짜는 모두 {UTC_DAY}(00:00 UTC = 09:00 KST)예요. 경기 서버는 이벤트가 있던 날만 저장하므로 조회 기간의 첫 기록일 이전은 "집계 전"으로 표시해요.
            비율과 분위수는 표본 {MIN_N}건 미만이면 표시하지 않아요.
          </p>
        </>
      )}
    </>
  );
}

function Matches({ s, days, first }: { s: StatsReply["matches"]; days: number; first: string | null }) {
  const v = useMemo(() => {
    const kinds = Object.entries(s.byKind);
    const completed = kinds.reduce((a, [, k]) => a + k.completed, 0), forfeit = kinds.reduce((a, [, k]) => a + k.forfeit, 0);
    const durSec = kinds.reduce((a, [, k]) => a + (k.avgDurationSec ?? 0) * k.completed, 0);
    const daily = daySeries(days, "utc", s.daily, (r) => r.value, first);
    return {
      kinds, completed, forfeit, total: completed + forfeit, daily,
      completion: ratio(completed, completed + forfeit, MIN_N), forfeitRate: ratio(forfeit, completed + forfeit, MIN_N),
      avgSec: ratio(durSec, completed, MIN_N),
      players: fixedOrder(s.players, Array.from({ length: 20 }, (_, i) => String(i + 1)), (k) => `${k}명`),
    };
  }, [s, days, first]);
  const [total, totalState] = known(first, sumPoints(v.daily));
  type Row = [string, Kind];
  const cols: Column<Row>[] = [
    { key: "kind", header: "유형", render: ([k]) => KIND[k] ?? k },
    { key: "total", header: "종료 경기", align: "right", render: ([, k]) => num(k.total), sort: ([, k]) => k.total },
    { key: "completed", header: "정상 완료", align: "right", render: ([, k]) => num(k.completed), sort: ([, k]) => k.completed },
    { key: "forfeit", header: "기권", align: "right", render: ([, k]) => num(k.forfeit), sort: ([, k]) => k.forfeit },
    { key: "rate", header: "완료율", align: "right", render: ([, k]) => pct(ratio(k.completed, k.total, MIN_N)), sort: ([, k]) => ratio(k.completed, k.total, MIN_N) },
    { key: "dur", header: "평균 경기 시간", align: "right", hideBelow: "md", render: ([, k]) => (k.completed >= MIN_N ? duration((k.avgDurationSec ?? 0) * 1000) : "—") },
  ];
  return (
    <>
      <StatGrid>
        <StatCard primary icon="match" label={`종료 경기 · ${days}일`} value={num(total)} state={totalState} hint="정상 완료 + 기권" />
        <StatCard primary label="경기 완료율" value={pct(v.completion)} state={first ? (v.completion === null ? "insufficient" : "ok") : "pre"} hint="정상 완료 / 종료 경기" />
        <StatCard primary label="기권율" value={pct(v.forfeitRate)} state={first ? (v.forfeitRate === null ? "insufficient" : "ok") : "pre"} hint="기권 / 종료 경기" />
        <StatCard primary label="평균 경기 시간" value={duration((v.avgSec ?? 0) * 1000)} state={first ? (v.avgSec === null ? "insufficient" : "ok") : "pre"} hint="정상 완료 경기 기준" />
      </StatGrid>
      <div className="adm-dash-row">
        <TimeChart title="일별 종료 경기" subtitle={UTC_DAY} unit="경기" kind="bar" series={[{ id: "m", name: "종료 경기", points: v.daily }]} csvName="일별종료경기" />
        <Donut title="경기 유형" subtitle={`최근 ${days}일 합계`} unit="경기" items={first ? v.kinds.map(([k, x]) => ({ label: KIND[k] ?? k, value: x.total })) : null} state={first ? undefined : "pre"} csvName="경기유형" />
      </div>
      <div className="adm-dash-row">
        <Donut title="정상 완료 · 기권" subtitle={`최근 ${days}일 합계`} unit="경기" centerLabel="종료 경기"
          items={first ? [{ label: "정상 완료", value: v.completed }, { label: "기권", value: v.forfeit }] : null} state={first ? undefined : "pre"} csvName="완료기권" />
        <BarList title="참가 인원 분포" subtitle={s.playersSince ? `${sinceText(s.playersSince)} · 경기당 참가 인원` : "경기당 참가 인원"} unit="경기" sort={false} labelHeader="참가 인원"
          items={v.players} state={catState(s.players, s.playersSince ?? (s.players ? first : null))} total={v.players ? v.players.reduce((a, x) => a + (x.value ?? 0), 0) || null : null} csvName="참가인원" />
      </div>
      <Card title="유형별 경기" description={`최근 ${days}일 · 완료율·평균 시간은 ${MIN_N}경기 이상일 때만 표시`} pad={false}>
        <DataTable columns={cols} rows={first ? v.kinds : []} rowKey={([k]) => k} empty="조회 기간에 기록이 없어요(집계 전)." dense />
      </Card>
      <NotCollected items={s.missing} />
    </>
  );
}

function Matching({ s, days, first, zone }: { s: StatsReply["matching"]; days: number; first: string | null; zone: Zone }) {
  const v = useMemo(() => {
    const matched = Math.min(s.matchedPlayers, s.requests);
    const hours = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
    // byHour keys are UTC hours. Hour-of-day shifts exactly (+9h for KST), the summed window stays UTC days.
    const utcHour = (h: number) => String(zone === "kst" ? (h + 15) % 24 : h).padStart(2, "0");
    return {
      matched,
      success: ratio(matched, s.requests, MIN_N), cancel: ratio(s.cancels, s.requests, MIN_N),
      requests: daySeries(days, "utc", s.daily, (r) => r.requests, first),
      matches: daySeries(days, "utc", s.daily, (r) => r.matches, first),
      hours,
      heat: s.byHour ? [hours.map((_, h) => s.byHour?.[utcHour(h)] ?? 0)] : [hours.map(() => null)],
    };
  }, [s, days, first, zone]);
  const [req, reqState] = known(first, sumPoints(v.requests));
  const wait = s.waitToday;
  const waitOk = !!wait && wait.n >= MIN_N && wait.p50 !== null && wait.p90 !== null;
  const avgOk = s.avgWaitMs !== null && s.requests >= MIN_N;
  const outcomes: Cat[] = [
    { label: "성사(매칭된 인원)", value: v.matched },
    { label: "취소", value: s.cancels },
    { label: "대기 중 이탈", value: s.left },
    { label: "시간 초과", value: s.expired },
    { label: "끊긴 대기 정리", value: s.ghosts },
  ];
  return (
    <>
      <StatGrid>
        <StatCard primary icon="matching" label={`매칭 요청 · ${days}일`} value={num(req)} state={reqState} hint="대기열 참가 수" />
        <StatCard primary label="성사율" value={pct(v.success)} state={first ? (v.success === null ? "insufficient" : "ok") : "pre"} hint="매칭된 인원 / 요청" />
        <StatCard primary label="취소율" value={pct(v.cancel)} state={first ? (v.cancel === null ? "insufficient" : "ok") : "pre"} hint="취소 / 요청" />
        <StatCard primary label="평균 대기" value={duration(s.avgWaitMs)} state={first ? (avgOk ? "ok" : "insufficient") : "pre"} hint={`최근 ${days}일 · 매칭된 요청 기준`} />
      </StatGrid>
      <StatGrid dense>
        <StatCard label="오늘 대기 p50" value={duration(wait?.p50)} state={waitOk ? "ok" : wait ? "insufficient" : "unsupported"} hint={wait ? `오늘(UTC) 표본 ${num(wait.n)}건` : "오늘 표본 없음"} />
        <StatCard label="오늘 대기 p90" value={duration(wait?.p90)} state={waitOk ? "ok" : wait ? "insufficient" : "unsupported"} hint="메모리 표본 최대 500건" />
        <StatCard label="지금 대기 인원" value={num(s.waitingNow)} state={s.waitingNow === null ? "unsupported" : "ok"} hint="조회 시점" />
        <StatCard label="매칭 실패" value={num(s.failures)} state={first ? "ok" : "pre"} hint="방 생성 실패 등" />
      </StatGrid>
      <div className="adm-dash-row">
        <TimeChart title="일별 매칭 요청 · 성사" subtitle={`${UTC_DAY} · 성사는 만들어진 매치 수`} unit="건" kind="bar"
          series={[{ id: "r", name: "요청", points: v.requests }, { id: "m", name: "성사 매치", points: v.matches }]} csvName="일별매칭" />
        <BarList title="요청 결과" subtitle={`최근 ${days}일 · 각 항목 / 요청 수 (항목끼리 겹칠 수 있음)`} unit="건" sort={false} labelHeader="결과"
          items={first ? outcomes : null} state={first ? undefined : "pre"} total={s.requests >= MIN_N ? s.requests : null} csvName="매칭결과" />
      </div>
      <Heatmap title="시간대별 매칭 수요" unit="건" rows={["요청"]} cols={v.hours} values={v.heat}
        subtitle={`${ZONE_LABEL[zone]} 시각 기준 · 최근 ${days}일(${UTC_DAY}) 합계${s.byHourSince ? ` · ${sinceText(s.byHourSince)}` : ""}`}
        state={s.byHour ? (Object.values(s.byHour).every((x) => !x) ? "empty" : undefined) : "pre"} csvName="시간대별매칭" />
      <NotCollected items={s.missing} />
    </>
  );
}

function Economy({ s, days, first }: { s: StatsReply["economy"]; days: number; first: string | null }) {
  const v = useMemo(() => ({
    coinsIssued: daySeries(days, "utc", s.daily, (r) => r.coinsIssued, first),
    gemsIssued: daySeries(days, "utc", s.daily, (r) => r.gemsIssued, first),
    // spend.* counters started later than issuance: their own start day; a stored day without a spend key is a real 0.
    coinsSpent: daySeries(days, "utc", s.daily, (r) => r.coinsSpent ?? 0, s.spentSince),
    sources: labelled(s.rewardSources, (k) => {
      const [kind, ...rest] = k.split(".");
      const reason = rest.join(".");
      return KIND[kind] ? `${KIND[kind]} · ${REASON[reason] ?? reason}` : k;
    }),
    balance: fixedOrder(Object.keys(s.balanceBuckets).length ? s.balanceBuckets : null, BALANCE_ORDER, (k) => BALANCE_LABEL[k] ?? k),
  }), [s, days, first]);
  const spentState: BlockState = s.spent ? "ok" : "pre";
  const pre = !first;
  return (
    <>
      <StatGrid>
        <StatCard primary icon="economy" label={`코인 발행 · ${days}일`} value={num(s.issued.coins)} state={pre ? "pre" : "ok"} hint="경기·퀘스트·업적 보상" />
        <StatCard primary label={`보석 발행 · ${days}일`} value={num(s.issued.gems)} state={pre ? "pre" : "ok"} />
        <StatCard primary label={`코인 소비 · ${days}일`} value={num(s.spent?.coins)} state={spentState} hint={sinceText(s.spentSince)} />
        <StatCard primary label={`보석 소비 · ${days}일`} value={num(s.spent?.gems)} state={spentState} hint={sinceText(s.spentSince)} />
      </StatGrid>
      <StatGrid dense>
        <StatCard label="운영 보상 코인" value={num(s.issued.adminCoins)} state={s.issued.adminCoins === null ? (pre ? "pre" : "empty") : "ok"} hint="관리자 지급(수령 기준)" />
        <StatCard label="운영 보상 보석" value={num(s.issued.adminGems)} state={s.issued.adminGems === null ? (pre ? "pre" : "empty") : "ok"} />
        <StatCard label="가입 환영 지급" value={num(s.issued.welcomeGrants)} unit="회" state={pre ? "pre" : "ok"} />
        <StatCard label="한 계정 하루 최대 코인" value={num(s.maxCoinsOneAccountOneDay)} state={pre ? "pre" : "ok"} hint="이상 지급 점검용" />
        <StatCard label="원장 불일치 발견" value={num(s.ledgerProblems)} state={s.ledgerProblems === null ? (pre ? "pre" : "empty") : "ok"} tone={s.ledgerProblems ? "danger" : undefined} hint="회원 상세 조회 때 점검한 계정만" />
      </StatGrid>
      <div className="adm-dash-row">
        <TimeChart title="일별 코인 발행 · 소비" subtitle={`${UTC_DAY}${s.spentSince ? ` · 소비는 ${sinceText(s.spentSince)}` : " · 소비는 집계 시작 전"}`} unit="코인" kind="bar"
          series={[{ id: "i", name: "발행", points: v.coinsIssued }, { id: "s", name: "소비", points: v.coinsSpent }]} csvName="일별코인" />
        <TimeChart title="일별 보석 발행" subtitle={UTC_DAY} unit="보석" kind="bar" series={[{ id: "g", name: "보석 발행", points: v.gemsIssued, slot: 2 }]} csvName="일별보석발행" />
      </div>
      <div className="adm-dash-row">
        <BarList title="보상 출처별 지급 횟수" subtitle={`최근 ${days}일 · 경기 유형 · 사유`} unit="회" labelHeader="출처" items={v.sources} state={catState(s.rewardSources, first)} csvName="보상출처" />
        <BarList title="보유 코인 구간(표본)" subtitle="그날 처음 보상을 받은 회원의 잔액 · 전체 회원 분포 아님" unit="명" sort={false} labelHeader="보유 코인" items={v.balance}
          state={catState(s.balanceBuckets, first)} total={v.balance ? v.balance.reduce((a, x) => a + (x.value ?? 0), 0) || null : null} csvName="잔액구간" />
      </div>
      <NotCollected items={s.notes} title="집계 기준과 한계" />
    </>
  );
}

function Items({ s, first }: { s: StatsReply["items"]; first: string | null }) {
  const v = useMemo(() => {
    const tiers: Record<string, { coins: number; gems: number }> = {};
    for (const [k, n] of Object.entries(s.purchasesByTier)) {
      const [tier, cur] = k.split(".");
      const t = (tiers[tier] ??= { coins: 0, gems: 0 });
      if (cur === "gems") t.gems += n; else t.coins += n;
    }
    const order = TIERS.map((t) => t.id as string);
    const rank = (t: string) => (order.includes(t) ? order.indexOf(t) : order.length);
    const tierRows = Object.entries(tiers).sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
    return {
      tierRows,
      purchases: tierRows.reduce((a, [, t]) => a + t.coins + t.gems, 0),
      byItem: labelled(s.purchasesByItem, (k) => k),
      levels: fixedOrder(s.upgradeLevels, Array.from({ length: 20 }, (_, i) => String(i + 1)), (k) => `${k}단계`),
      hands: fixedOrder(s.drawHands, HAND_ORDER, (k) => HAND[k] ?? k),
      slots: labelled(Object.keys(s.slots).length ? s.slots : null, (k) => SLOT[k] ?? k),
    };
  }, [s]);
  const pre = !first;
  type Row = [string, { coins: number; gems: number }];
  const cols: Column<Row>[] = [
    { key: "tier", header: "등급", render: ([t]) => TIER[t] ?? t },
    { key: "coins", header: "코인 구매", align: "right", render: ([, t]) => num(t.coins), sort: ([, t]) => t.coins },
    { key: "gems", header: "보석 구매", align: "right", render: ([, t]) => num(t.gems), sort: ([, t]) => t.gems },
    { key: "sum", header: "합계", align: "right", render: ([, t]) => num(t.coins + t.gems), sort: ([, t]) => t.coins + t.gems },
  ];
  return (
    <>
      <StatGrid>
        <StatCard primary icon="items" label="상품 구매" value={num(v.purchases)} unit="건" state={pre ? "pre" : "ok"} hint="코인 + 보석 구매" />
        <StatCard primary label="강화" value={num(s.upgrades)} unit="회" state={pre ? "pre" : "ok"} />
        <StatCard primary label="뽑기" value={num(s.draws)} unit="회" state={pre ? "pre" : "ok"} />
        <StatCard primary label="뽑기 중복(코인 환급)" value={num(s.drawDuplicates)} unit="회" state={s.drawDuplicates === null ? (pre || !s.draws ? "pre" : "empty") : "ok"}
          hint={s.drawDuplicates !== null && s.draws >= MIN_N ? `뽑기 대비 ${pct(ratio(s.drawDuplicates, s.draws, MIN_N))}` : undefined} />
      </StatGrid>
      <div className="adm-dash-row">
        <BarList title="상품별 구매 순위" subtitle={`상품 ID · ${sinceText(s.since)}`} unit="건" labelHeader="상품 ID" items={v.byItem} state={catState(s.purchasesByItem, s.since)} csvName="상품별구매" />
        <Donut title="등급별 구매" subtitle="코인·보석 구매 합계" unit="건" items={pre ? null : v.tierRows.map(([t, x]) => ({ label: TIER[t] ?? t, value: x.coins + x.gems }))} state={pre ? "pre" : undefined} csvName="등급별구매" />
      </div>
      <Card title="등급·결제 수단별 구매" pad={false}>
        <DataTable columns={cols} rows={pre ? [] : v.tierRows} rowKey={([t]) => t} empty={pre ? "조회 기간에 기록이 없어요(집계 전)." : "구매 기록이 없어요."} dense />
      </Card>
      <div className="adm-dash-row">
        <BarList title="강화 후 단계 분포" unit="회" sort={false} labelHeader="단계" items={v.levels} state={catState(s.upgradeLevels, s.upgradeLevels ? first : null)} csvName="강화단계" />
        <BarList title="뽑기 족보 분포" unit="회" sort={false} labelHeader="족보" items={v.hands} state={catState(s.drawHands, s.drawHands ? first : null)}
          total={v.hands ? v.hands.reduce((a, x) => a + (x.value ?? 0), 0) || null : null} csvName="뽑기족보" />
      </div>
      <BarList title="슬롯 확장 구매" unit="건" labelHeader="슬롯" items={v.slots} state={catState(s.slots, first)} csvName="슬롯구매" />
      <NotCollected items={s.missing} />
    </>
  );
}

function Quests({ s, days, first }: { s: StatsReply["quests"]; days: number; first: string | null }) {
  const v = useMemo(() => ({
    done: daySeries(days, "utc", s.daily, (r) => r.done, first),
    all: daySeries(days, "utc", s.daily, (r) => r.allDaily, first),
    byQuest: labelled(s.byQuest, (k) => QUEST[k] ?? k),
    byAch: labelled(s.byAchievement, (k) => ACH[k] ?? k),
  }), [s, days, first]);
  const pre = !first;
  return (
    <>
      <StatGrid>
        <StatCard primary icon="quests" label={`퀘스트 완료 · ${days}일`} value={num(s.questsDone)} unit="회" state={pre ? "pre" : "ok"} />
        <StatCard primary label="일일 퀘스트 전부 완료" value={num(s.dailyAllDone)} unit="회" state={pre ? "pre" : "ok"} />
        <StatCard primary label="업적 달성" value={num(s.achievements)} unit="회" state={pre ? "pre" : "ok"} />
        <StatCard primary label="퀘스트 교체" value={num(s.rerolls)} unit="회" state={pre ? "pre" : "ok"} />
      </StatGrid>
      <StatGrid dense>
        <StatCard label="일일 전부 완료율(근사)" value={pct(s.dailyAllRate)} state={pre ? "pre" : s.dailyAllRate === null ? "insufficient" : "ok"}
          hint="전부 완료 수(UTC 일) / 같은 기간 DAU 합(KST 일) · 일 기준이 달라 근사값" />
      </StatGrid>
      <TimeChart title="일별 퀘스트 완료" subtitle={UTC_DAY} unit="회" kind="bar"
        series={[{ id: "d", name: "퀘스트 완료", points: v.done }, { id: "a", name: "일일 전부 완료", points: v.all }]} csvName="일별퀘스트" />
      <div className="adm-dash-row">
        <BarList title="퀘스트별 완료" subtitle={`완료 횟수(배정 수는 미집계라 달성률 없음) · ${sinceText(s.since)}`} unit="회" labelHeader="퀘스트" items={v.byQuest} state={catState(s.byQuest, s.since)} csvName="퀘스트별완료" />
        <BarList title="업적별 달성" subtitle={`달성 횟수 · ${sinceText(s.byAchievement ? s.since ?? first : null)}`} unit="회" labelHeader="업적" items={v.byAch} state={catState(s.byAchievement, s.byAchievement ? first : null)} csvName="업적별달성" />
      </div>
      <NotCollected items={s.missing} />
    </>
  );
}

