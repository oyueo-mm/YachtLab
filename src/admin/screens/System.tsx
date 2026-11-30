import { useMemo, useState } from "react";
import { useLoad, type Ctx } from "../core";
import { Meter, TimeChart } from "../ui/charts";
import {
  Badge, Button, Card, DataTable, Drawer, ErrorState, Grid, KeyValue, Loading, NotCollected, PageHeader, Stack, StatCard, StatGrid, UpdatedAt,
  type Column, type Tone,
} from "../ui/components";
import { dateTime, duration, num } from "../ui/format";
import { useZone } from "../ui/prefs";
import { daySeries } from "../ui/series";
import { AuditDetail, AuditTable, type AuditEntry } from "./Audit";

type SystemData = {
  worker: { ok: boolean; at: number };
  flags: Record<string, boolean | string>;
  usage: { roomsToday: number; dailyRoomLimit: number; aiRoomsToday: number; dailyAiLimit: number; liveRooms: number; maxRooms: number } | null;
  hubNow: { waiting?: number; publicRooms?: number; activeRandom?: number; waitMsToday?: { n: number; p50: number | null; p90: number | null } } | null;
  system: { errors: number | null; errorsSince: string | null; daily: { day: string; value: number }[] | null; cleanup: Record<string, number>; missing?: string[] };
  adminEvents: AuditEntry[] | null;
};

/**
 * Feature state for people (ADMIN-4H, OWNER §13): readable names and on/off, never a toggle. The server's raw
 * variable name and value stay one click away. Unknown flags still appear (raw name as label) so nothing hides.
 */
type FlagInfo = { label: string; about: string; env: string; values?: Record<string, [label: string, tone: Tone]> };
const FLAGS: Record<string, FlagInfo> = {
  signIn: { label: "회원 로그인", about: "Google 로그인과 회원 계정 기능", env: "Google OAuth 설정(시크릿)" },
  economy: { label: "경제 시스템", about: "코인·보석 지급, 상점, 보상", env: "ECONOMY" },
  diceDraw: { label: "주사위 뽑기", about: "주사위 꾸미기 뽑기", env: "DICE_DRAW" },
  serverAi: { label: "서버 AI", about: "서버에서 진행하는 AI 대전", env: "SERVER_AI" },
  adminWrites: { label: "관리자 쓰기", about: "보상·코드·공지·제재 같은 관리자 변경 작업(끄면 비상 정지)", env: "ADMIN_WRITES" },
  approval: { label: "승인 방식", about: "초안을 누가 승인하는지", env: "ADMIN_APPROVAL", values: { "single-operator": ["단일 운영자(본인 승인 + 패스키)", "info"], "two-person": ["2인 승인", "ok"] } },
  feedback: { label: "건의 게시판", about: "회원 건의·제보 게시판", env: "FEEDBACK_BOARD" },
  attachments: { label: "첨부파일", about: "건의 게시판 파일 첨부(현재 미제공)", env: "(고정값)" },
  friendResidueCleanup: { label: "친구 잔여 데이터 정리", about: "탈퇴 회원의 친구 관계 잔여 기록 정리", env: "FRIEND_RESIDUE_CLEANUP", values: { off: ["꺼짐", "neutral"], "dry-run": ["점검만(삭제 안 함)", "warn"], on: ["켜짐", "ok"] } },
};
type FlagRow = { key: string; info: FlagInfo; raw: boolean | string };
function flagState(r: FlagRow): [label: string, tone: Tone] {
  if (typeof r.raw === "boolean") return r.raw ? ["켜짐", "ok"] : ["꺼짐", "neutral"];
  return r.info.values?.[r.raw] ?? [r.raw, "neutral"];
}
const CLEANUP: Record<string, string> = { retry: "실패 후 재시도 예정", gaveUp: "재시도 포기(확인 필요)", requeued: "다시 대기열에 넣음", expired: "기한 만료로 정리" };

export function System({ ctx }: { ctx: Ctx }) {
  const { data, error, loading, at, reload } = useLoad<SystemData>(ctx, "/api/admin/system");
  const zone = useZone();
  const [flag, setFlag] = useState<FlagRow | null>(null);
  const [rawAll, setRawAll] = useState(false);
  const [event, setEvent] = useState<AuditEntry | null>(null);

  const flags = useMemo<FlagRow[]>(() => Object.entries(data?.flags ?? {}).map(([key, raw]) => ({ key, raw, info: FLAGS[key] ?? { label: key, about: "설명이 아직 없는 항목", env: key } })), [data]);
  const errors = useMemo(() => (data ? daySeries(7, "utc", data.system.daily ?? [], (r) => r.value, data.system.errorsSince) : []), [data]);
  const flagCols: Column<FlagRow>[] = [
    { key: "label", header: "기능", render: (r) => <b>{r.info.label}</b> },
    { key: "state", header: "상태", render: (r) => { const [l, t] = flagState(r); return <Badge tone={t} dot>{l}</Badge>; }, nowrap: true },
    { key: "about", header: "설명", render: (r) => <span className="ui-muted">{r.info.about}</span>, hideBelow: "md" },
  ];
  const u = data?.usage;
  const wait = data?.hubNow?.waitMsToday;

  return (
    <>
      <PageHeader title="시스템 상태" description="기능 상태, 서버 사용량과 한도, 오류, 최근 관리 이벤트. 이 화면에서는 아무것도 바꾸지 않아요."
        meta={<UpdatedAt at={at} basis="사용량·오류는 UTC 일 단위(KST 09:00에 초기화)" />}
        actions={<Button icon="refresh" loading={loading && !!data} onClick={reload}>새로고침</Button>} />
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : !data ? <Loading rows={6} /> : (
        <>
          <StatGrid>
            <StatCard primary icon="system" label="Worker" value={data.worker.ok ? "정상 응답" : "오류"} tone={data.worker.ok ? "ok" : "danger"} hint={`응답 시각 ${dateTime(data.worker.at, zone, true)}`} />
            <StatCard primary icon="matching" label="매칭 대기" value={num(data.hubNow?.waiting)} state={typeof data.hubNow?.waiting === "number" ? "ok" : "unsupported"} hint="지금 대기열 인원" />
            <StatCard primary icon="match" label="동시 활성 방" value={num(u?.liveRooms)} state={u ? "ok" : "unsupported"} hint={u ? `한도 ${num(u.maxRooms)}` : undefined} />
            <StatCard primary icon="alert" label="서버 오류 · 7일" value={num(data.system.errors)} state={data.system.errors === null ? "pre" : "ok"} tone={data.system.errors ? "warn" : undefined}
              hint={data.system.errorsSince ? `${data.system.errorsSince}부터 집계(UTC)` : "오류 집계 기록이 아직 없어요"} />
          </StatGrid>

          <Grid min={360}>
            <Card title="서버 사용량과 한도" description="한도에 가까워지면 80% 주의, 95% 한도 임박으로 표시해요. 일일 한도는 UTC 자정(KST 09:00)에 초기화돼요.">
              <Stack gap={4}>
              <Meter label="오늘 만든 방" used={u?.roomsToday} limit={u?.dailyRoomLimit} unit="개" hint="UTC 오늘" />
              <Meter label="오늘 만든 AI 방" used={u?.aiRoomsToday} limit={u?.dailyAiLimit} unit="개" hint="UTC 오늘" />
              <Meter label="동시 활성 방" used={u?.liveRooms} limit={u?.maxRooms} unit="개" hint="지금" />
              </Stack>
            </Card>
            <Card title="매칭 현황" description="지금 시점 값과 오늘(UTC) 매칭 대기 시간.">
              <KeyValue cols={2} items={[
                ["대기 인원", num(data.hubNow?.waiting)],
                ["공개 방", num(data.hubNow?.publicRooms)],
                ["진행 중 무작위 매칭 방", num(data.hubNow?.activeRandom)],
                ["오늘 성사 건수", num(wait?.n)],
                ["대기 시간 중앙값(p50)", wait && wait.n >= 5 ? duration(wait.p50) : "표본 부족"],
                ["대기 시간 p90", wait && wait.n >= 5 ? duration(wait.p90) : "표본 부족"],
              ]} />
              {wait && wait.n < 5 && <p className="ui-muted">오늘 성사 {num(wait.n)}건이라 분위수를 표시하지 않아요(5건 이상부터).</p>}
            </Card>
          </Grid>

          <Card title="기능 상태" description="운영 중인 기능이 켜져 있는지 보여 줘요. 바꾸려면 배포 설정을 고쳐야 하고, 여기서는 바꿀 수 없어요."
            actions={<Button size="sm" icon="table" onClick={() => setRawAll(true)}>원본 값 보기</Button>} pad={false}>
            <DataTable caption="기능 상태" columns={flagCols} rows={flags} rowKey={(r) => r.key} onRowClick={setFlag} empty="기능 정보가 없어요." />
          </Card>

          <Grid min={360}>
            <TimeChart title="서버 오류" subtitle="UTC 일 단위 · 최근 7일" unit="건" kind="bar" height={160} series={[{ id: "err", name: "서버 오류", points: errors, slot: 0 }]} csvName="server-errors-7d" />
            <Card title="탈퇴 정리 작업 · 7일" description="회원 탈퇴 뒤 남은 데이터 정리 결과(UTC 일 단위 합계). 문제가 생긴 경우에만 기록돼요.">
              {Object.keys(data.system.cleanup ?? {}).length
                ? <KeyValue cols={1} items={Object.entries(data.system.cleanup).map(([k, v]) => [CLEANUP[k] ?? k, <span key={k} className="num">{num(v)}건</span>])} />
                : <p className="ui-muted">최근 7일 동안 재시도나 실패 기록이 없어요.</p>}
            </Card>
          </Grid>

          {data.adminEvents ? (
            <Card title="최근 관리 이벤트" description="감사 로그의 최신 20건이에요." pad={false}
              actions={ctx.can("audit") ? <Button size="sm" variant="ghost" iconRight="chevronRight" onClick={() => ctx.go("audit")}>감사 로그 전체</Button> : undefined}>
              <AuditTable compact caption="최근 관리 이벤트" entries={data.adminEvents} onOpen={setEvent} />
            </Card>
          ) : null}

          <NotCollected items={data.system.missing} />
        </>
      )}

      <Drawer open={!!flag} onClose={() => setFlag(null)} title={flag?.info.label ?? ""} subtitle="표시 전용 · 이 화면에서 바꿀 수 없어요">
        {flag && <KeyValue cols={1} items={[
          ["상태", (() => { const [l, t] = flagState(flag); return <Badge tone={t} dot>{l}</Badge>; })()],
          ["설명", flag.info.about],
          ["응답 항목 이름", <code key="k">{flag.key}</code>],
          ["원본 값", <code key="v">{JSON.stringify(flag.raw)}</code>],
          ["배포 설정", <code key="e">{flag.info.env}</code>],
        ]} />}
      </Drawer>
      <Drawer open={rawAll} onClose={() => setRawAll(false)} title="기능 상태 원본 값" subtitle="/api/admin/system 응답의 flags 그대로예요">
        {data && <KeyValue cols={1} items={Object.entries(data.flags).map(([k, v]) => [<code key="k">{k}</code>, <code key="v">{JSON.stringify(v)}</code>])} />}
      </Drawer>
      <AuditDetail entry={event} onClose={() => setEvent(null)} />
    </>
  );
}
