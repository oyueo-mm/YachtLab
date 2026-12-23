import { useMemo } from "react";
import { type Ctx, useLoad } from "../core";
import { Badge, Callout, Card, DataTable, Segmented } from "../ui/components";
import { pct } from "../ui/format";
import { useSavedFilter } from "../ui/prefs";
import { audienceRows, pick, type Audience, type AudienceInput, type Basis, type Row } from "./audience-model";
import type { StatRow } from "./behavior-model";

/**
 * AUDIENCE-1: 전체·비로그인·로그인 selector shared by the statistics screens (saved as one filter, so 이용 행동 follows
 * it) and a side-by-side summary. Member figures are account based and server verified; non-login figures are
 * browser based (PLAY_STATS, client-reported, a consenting sample) plus guest-wallet counters. They are never summed
 * unless both sides count the same independent unit.
 */
const nf = new Intl.NumberFormat("ko-KR");
export const AUDIENCE_OPTIONS: { value: Audience; label: string }[] = [{ value: "all", label: "전체" }, { value: "guest", label: "비로그인" }, { value: "member", label: "로그인" }];
export const useAudience = () => useSavedFilter<Audience>("stats.audience", "all");
export function AudienceBar({ value, onChange }: { value: Audience; onChange: (a: Audience) => void }) {
  return <Segmented<Audience> value={value} onChange={onChange} options={AUDIENCE_OPTIONS} label="이용자 구분" />;
}

const BASIS: Record<Basis, string> = { account: "계정 기준·서버 검증", browser: "브라우저 추정·기기 보고", ledger: "서버 지급 기록", none: "" };
type PlayReply = { status: "off" | "failed" | "ok"; rows?: StatRow[] };

export function AudiencePanel({ ctx, audience, query, stats }: { ctx: Ctx; audience: Audience; query: string; stats: Pick<AudienceInput, "members" | "economy"> }) {
  const { data } = useLoad<PlayReply>(ctx, `/api/admin/stats/play?${query}`);
  const rows = useMemo(() => audienceRows({ ...stats, play: data?.status === "ok" ? data.rows ?? [] : null }), [stats, data]);
  const off = data?.status === "off";
  const fmt = (r: Row, v: number | null) => (v === null ? "미집계" : r.ratio ? pct(v) : nf.format(v));
  const shown = rows.map((r) => ({ r, v: pick(r, audience) }));
  return (
    <Card title="이용자 구분 요약" description="로그인 회원은 계정 기준 서버 기록, 비로그인은 브라우저 기준 추정(기기 보고 이용 통계 + 게스트 지갑)이에요. 사람 수가 아니라 서로 다른 단위라 합치지 않고, 같은 단위로 겹치지 않는 값만 ‘전체’에 합쳐요.">
      {off && <Callout tone="info" title="기기 보고 이용 통계(PLAY_STATS)가 꺼져 있어요">비로그인의 방문·경기·튜토리얼 값은 켜진 뒤부터 보여요. 게스트 지갑 지급과 게스트→회원 전환은 서버 기록이라 지금도 보여요.</Callout>}
      <DataTable<(typeof shown)[number]> rows={shown} rowKey={(x) => x.r.key} dense empty="표시할 값이 없어요."
        columns={[
          { key: "l", header: "지표", render: (x) => x.r.label },
          ...(audience === "all"
            ? [
              { key: "m", header: "로그인", align: "right" as const, render: (x: (typeof shown)[number]) => <>{fmt(x.r, x.r.member)} <Badge tone="neutral">{BASIS[x.r.basis.member]}</Badge></> },
              { key: "g", header: "비로그인", align: "right" as const, render: (x: (typeof shown)[number]) => <>{fmt(x.r, x.r.guest)} <Badge tone="warn">{BASIS[x.r.basis.guest]}</Badge></> },
              { key: "t", header: "전체", align: "right" as const, nowrap: true, render: (x: (typeof shown)[number]) => (x.v === null ? "합산 안 함" : fmt(x.r, x.v)) },
            ]
            : [
              { key: "v", header: audience === "member" ? "로그인" : "비로그인", align: "right" as const, render: (x: (typeof shown)[number]) => <>{fmt(x.r, x.v)} <Badge tone={audience === "member" ? "neutral" : "warn"}>{BASIS[audience === "member" ? x.r.basis.member : x.r.basis.guest]}</Badge></> },
            ]),
          { key: "n", header: "비고", hideBelow: "md" as const, render: (x) => x.r.note ?? "" },
        ]} />
    </Card>
  );
}
