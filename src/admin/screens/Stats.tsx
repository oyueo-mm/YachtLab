import { useState, type ReactNode } from "react";
import { useLoad, type Ctx } from "../core";
import { Head, Tiles, Msg, Table, fmt, pct, Period, dist, Unavailable, Bars } from "./kit";

export function Stats({ ctx, section }: { ctx: Ctx; section: "matches" | "matching" | "economy" | "items" | "quests" }) {
  const [days, setDays] = useState(30);
  const { data, error } = useLoad<any>(ctx, `/api/admin/stats?days=${days}`);
  const titles = { matches: "경기 통계", matching: "매칭 통계", economy: "경제 통계", items: "상품 통계", quests: "퀘스트·업적 통계" };
  const s = data?.[section];
  return (
    <>
      <Head title={titles[section]} note="운영 카운터(일 단위 UTC, 120일 보관) 기준. ADMIN-1 이후 추가된 항목은 배포일부터 집계돼요."><Period value={days} onChange={setDays} /></Head>
      <Msg error={error} loading={!data} />
      {s && section === "matches" && <>
        <Tiles items={[["경기 수", fmt(s.total)], ...Object.entries(s.byKind).map(([k, v]: [string, any]) => [{ random: "무작위", friend: "친구", ai: "AI" }[k] ?? k, fmt(v.total), `완료 ${pct(v.completionRate)} · 기권 ${pct(v.forfeitRate)} · 평균 ${v.avgDurationSec === null ? "미집계" : Math.round(v.avgDurationSec / 60) + "분"}`] as [string, ReactNode, string])]} />
        <Bars title="일별 종료 경기" data={s.daily.map((d: any) => ({ label: d.day, value: d.value }))} />
        <Bars title={`참가 인원 분포${s.playersSince ? ` (${s.playersSince}부터)` : ""}`} data={dist(s.players)} unit="경기" />
        {!s.players && <p className="adm-muted">참가 인원 분포: 미집계(ADMIN-1 배포 이후부터 집계)</p>}
        <Unavailable items={s.missing} />
      </>}
      {s && section === "matching" && <>
        <Tiles items={[["매칭 요청", fmt(s.requests)], ["성사율", pct(s.successRate)], ["취소율", pct(s.cancelRate)], ["평균 대기", s.avgWaitMs === null ? "미집계" : (s.avgWaitMs / 1000).toFixed(1) + "초"], ["오늘 대기 p50 / p90", s.waitToday?.n ? `${(s.waitToday.p50 / 1000).toFixed(1)}초 / ${(s.waitToday.p90 / 1000).toFixed(1)}초` : "미집계"], ["시간 초과·이탈", `${fmt(s.expired)} · ${fmt(s.left)}`]]} />
        <Bars title="일별 매칭 요청" data={s.daily.map((d: any) => ({ label: d.day, value: d.requests }))} />
        <Bars title={`시간대별 요청(UTC)${s.byHourSince ? ` · ${s.byHourSince}부터` : ""}`} data={s.byHour ? Array.from({ length: 24 }, (_, h) => ({ label: String(h).padStart(2, "0") + "시", value: s.byHour[String(h).padStart(2, "0")] ?? 0 })) : []} />
        {!s.byHour && <p className="adm-muted">시간대별 수요: 미집계(ADMIN-1 배포 이후부터 집계)</p>}
        <Unavailable items={s.missing} />
      </>}
      {s && section === "economy" && <>
        <Tiles items={[["코인 발행(경기·퀘스트·업적)", fmt(s.issued.coins)], ["보석 발행", fmt(s.issued.gems)], ["운영 보상 지급(코인)", fmt(s.issued.adminCoins)], ["코인 소비", fmt(s.spent?.coins)], ["보석 소비", fmt(s.spent?.gems)], ["원장 불일치 발견", fmt(s.ledgerProblems)], ["한 계정 하루 최대 코인", fmt(s.maxCoinsOneAccountOneDay)]]} />
        <Bars title="일별 코인 발행" data={s.daily.map((d: any) => ({ label: d.day, value: d.coinsIssued }))} />
        <Bars title="일별 코인 소비" data={s.daily.map((d: any) => ({ label: d.day, value: d.coinsSpent }))} />
        <h2 className="adm-h2">보상 출처별 지급 횟수</h2>
        <Table cols={["출처", "횟수"]} rows={dist(s.rewardSources).map((r) => [r.label, fmt(r.value)])} />
        <Bars title="보유 잔액 구간(표본)" data={dist(s.balanceBuckets)} unit="명" />
        <Unavailable items={s.notes} />
      </>}
      {s && section === "items" && <>
        <Tiles items={[["강화", fmt(s.upgrades)], ["뽑기", fmt(s.draws)], ["뽑기 중복", fmt(s.drawDuplicates)]]} />
        <h2 className="adm-h2">등급·결제수단별 구매</h2>
        <Table cols={["등급.결제", "구매 수"]} rows={dist(s.purchasesByTier).map((r) => [r.label, fmt(r.value)])} />
        <h2 className="adm-h2">상품별 구매{s.since ? ` (${s.since}부터)` : ""}</h2>
        {s.purchasesByItem ? <Table cols={["상품 ID", "구매 수"]} rows={Object.entries(s.purchasesByItem as Record<string, number>).sort((a, b) => b[1] - a[1]).slice(0, 50).map(([k, v]) => [k, fmt(v)])} /> : <p className="adm-muted">미집계(ADMIN-1 배포 이후부터 집계)</p>}
        <Bars title="강화 후 단계 분포" data={dist(s.upgradeLevels)} unit="회" />
        <Bars title="뽑기 족보 분포" data={dist(s.drawHands)} unit="회" />
        <Unavailable items={s.missing} />
      </>}
      {s && section === "quests" && <>
        <Tiles items={[["퀘스트 완료", fmt(s.questsDone)], ["일일 전부 완료", fmt(s.dailyAllDone)], ["일일 전부 완료율(DAU 대비)", pct(s.dailyAllRate)], ["퀘스트 교체", fmt(s.rerolls)], ["업적 달성", fmt(s.achievements)]]} />
        <Bars title="일별 퀘스트 완료" data={s.daily.map((d: any) => ({ label: d.day, value: d.done }))} />
        <h2 className="adm-h2">퀘스트별 완료</h2>
        {s.byQuest ? <Table cols={["퀘스트", "완료"]} rows={dist(s.byQuest).map((r) => [r.label, fmt(r.value)])} /> : <p className="adm-muted">미집계(ADMIN-1 배포 이후부터 집계)</p>}
        <h2 className="adm-h2">업적별 달성</h2>
        {s.byAchievement ? <Table cols={["업적", "달성"]} rows={dist(s.byAchievement).map((r) => [r.label, fmt(r.value)])} /> : <p className="adm-muted">미집계(ADMIN-1 배포 이후부터 집계)</p>}
        <Unavailable items={s.missing} />
      </>}
    </>
  );
}
