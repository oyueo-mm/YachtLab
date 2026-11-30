import { useLoad, type Ctx } from "../core";
import { Head, Tiles, Msg, Table, fmt, when, dist, Unavailable } from "./kit";

export function System({ ctx }: { ctx: Ctx }) {
  const { data, error, reload } = useLoad<any>(ctx, "/api/admin/system");
  return (
    <>
      <Head title="시스템 상태"><button className="adm-btn" onClick={reload}>새로고침</button></Head>
      <Msg error={error} loading={!data} />
      {data && <>
        <Tiles items={[["Worker", data.worker.ok ? "정상 응답" : "오류"], ["오늘 방", `${fmt(data.usage.roomsToday)} / ${fmt(data.usage.dailyRoomLimit)}`], ["AI 방", `${fmt(data.usage.aiRoomsToday)} / ${fmt(data.usage.dailyAiLimit)}`], ["동시 방", `${fmt(data.usage.liveRooms)} / ${fmt(data.usage.maxRooms)}`], ["7일 서버 오류", fmt(data.system.errors)], ["매칭 대기", fmt(data.hubNow?.waiting)]]} />
        <h2 className="adm-h2">기능 플래그</h2>
        <Table cols={["항목", "값"]} rows={Object.entries(data.flags).map(([k, v]) => [k, String(v)])} />
        <h2 className="adm-h2">탈퇴 정리 작업</h2>
        <Table cols={["항목", "수"]} rows={dist(data.system.cleanup).map((r) => [r.label, fmt(r.value)])} />
        {data.adminEvents && <><h2 className="adm-h2">최근 관리 이벤트</h2><AuditRows entries={data.adminEvents} /></>}
        <Unavailable items={data.system.missing} />
      </>}
    </>
  );
}

export function AuditRows({ entries }: { entries: any[] }) {
  return <Table cols={["시각", "관리자", "역할", "작업", "대상", "결과", "상세"]} rows={entries.map((e) => [when(e.at), <code key="a">{e.actor}</code>, e.role, e.action, e.target, e.result, <code key="d">{JSON.stringify(e.detail).slice(0, 120)}</code>])} />;
}
