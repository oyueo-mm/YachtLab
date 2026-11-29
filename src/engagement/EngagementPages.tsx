import { useCallback, useEffect, useState } from "react";
import { api, AccountError, session, signInAvailable, startSignIn } from "../identity/account-client";
import "./engagement.css";

/**
 * FEEDBACK-1 member page 알림함 (`#mailbox`: 공지, 운영 메시지, 제재 안내·이의제기 — 보상 수령·쿠폰은 `#rewards` 한 곳).
 * Lazily loaded. 서비스 제안 (`#suggestions`) lives in SuggestionsPage.tsx (NEXT-2 FEEDBACK).
 *
 * Stored-XSS rule (SEC-1): every user or admin text is rendered as a React TEXT node. There is no raw-HTML
 * injection anywhere, no Markdown, and links in posts are shown as plain text (never anchors).
 */
const date = (t: number | null) => (t ? new Date(t).toLocaleDateString("ko-KR") : "");

function useSignIn(server: string | null) {
  const [can, setCan] = useState(false);
  useEffect(() => void signInAvailable(server).then(setCan), [server]);
  return can && server ? () => void startSignIn(server) : null;
}

/* ----------------------------------------------------------------- 알림함 ----------------------------------------------------------------- */

type Notice = { id: string; kind: string; title: string; body: string; important: boolean; publishAt: number };
type Item = { id: string; kind: string; title: string; body: string; expiresAt: number | null; at: number };
export function MailboxPage({ server }: { server: string | null }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [box, setBox] = useState<{ items: Item[]; unclaimed: number } | null>(null);
  const [sanctions, setSanctions] = useState<{ id: string; kind: string; reason: string; until: number | null; liftedAt: number | null }[]>([]);
  const [appeals, setAppeals] = useState<{ id: string; sanction_id: string; status: string; answer: string }[]>([]);
  const [appeal, setAppeal] = useState<{ id: string; text: string } | null>(null);
  const [msg, setMsg] = useState("");
  const signIn = useSignIn(server);
  const load = useCallback(async () => {
    if (!server) return;
    api<{ notices: Notice[] }>(server, "/api/notices").then((r) => setNotices(r.notices)).catch(() => undefined);
    if (!session()) return;
    api<{ items: Item[]; unclaimed: number }>(server, "/api/me/mailbox").then(setBox).catch(() => undefined);
    api<{ sanctions: typeof sanctions }>(server, "/api/me/sanctions").then((r) => setSanctions(r.sanctions)).catch(() => undefined);
    api<{ appeals: typeof appeals }>(server, "/api/me/appeals").then((r) => setAppeals(r.appeals)).catch(() => undefined);
  }, [server]);
  useEffect(() => void load(), [load]);
  const act = async (path: string, body: unknown, ok: (r: any) => string) => {
    try { setMsg(ok(await api(server!, path, { body }))); void load(); } catch (e) { setMsg((e as Error).message); }
  };
  const KIND = { notice: "공지", maintenance: "점검", update: "업데이트", event: "이벤트" } as Record<string, string>;
  return (
    <section className="eng">
      <h1>알림함</h1>
      {msg && <p className="eng-note" role="status">{msg}</p>}
      <h2>공지사항</h2>
      {notices.length ? <ul className="eng-notices">{notices.map((n) => <li key={n.id} className={n.important ? "important" : ""}><b>[{KIND[n.kind] ?? "공지"}] {n.title}</b> <span className="eng-muted">{date(n.publishAt)}</span><p className="eng-body">{n.body}</p></li>)}</ul> : <p className="eng-muted">새 공지가 없어요.</p>}
      {!session() ? (signIn && <p><button className="eng-btn primary" onClick={signIn}>로그인하고 알림 확인</button></p>) : <>
        <h2>받은 알림</h2>
        {/* INT-1 (D-109 갱신): the mailbox holds messages only; coins and gems are claimed on the reward page (#rewards). */}
        {!!box?.unclaimed && <p className="eng-note">받을 보상 {box.unclaimed}개가 있어요. <a href="#rewards">출석·보상에서 받기</a></p>}
        {box?.items.length ? <ul className="eng-mail">{box.items.map((i) => (
          <li key={i.id}>
            <b>{i.title}</b> <span className="eng-muted">{date(i.at)}{i.expiresAt ? ` · ${date(i.expiresAt)}까지` : ""}</span>
            {i.body && <p className="eng-body">{i.body}</p>}
          </li>
        ))}</ul> : <p className="eng-muted">받은 알림이 없어요.</p>}
        {sanctions.length > 0 && <>
          <h2>이용 제한 안내</h2>
          <ul className="eng-mail">{sanctions.map((s) => {
            const a = appeals.filter((x) => x.sanction_id === s.id);
            return (
              <li key={s.id}>
                <b>{{ warning: "경고", nickname_reset: "닉네임 초기화", restrict: "이용 제한", suspend: "이용 정지" }[s.kind] ?? s.kind}</b> <span className="eng-muted">{s.liftedAt ? "해제됨" : s.until ? `${date(s.until)}까지` : s.kind === "suspend" ? "무기한" : ""}</span>
                <p className="eng-body">사유: {s.reason}</p>
                {a.map((x) => <p key={x.id} className="eng-note">이의제기 {({ submitted: "접수", reviewing: "검토 중", accepted: "인용", rejected: "기각" } as Record<string, string>)[x.status]}{x.answer ? ` — ${x.answer}` : ""}</p>)}
                {appeal?.id === s.id ? (
                  <form className="eng-form" onSubmit={(e) => { e.preventDefault(); void act("/api/me/appeals", { sanctionId: s.id, text: appeal.text }, () => { setAppeal(null); return "이의제기가 접수됐어요."; }); }}>
                    <textarea aria-label="이의제기 내용" required minLength={10} maxLength={2000} value={appeal.text} onChange={(e) => setAppeal({ id: s.id, text: e.target.value })} />
                    <div className="eng-row"><button type="button" className="eng-btn" onClick={() => setAppeal(null)}>취소</button><button className="eng-btn primary">제출</button></div>
                  </form>
                ) : !s.liftedAt && !a.some((x) => x.status === "submitted" || x.status === "reviewing") && <button className="eng-btn" onClick={() => setAppeal({ id: s.id, text: "" })}>이의제기</button>}
              </li>
            );
          })}</ul>
        </>}
      </>}
    </section>
  );
}

/** Member report (used from profiles / match results by the shell owner). */
export async function reportMember(server: string, targetId: string, reason: string, detail: string, matchId?: string) {
  return api<{ id: string }>(server, "/api/reports", { body: { targetType: "user", targetId, reason, detail, matchId } });
}
