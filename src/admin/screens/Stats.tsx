import { useMemo, useState, type ReactNode } from "react";
import { useLoad, type Ctx } from "../core";
import { adminApi } from "../admin-client";
import { BarList, Donut, Heatmap, TimeChart, type Cat } from "../ui/charts";
import { Badge, Button, Callout, Card, DataTable, ErrorState, Loading, NotCollected, PageHeader, StatCard, StatGrid, UpdatedAt, type Column } from "../ui/components";
import { dateTime, delta, duration, num, pct, ratio, relative, ZONE_LABEL, type Zone } from "../ui/format";
import { useZone } from "../ui/prefs";
import { firstDay, sumPoints, type BlockState } from "../ui/series";
import { basisText, comparable, RangeControl, rangeLabel, rangeQuery, rangeSeries, useStatsRange, type Quality, type Range } from "./stats-range";
import { menuById } from "../shell/nav";
import { AudienceBar, AudiencePanel, useAudience } from "./audience";
import { ACHIEVEMENTS, QUESTS, TIERS } from "../../economy/live/config";
import "./screens.css";

/**
 * ADMIN-4C·4D statistics (D-493 · D-497), ANALYTICS-1 (D-605–D-607): MatchHub counters summed into KST days (hourly
 * rows since ANALYTICS-1, older UTC day rows labelled as such) returned by GET /api/admin/stats — one request per period change,
 * no polling. Days before the first stored day are "집계 전" (hatched), never 0; counters added later carry their own
 * start day (`*Since`). Ratios use `ratio(a, b, MIN_N)` so a tiny or zero denominator shows "표본 부족", never NaN.
 */
type Section = "matches" | "matching" | "economy" | "items" | "quests";
type Kind = { completed: number; forfeit: number; total: number; completionRate: number | null; forfeitRate: number | null; avgDurationSec: number | null };
type Day<K extends string> = { day: string } & Record<K, number | null>;
type Totals = { days: number; matches: number; completed: number; queue: number; coinsIssued: number; gemsIssued: number; coinsSpent: number | null; gemsSpent: number | null; quests: number; achievements: number; purchases: number; draws: number; upgrades: number };
type LedgerKind = { n: number; coinsIn: number; coinsOut: number; gemsIn: number; gemsOut: number };
type Ledger = {
  finishedAt: number; startedAt: number; indexed: number; accounts: number; absent: number; failed: number; firstDay: string | null;
  totals: { coinsIn: number; coinsOut: number; gemsIn: number; gemsOut: number }; byKind: Record<string, LedgerKind>;
  daily: { day: string; coinsIn: number; coinsOut: number; gemsIn: number; gemsOut: number }[]; notes: string[];
} | null;
type Payout = { n: number; coins: number; gems: number };
type StatsReply = {
  days: number;
  from: string | null;
  /** ANALYTICS-1 (D-605–D-607) */
  range?: { from: string; to: string; days: number; timezone: string };
  previous?: { from: string; to: string };
  generatedAt?: number;
  hourlySince?: string | null;
  quality?: Quality;
  ends?: { since: string | null; byKind: Record<string, Record<string, number>>; playersByKind: Record<string, Record<string, number>> } | null;
  members?: { indexed: number | null; current: { dauSum: number; signups: number; deleted: number; days: number }; previous: { dauSum: number; signups: number; deleted: number; days: number } };
  totals?: { current: Totals; previous: (Totals & { quality: Quality }) | null };
  ledger?: Ledger;
  ledgerPrevious?: Ledger;
  payouts?: { since: string | null; sent: Payout; redeemed: Payout; pendingDeliveries: number; claimed: Payout | null } | null;
  matches: { total: number; daily: Day<"value">[]; byKind: Record<string, Kind>; players: Record<string, number> | null; playersSince: string | null; missing: string[] };
  matching: {
    requests: number; matchedPlayers: number; successRate: number | null; cancels: number; cancelRate: number | null; left: number; expired: number; ghosts: number; failures: number;
    avgWaitMs: number | null; waitToday: { n: number; p50: number | null; p90: number | null } | null; waitingNow: number | null;
    daily: Day<"requests" | "matches">[]; byHour: Record<string, number> | null; byHourSince: string | null; missing: string[];
  };
  economy: {
    issued: { coins: number; gems: number; welcomeGrants: number; adminCoins: number | null; adminGems: number | null; redeemCoins?: number | null; redeemGems?: number | null; offlineCoins?: number | null; dailyContentCoins?: number | null; guestCoins?: number | null; guestGems?: number | null; guestMerges?: number | null };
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
  const [range, setRange] = useStatsRange(`stats.${section}`);
  const { data, error, loading, at, reload } = useLoad<StatsReply>(ctx, `/api/admin/stats?${rangeQuery(range)}`);
  const zone = useZone();
  const [audience, setAudience] = useAudience();
  const first = data ? firstDay(data.matches.daily) ?? data.from : null;
  // the server answered for this range (clamped to today); older servers answer the last N UTC days
  const shown: Range = data?.range ? { ...range, from: data.range.from, to: data.range.to } : range;
  const label = rangeLabel(shown);
  const basis = basisText(data?.quality, data?.hourlySince);
  const cmp = comparable(data?.quality, data?.totals?.previous?.quality);
  const p: Common = { range: shown, label, basis, first, cmp, prev: cmp ? data?.totals?.previous ?? null : null, cur: data?.totals?.current ?? null };
  const body: Record<Section, (d: StatsReply) => ReactNode> = {
    matches: (d) => <Matches s={d.matches} ends={d.ends ?? null} {...p} />,
    matching: (d) => <Matching s={d.matching} zone={zone} {...p} />,
    economy: (d) => <Economy s={d.economy} ledger={d.ledger ?? null} ledgerPrev={d.ledgerPrevious ?? null} payouts={d.payouts ?? null} ctx={ctx} onScanned={reload} {...p} />,
    items: (d) => <Items s={d.items} {...p} />,
    quests: (d) => <Quests s={d.quests} {...p} />,
  };
  return (
    <>
      <PageHeader title={TITLES[section]} description={menuById(section)?.description}
        meta={<UpdatedAt at={data?.generatedAt ?? at} basis={`경기 서버 카운터 · ${basis} · ${label} · ${first ? `조회 기간 첫 기록 ${first}` : "조회 기간에 기록 없음"}`} />}
        actions={<><RangeControl value={range} onChange={setRange} /><Button icon="refresh" loading={loading && !!data} onClick={reload}>새로고침</Button></>} />
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : !data ? <Loading rows={6} /> : (
        <>
          {!first && <Callout tone="info" title="이 기간에는 집계된 기록이 없어요">집계 시작 전이거나 활동이 없던 기간이라 0으로 그리지 않고 빗금(집계 전)으로 표시해요.</Callout>}
          {data.quality && data.quality.utcDays > 0 && <Callout tone="warn" title="일부 날짜는 이전 UTC 일 기준이에요">{`${data.hourlySince ?? "시간 단위 집계"} 이전 ${data.quality.utcDays}일은 예전 방식(UTC 0시 기준 하루, 최대 10분 메모리 보관)으로 저장돼 있어 KST로 나눌 수 없어요. 같은 날짜 칸에 그대로 보여 주고, 이전 기간 비교에서는 빼요. 이 날짜들은 유실된 집계가 있을 수 있어요.`}</Callout>}
          <AudienceBar value={audience} onChange={setAudience} />
          {audience !== "guest" && body[section](data)}
          {(section === "matches" || section === "economy" || audience === "guest") && (
            <AudiencePanel ctx={ctx} audience={audience} query={rangeQuery(range)}
              stats={{ members: data.members ? { ...data.members.current } : null, economy: { coins: data.economy.issued.coins, gems: data.economy.issued.gems, guestCoins: data.economy.issued.guestCoins ?? null, guestGems: data.economy.issued.guestGems ?? null, guestMerges: data.economy.issued.guestMerges ?? null, offlineCoins: data.economy.issued.offlineCoins ?? null } }} />
          )}
          {audience === "guest" && <Callout tone="info" title="이 화면의 서버 기록은 회원 계정 기준이에요">경기·매칭·상점·퀘스트 통계는 로그인 회원의 서버 기록이라 비로그인 구분이 없어요. 비로그인 이용은 위 요약과 ‘이용 행동’(기기 보고)에서 볼 수 있어요.</Callout>}
          <p className="ui-muted">
            날짜는 KST(UTC+9) 하루 기준이에요({basis}). 집계 시작 전 날짜는 0이 아니라 "집계 전"(빗금)으로, 기록이 없던 날은 실제 0으로 표시해요.
            비율과 분위수는 표본 {MIN_N}건 미만이면 "표본 부족"으로 표시해요. 이전 기간 비교({data.previous ? `${data.previous.from} ~ ${data.previous.to}` : "직전 같은 길이"})는 두 기간 모두 KST 정확 집계일 때만 보여요.
          </p>
        </>
      )}
    </>
  );
}

type Common = { range: Range; label: string; basis: string; first: string | null; cmp: boolean; prev: Totals | null; cur: Totals | null };
const change = (c: Common, k: keyof Totals) => (c.cmp && c.cur && c.prev ? delta(c.cur[k] as number | null, c.prev[k] as number | null) : null);
const changeHint = (c: Common, d: number | null, fallback?: string) => (d !== null ? "이전 같은 기간 대비" : c.cmp ? "이전 기간 값이 0이라 비교 안 함" : fallback ?? "이전 기간 비교는 두 기간 모두 정확 집계일 때만");

const END: Record<string, string> = { completed: "정상 완료", resign: "기권", left: "이탈(연결 끊김)", timeout: "시간 초과", forfeit: "기권(사유 미상)" };
function Matches({ s, ends, ...c }: { s: StatsReply["matches"]; ends: StatsReply["ends"] | null } & Common) {
  const { range, label, first } = c;
  const v = useMemo(() => {
    const kinds = Object.entries(s.byKind);
    const completed = kinds.reduce((a, [, k]) => a + k.completed, 0), forfeit = kinds.reduce((a, [, k]) => a + k.forfeit, 0);
    const durSec = kinds.reduce((a, [, k]) => a + (k.avgDurationSec ?? 0) * k.completed, 0);
    const daily = rangeSeries(range, s.daily, (r) => r.value, first);
    return {
      kinds, completed, forfeit, total: completed + forfeit, daily,
      completion: ratio(completed, completed + forfeit, MIN_N), forfeitRate: ratio(forfeit, completed + forfeit, MIN_N),
      avgSec: ratio(durSec, completed, MIN_N),
      players: fixedOrder(s.players, Array.from({ length: 20 }, (_, i) => String(i + 1)), (k) => `${k}명`),
    };
  }, [s, range, first]);
  const [total, totalState] = known(first, sumPoints(v.daily));
  const endRows = useMemo(() => {
    if (!ends) return null;
    const out: Record<string, number> = {};
    for (const k of Object.values(ends.byKind)) for (const [r, n] of Object.entries(k)) out[r] = (out[r] ?? 0) + n;
    return ["completed", "resign", "left", "timeout", "forfeit"].filter((r) => r in out).map((r) => ({ label: END[r] ?? r, value: out[r] }));
  }, [ends]);
  const matchDelta = change(c, "matches");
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
        <StatCard primary icon="match" label={`종료 경기 · ${label}`} value={num(total)} state={totalState} delta={matchDelta} hint={changeHint(c, matchDelta, "정상 완료 + 기권")} />
        <StatCard primary label="경기 완료율" value={pct(v.completion)} state={first ? (v.completion === null ? "insufficient" : "ok") : "pre"} hint="정상 완료 / 종료 경기" />
        <StatCard primary label="기권율" value={pct(v.forfeitRate)} state={first ? (v.forfeitRate === null ? "insufficient" : "ok") : "pre"} hint="기권 / 종료 경기" />
        <StatCard primary label="평균 경기 시간" value={duration((v.avgSec ?? 0) * 1000)} state={first ? (v.avgSec === null ? "insufficient" : "ok") : "pre"} hint="정상 완료 경기 기준" />
      </StatGrid>
      <div className="adm-dash-row">
        <TimeChart title="일별 종료 경기" subtitle={c.basis} unit="경기" kind="bar" series={[{ id: "m", name: "종료 경기", points: v.daily }]} csvName="일별종료경기" />
        <Donut title="경기 유형" subtitle={`${label} 합계`} unit="경기" items={first ? v.kinds.map(([k, x]) => ({ label: KIND[k] ?? k, value: x.total })) : null} state={first ? undefined : "pre"} csvName="경기유형" />
      </div>
      <div className="adm-dash-row">
        <Donut title="경기 종료 사유" subtitle={ends?.since ? `${label} 합계 · 사유별 집계는 ${ends.since}부터(이전은 완료·기권만)` : `${label} 합계 · 사유별 집계 시작 전이라 완료·기권만`} unit="경기" centerLabel="종료 경기"
          items={endRows ?? (first ? [{ label: "정상 완료", value: v.completed }, { label: "기권", value: v.forfeit }] : null)} state={first || endRows ? undefined : "pre"} csvName="종료사유" />
        <BarList title="참가 인원 분포" subtitle={s.playersSince ? `${sinceText(s.playersSince)} · 경기당 참가 인원` : "경기당 참가 인원"} unit="경기" sort={false} labelHeader="참가 인원"
          items={v.players} state={catState(s.players, s.playersSince ?? (s.players ? first : null))} total={v.players ? v.players.reduce((a, x) => a + (x.value ?? 0), 0) || null : null} csvName="참가인원" />
      </div>
      <Card title="유형별 경기" description={`${label} · 완료율·평균 시간은 ${MIN_N}경기 이상일 때만 표시`} pad={false}>
        <DataTable columns={cols} rows={first ? v.kinds : []} rowKey={([k]) => k} empty="조회 기간에 기록이 없어요(집계 전)." dense />
      </Card>
      <NotCollected items={s.missing} />
    </>
  );
}

function Matching({ s, zone, ...c }: { s: StatsReply["matching"]; zone: Zone } & Common) {
  const { range, label, first } = c;
  const v = useMemo(() => {
    const matched = Math.min(s.matchedPlayers, s.requests);
    const hours = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
    // byHour keys are UTC hours. Hour-of-day shifts exactly (+9h for KST); the summed window is the selected KST days.
    const utcHour = (h: number) => String(zone === "kst" ? (h + 15) % 24 : h).padStart(2, "0");
    return {
      matched,
      success: ratio(matched, s.requests, MIN_N), cancel: ratio(s.cancels, s.requests, MIN_N),
      requests: rangeSeries(range, s.daily, (r) => r.requests, first),
      matches: rangeSeries(range, s.daily, (r) => r.matches, first),
      hours,
      heat: s.byHour ? [hours.map((_, h) => s.byHour?.[utcHour(h)] ?? 0)] : [hours.map(() => null)],
    };
  }, [s, range, first, zone]);
  const reqDelta = change(c, "queue");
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
        <StatCard primary icon="matching" label={`매칭 요청 · ${label}`} value={num(req)} state={reqState} delta={reqDelta} hint={changeHint(c, reqDelta, "대기열 참가 수")} />
        <StatCard primary label="성사율" value={pct(v.success)} state={first ? (v.success === null ? "insufficient" : "ok") : "pre"} hint="매칭된 인원 / 요청" />
        <StatCard primary label="취소율" value={pct(v.cancel)} state={first ? (v.cancel === null ? "insufficient" : "ok") : "pre"} hint="취소 / 요청" />
        <StatCard primary label="평균 대기" value={duration(s.avgWaitMs)} state={first ? (avgOk ? "ok" : "insufficient") : "pre"} hint={`${label} · 매칭된 요청 기준`} />
      </StatGrid>
      <StatGrid dense>
        <StatCard label="오늘 대기 p50" value={duration(wait?.p50)} state={waitOk ? "ok" : wait ? "insufficient" : "unsupported"} hint={wait ? `오늘(UTC) 표본 ${num(wait.n)}건` : "오늘 표본 없음"} />
        <StatCard label="오늘 대기 p90" value={duration(wait?.p90)} state={waitOk ? "ok" : wait ? "insufficient" : "unsupported"} hint="메모리 표본 최대 500건" />
        <StatCard label="지금 대기 인원" value={num(s.waitingNow)} state={s.waitingNow === null ? "unsupported" : "ok"} hint="조회 시점" />
        <StatCard label="매칭 실패" value={num(s.failures)} state={first ? "ok" : "pre"} hint="방 생성 실패 등" />
      </StatGrid>
      <div className="adm-dash-row">
        <TimeChart title="일별 매칭 요청 · 성사" subtitle={`${c.basis} · 성사는 만들어진 매치 수`} unit="건" kind="bar"
          series={[{ id: "r", name: "요청", points: v.requests }, { id: "m", name: "성사 매치", points: v.matches }]} csvName="일별매칭" />
        <BarList title="요청 결과" subtitle={`${label} · 각 항목 / 요청 수 (항목끼리 겹칠 수 있음)`} unit="건" sort={false} labelHeader="결과"
          items={first ? outcomes : null} state={first ? undefined : "pre"} total={s.requests >= MIN_N ? s.requests : null} csvName="매칭결과" />
      </div>
      <Heatmap title="시간대별 매칭 수요" unit="건" rows={["요청"]} cols={v.hours} values={v.heat}
        subtitle={`${ZONE_LABEL[zone]} 시각 기준 · ${label} 합계${s.byHourSince ? ` · ${sinceText(s.byHourSince)}` : ""}`}
        state={s.byHour ? (Object.values(s.byHour).every((x) => !x) ? "empty" : undefined) : "pre"} csvName="시간대별매칭" />
      <NotCollected items={s.missing} />
    </>
  );
}

const LEDGER_KIND: Record<string, string> = {
  match: "경기 보상", quest: "퀘스트", "quest-bonus": "퀘스트 보너스", achievement: "업적", welcome: "가입 보상", event: "이벤트", "daily-bonus": "일일 보너스",
  attendance: "출석", "activity-streak": "연속 활동", "weekly-streak": "주간 연속", operator: "운영 보상", suggestion: "제안 채택 보상", "redeem-code": "교환 코드",
  purchase: "상품 구매", draw: "뽑기", "draw-duplicate": "뽑기 중복 환급", upgrade: "강화", slot: "슬롯 확장", "guest-merge": "게스트 재화 연결", "guest-merge-out": "게스트 재화 이동",
};
const SCAN_STALE_MS = 24 * 3_600_000;

function Economy({ s, ledger, ledgerPrev, payouts, ctx, onScanned, ...c }: { s: StatsReply["economy"]; ledger: Ledger; ledgerPrev: Ledger; payouts: StatsReply["payouts"] | null; ctx: Ctx; onScanned: () => void } & Common) {
  const { range, label, first } = c;
  const v = useMemo(() => ({
    coinsIssued: rangeSeries(range, s.daily, (r) => r.coinsIssued, first),
    gemsIssued: rangeSeries(range, s.daily, (r) => r.gemsIssued, first),
    // spend.* counters started later than issuance: their own start day; a stored day without a spend key is a real 0.
    coinsSpent: rangeSeries(range, s.daily, (r) => r.coinsSpent ?? 0, s.spentSince),
    sources: labelled(s.rewardSources, (k) => {
      const [kind, ...rest] = k.split(".");
      const reason = rest.join(".");
      return KIND[kind] ? `${KIND[kind]} · ${REASON[reason] ?? reason}` : k;
    }),
    balance: fixedOrder(Object.keys(s.balanceBuckets).length ? s.balanceBuckets : null, BALANCE_ORDER, (k) => BALANCE_LABEL[k] ?? k),
  }), [s, range, first]);
  const spentState: BlockState = s.spent ? "ok" : "pre";
  const pre = !first;
  const issuedDelta = change(c, "coinsIssued"), spentDelta = change(c, "coinsSpent");
  return (
    <>
      <StatGrid>
        <StatCard primary icon="economy" label={`코인 발행 · ${label}`} value={num(s.issued.coins)} state={pre ? "pre" : "ok"} delta={issuedDelta} hint={changeHint(c, issuedDelta, "서버 카운터 · 경기·퀘스트·업적·출석·운영 보상 등")} />
        <StatCard primary label={`보석 발행 · ${label}`} value={num(s.issued.gems)} state={pre ? "pre" : "ok"} />
        <StatCard primary label={`코인 소비 · ${label}`} value={num(s.spent?.coins)} state={spentState} delta={spentDelta} hint={changeHint(c, spentDelta, sinceText(s.spentSince))} />
        <StatCard primary label={`보석 소비 · ${label}`} value={num(s.spent?.gems)} state={spentState} hint={sinceText(s.spentSince)} />
      </StatGrid>
      <StatGrid dense>
        <StatCard label="운영 보상 코인(수령)" value={num(s.issued.adminCoins)} state={s.issued.adminCoins == null ? (pre ? "pre" : "empty") : "ok"} hint="회원이 받은 운영·제안 보상" />
        <StatCard label="운영 보상 보석(수령)" value={num(s.issued.adminGems)} state={s.issued.adminGems == null ? (pre ? "pre" : "empty") : "ok"} />
        <StatCard label="교환 코드 코인" value={num(s.issued.redeemCoins)} state={s.issued.redeemCoins == null ? (pre ? "pre" : "empty") : "ok"} />
        <StatCard label="일일 퍼즐·도전 코인" value={num(s.issued.dailyContentCoins)} state={s.issued.dailyContentCoins == null ? (pre ? "pre" : "empty") : "ok"} hint="출처 daily-content (퍼즐 첫 정답·무료 도전 완료)" />
        <StatCard label="가입 환영 지급" value={num(s.issued.welcomeGrants)} unit="회" state={pre ? "pre" : "ok"} />
        <StatCard label="게스트 지갑 코인 발행" value={num(s.issued.guestCoins)} state={s.issued.guestCoins == null ? (pre ? "pre" : "empty") : "ok"} hint="회원 발행과 별도" />
        <StatCard label="한 계정 하루 최대 코인" value={num(s.maxCoinsOneAccountOneDay)} state={pre ? "pre" : "ok"} hint="이상 지급 점검용" />
        <StatCard label="원장 불일치 발견" value={num(s.ledgerProblems)} state={s.ledgerProblems === null ? (pre ? "pre" : "empty") : "ok"} tone={s.ledgerProblems ? "danger" : undefined} hint="회원 상세 조회 때 점검한 계정만" />
      </StatGrid>
      <LedgerCard ledger={ledger} prev={ledgerPrev} counters={{ coinsIn: s.issued.coins, coinsOut: s.spent?.coins ?? null, exact: c.basis.startsWith("KST 일 단위(정확)") }} label={label} ctx={ctx} onScanned={onScanned} />
      {payouts && <PayoutCard p={payouts} label={label} />}
      <div className="adm-dash-row">
        <TimeChart title="일별 코인 발행 · 소비" subtitle={`${c.basis}${s.spentSince ? ` · 소비는 ${sinceText(s.spentSince)}` : " · 소비는 집계 시작 전"}`} unit="코인" kind="bar"
          series={[{ id: "i", name: "발행", points: v.coinsIssued }, { id: "s", name: "소비", points: v.coinsSpent }]} csvName="일별코인" />
        <TimeChart title="일별 보석 발행" subtitle={c.basis} unit="보석" kind="bar" series={[{ id: "g", name: "보석 발행", points: v.gemsIssued, slot: 2 }]} csvName="일별보석발행" />
      </div>
      <div className="adm-dash-row">
        <BarList title="보상 출처별 지급 횟수" subtitle={`${label} · 경기 유형 · 사유`} unit="회" labelHeader="출처" items={v.sources} state={catState(s.rewardSources, first)} csvName="보상출처" />
        <BarList title="보유 코인 구간(표본)" subtitle="그날 처음 보상을 받은 회원의 잔액 · 전체 회원 분포 아님" unit="명" sort={false} labelHeader="보유 코인" items={v.balance}
          state={catState(s.balanceBuckets, first)} total={v.balance ? v.balance.reduce((a, x) => a + (x.value ?? 0), 0) || null : null} csvName="잔액구간" />
      </div>
      <NotCollected items={s.notes} title="집계 기준과 한계" />
    </>
  );
}

/**
 * ANALYTICS-1 (D-607): totals re-added from the accounts' own ledgers (exact, retroactive), next to the live counters.
 * Running it reads every indexed account once (read only, 20 accounts per request) and replaces the stored totals.
 */
function LedgerCard({ ledger, prev, counters, label, ctx, onScanned }: { ledger: Ledger; prev: Ledger; counters: { coinsIn: number; coinsOut: number | null; exact: boolean }; label: string; ctx: Ctx; onScanned: () => void }) {
  const zone = useZone();
  const [run, setRun] = useState<{ accounts: number; total: number; error?: string } | null>(null);
  const scan = async () => {
    setRun({ accounts: 0, total: 0 });
    try {
      let r = await adminApi<{ done: boolean; job?: string; scan: { accounts: number; absent: number; failed: number; total: number } }>(ctx.server, "/api/admin/stats/ledger-scan", { restart: true });
      for (let i = 0; !r.done && i < 500; i++) {
        setRun({ accounts: r.scan.accounts + r.scan.absent + r.scan.failed, total: r.scan.total });
        r = await adminApi(ctx.server, "/api/admin/stats/ledger-scan", { job: r.job });
      }
      setRun(null);
      onScanned();
    } catch (e) {
      setRun({ accounts: 0, total: 0, error: (e as Error).message || "원장 대조를 끝내지 못했어요." });
    }
  };
  const stale = !!ledger && Date.now() - ledger.finishedAt > SCAN_STALE_MS;
  const rows = ledger ? Object.entries(ledger.byKind).sort((a, b) => b[1].coinsIn + b[1].coinsOut - (a[1].coinsIn + a[1].coinsOut)) : [];
  type Row = [string, LedgerKind];
  const cols: Column<Row>[] = [
    { key: "kind", header: "원장 종류", render: ([k]) => LEDGER_KIND[k] ?? k },
    { key: "n", header: "건수", align: "right", render: ([, x]) => num(x.n), sort: ([, x]) => x.n },
    { key: "ci", header: "코인 지급", align: "right", render: ([, x]) => num(x.coinsIn), sort: ([, x]) => x.coinsIn },
    { key: "co", header: "코인 차감", align: "right", render: ([, x]) => num(x.coinsOut), sort: ([, x]) => x.coinsOut },
    { key: "gi", header: "보석 지급", align: "right", hideBelow: "md", render: ([, x]) => num(x.gemsIn), sort: ([, x]) => x.gemsIn },
    { key: "go", header: "보석 차감", align: "right", hideBelow: "md", render: ([, x]) => num(x.gemsOut), sort: ([, x]) => x.gemsOut },
  ];
  const diff = ledger && counters.exact ? counters.coinsIn - ledger.totals.coinsIn : null;
  const prevDelta = ledger && prev ? delta(ledger.totals.coinsIn, prev.totals.coinsIn) : null;
  return (
    <Card title="원장 대조(계정 원장 기준)" pad={false}
      description={ledger ? `마지막 대조 ${dateTime(ledger.finishedAt, zone)} (${relative(ledger.finishedAt)}) · 색인 회원 ${num(ledger.indexed)}명 중 ${num(ledger.accounts)}명 원장 · ${label}${ledger.firstDay ? ` · 원장 첫 기록 ${ledger.firstDay}` : ""}` : "아직 실행한 적 없음 · 계정 원장을 읽어 지급·차감을 날짜·종류별로 다시 더해요(읽기 전용)"}
      actions={<>
        {stale && <Badge tone="warn" icon>집계 지연(24시간 이상)</Badge>}
        {ledger && (ledger.failed > 0 ? <Badge tone="danger" icon>{`읽기 실패 ${ledger.failed}명`}</Badge> : null)}
        <Button size="sm" icon="refresh" loading={!!run && !run.error} onClick={scan}>{run && !run.error ? `대조 중 ${run.accounts}/${run.total || "…"}` : "원장 대조 실행"}</Button>
      </>}>
      {run?.error && <Callout tone="danger" title="원장 대조 실패">{run.error}</Callout>}
      {!ledger ? <p className="ui-muted" style={{ padding: "0 16px 16px" }}>대조 전에는 이 표가 비어 있어요(0이 아니라 집계 전). 서버 카운터는 위 카드에 그대로 보여요.</p> : (
        <>
          <StatGrid dense>
            <StatCard label={`원장 코인 지급 · ${label}`} value={num(ledger.totals.coinsIn)} delta={prevDelta} hint={prevDelta !== null ? "이전 같은 기간 원장 대비" : "계정 원장 합계"} />
            <StatCard label={`원장 코인 차감 · ${label}`} value={num(ledger.totals.coinsOut)} />
            <StatCard label={`원장 보석 지급 · ${label}`} value={num(ledger.totals.gemsIn)} />
            <StatCard label={`원장 보석 차감 · ${label}`} value={num(ledger.totals.gemsOut)} />
            <StatCard label="카운터 − 원장(코인 지급)" value={diff === null ? null : (diff > 0 ? "+" : "") + num(diff)} state={diff === null ? "unsupported" : "ok"} tone={diff ? "warn" : undefined}
              hint={diff === null ? "기간 전체가 KST 정확 집계일 때만 비교" : "음수 = 카운터 누락 · 양수 = 탈퇴·미색인 계정 또는 대조 이후 발행"} />
          </StatGrid>
          <DataTable columns={cols} rows={rows} rowKey={([k]) => k} empty="이 기간의 원장 기록이 없어요(실제 0)." dense />
          <NotCollected items={ledger.notes} title="원장 대조 기준" />
        </>
      )}
    </Card>
  );
}

/** Operator payouts (D-606): what the operator sent (mailbox deliveries, codes used) vs what members claimed. */
function PayoutCard({ p, label }: { p: NonNullable<StatsReply["payouts"]>; label: string }) {
  return (
    <Card title={`운영 지급 · 수령 · ${label}`} description={p.since ? `관리자 기록 ${p.since}부터 · 지급은 우편함 전달 기준, 수령은 회원이 받은 기준` : "관리자 지급 기록 없음"}>
      <StatGrid dense>
        <StatCard label="우편함 지급(전달)" value={num(p.sent.n)} unit="건" hint={`코인 ${num(p.sent.coins)} · 보석 ${num(p.sent.gems)}`} />
        <StatCard label="운영 보상 수령" value={p.claimed ? num(p.claimed.n) : null} unit="건" state={p.claimed ? "ok" : "empty"} hint={p.claimed ? `코인 ${num(p.claimed.coins)} · 보석 ${num(p.claimed.gems)}` : "이 기간 수령 기록 없음"} />
        <StatCard label="교환 코드 사용" value={num(p.redeemed.n)} unit="건" hint={`코인 ${num(p.redeemed.coins)} · 보석 ${num(p.redeemed.gems)}`} />
        <StatCard label="전달 대기·재시도" value={num(p.pendingDeliveries)} unit="건" hint="지금 기준" tone={p.pendingDeliveries ? "warn" : undefined} />
      </StatGrid>
    </Card>
  );
}

function Items({ s, ...c }: { s: StatsReply["items"] } & Common) {
  const { first, label } = c;
  const buyDelta = change(c, "purchases");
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
        <StatCard primary icon="items" label={`상품 구매 · ${label}`} value={num(v.purchases)} unit="건" state={pre ? "pre" : "ok"} delta={buyDelta} hint={changeHint(c, buyDelta, "코인 + 보석 구매")} />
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

function Quests({ s, ...c }: { s: StatsReply["quests"] } & Common) {
  const { range, label, first } = c;
  const doneDelta = change(c, "quests");
  const v = useMemo(() => ({
    done: rangeSeries(range, s.daily, (r) => r.done, first),
    all: rangeSeries(range, s.daily, (r) => r.allDaily, first),
    byQuest: labelled(s.byQuest, (k) => QUEST[k] ?? k),
    byAch: labelled(s.byAchievement, (k) => ACH[k] ?? k),
  }), [s, range, first]);
  const pre = !first;
  return (
    <>
      <StatGrid>
        <StatCard primary icon="quests" label={`퀘스트 완료 · ${label}`} value={num(s.questsDone)} unit="회" state={pre ? "pre" : "ok"} delta={doneDelta} hint={changeHint(c, doneDelta, "온라인·오프라인 검증 경기 포함")} />
        <StatCard primary label="일일 퀘스트 전부 완료" value={num(s.dailyAllDone)} unit="회" state={pre ? "pre" : "ok"} />
        <StatCard primary label="업적 달성" value={num(s.achievements)} unit="회" state={pre ? "pre" : "ok"} />
        <StatCard primary label="퀘스트 교체" value={num(s.rerolls)} unit="회" state={pre ? "pre" : "ok"} />
      </StatGrid>
      <StatGrid dense>
        <StatCard label="일일 전부 완료율(근사)" value={pct(s.dailyAllRate)} state={pre ? "pre" : s.dailyAllRate === null ? "insufficient" : "ok"}
          hint="전부 완료 수 / 같은 기간 DAU 합(둘 다 KST 일) · 하루 여러 번 활동해도 DAU는 1이라 근사값" />
      </StatGrid>
      <TimeChart title="일별 퀘스트 완료" subtitle={c.basis} unit="회" kind="bar"
        series={[{ id: "d", name: "퀘스트 완료", points: v.done }, { id: "a", name: "일일 전부 완료", points: v.all }]} csvName="일별퀘스트" />
      <div className="adm-dash-row">
        <BarList title="퀘스트별 완료" subtitle={`완료 횟수(배정 수는 미집계라 달성률 없음) · ${sinceText(s.since)}`} unit="회" labelHeader="퀘스트" items={v.byQuest} state={catState(s.byQuest, s.since)} csvName="퀘스트별완료" />
        <BarList title="업적별 달성" subtitle={`달성 횟수 · ${sinceText(s.byAchievement ? s.since ?? first : null)}`} unit="회" labelHeader="업적" items={v.byAch} state={catState(s.byAchievement, s.byAchievement ? first : null)} csvName="업적별달성" />
      </div>
      <NotCollected items={s.missing} />
    </>
  );
}

