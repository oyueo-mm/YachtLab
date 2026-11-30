import { AuditRows } from "./System";
import { useState } from "react";
import { useLoad, type Ctx } from "../core";
import { Head } from "./kit";

export function Audit({ ctx }: { ctx: Ctx }) {
  const [action, setAction] = useState("");
  const [cursor, setCursor] = useState<number[]>([]);
  const before = cursor.at(-1);
  const { data } = useLoad<any>(ctx, `/api/admin/audit?action=${encodeURIComponent(action)}${before ? `&before=${before}` : ""}`);
  return (
    <>
      <Head title="감사 로그" note="모든 쓰기, 회원 상세 조회, 권한 거부, 관리자 로그인이 기록돼요(삭제 기능 없음).">
        <select aria-label="작업 필터" value={action} onChange={(e) => { setAction(e.target.value); setCursor([]); }}>
          <option value="">전체</option><option value="session">로그인</option><option value="action">승인·실행</option><option value="member">회원 조회</option><option value="sanction">제재</option><option value="reward">보상</option><option value="code">코드</option><option value="notice">공지</option><option value="denied">권한 거부</option>
        </select>
      </Head>
      {data && <AuditRows entries={data.entries} />}
      <nav className="adm-pager"><button className="adm-btn" disabled={!cursor.length} onClick={() => setCursor(cursor.slice(0, -1))}>최신</button><button className="adm-btn" disabled={!data?.next} onClick={() => setCursor([...cursor, data.next])}>이전 기록</button></nav>
    </>
  );
}
