import { localeTag } from "../i18n/locale";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Bell, CheckCheck, ChevronRight, Gift, Megaphone, Ticket } from "lucide-react";
import { api, session, signInAvailable, startSignInOrGuide } from "../identity/account-client";
import { EconomyError, claimReward, redeemCode, rewards, type RewardGrantView, type RewardsView } from "../identity/economy-client";
import { useServerFeatures } from "../shell/entries";
import type { Route } from "../routes";
import { loadBox, loadNotices, markRead, messageKey, noticeKey, readSet, type MailboxBox, type MailItem, type MailNotice } from "./mailbox-client";
import "./engagement.css";
import "./mailbox.css";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/**
 * UI-3 통합 보관함 (`#mailbox`, D-380~389): 전체 · 선물 · 공지 · 알림 in one place, plus the redeem-code form.
 *  - Rewards are claimed ONLY through the C5 reward inbox (POST /api/me/rewards/claim, "all" = the server's
 *    own batch claim). The page never credits anything itself and never calls the legacy mailbox claim route.
 *  - Read state (notices, messages) is separate from the claim state of a reward.
 *  - Every user or admin text is a React TEXT node (SEC-1 stored-XSS rule): no raw HTML, links stay text.
 * Sections appear only with their server switch: 공지 = features.notices, 선물/코드 = features.retention,
 * 알림 = signed in (the server lists only what an operator or the system sent to this account).
 */
type Tab = "all" | "gift" | "notice" | "alert";
const TABS: { id: Tab; label: string; Icon: typeof Bell }[] = live(() => ([
  { id: "all", label: tr("전체"), Icon: Bell },
  { id: "gift", label: tr("선물"), Icon: Gift },
  { id: "notice", label: tr("공지"), Icon: Megaphone },
  { id: "alert", label: tr("알림"), Icon: Bell },
]));
const TAB_KEY = "yachtlab.mailbox-tab.v1";
const NOTICE_KIND: Record<string, string> = live(() => ({ notice: tr("공지"), maintenance: tr("점검"), update: tr("업데이트"), event: "이벤트" }));
const MESSAGE_KIND: Record<string, string> = live(() => ({ sanction: tr("계정 안내"), suggestion: tr("제안 채택"), "suggestion-update": tr("제안 답변"), notice: tr("운영 메시지"), reward: tr("선물 안내") }));
const DAY = 86_400_000;
const fmt = (n: number) => n.toLocaleString(localeTag());
const amount = (coins: number, gems: number) => [coins ? tr("{p0}코인", { p0: fmt(coins) }) : "", gems ? tr("보석 {p0}", { p0: fmt(gems) }) : ""].filter(Boolean).join(" · ");
const day = (t: number | null) => (t ? new Date(t).toLocaleDateString(localeTag(), { timeZone: "Asia/Seoul" }) : "");

type Entry =
  | { type: "gift"; key: string; at: number; gift: RewardGrantView; message?: MailItem }
  | { type: "notice"; key: string; at: number; notice: MailNotice }
  | { type: "message"; key: string; at: number; message: MailItem };

function savedTab(): Tab {
  try {
    const t = sessionStorage.getItem(TAB_KEY);
    return t === "gift" || t === "notice" || t === "alert" ? t : "all";
  } catch {
    return "all";
  }
}

export default function MailboxPage({ server, go }: { server: string | null; go: (r: Route) => void }) {
  const features = useServerFeatures(server) as { notices?: unknown; retention?: unknown; mailbox?: unknown } | null;
  const member = !!session();
  const noticesOn = features?.notices === true;
  const giftsOn = member && features?.retention === true;
  const [tab, setTabState] = useState<Tab>(savedTab);
  const [notices, setNotices] = useState<MailNotice[]>([]);
  const [box, setBox] = useState<MailboxBox | null>(null);
  const [view, setView] = useState<RewardsView | null>(null);
  const [giftsOff, setGiftsOff] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [readTick, setReadTick] = useState(0);
  const [canSignIn, setCanSignIn] = useState(false);
  useEffect(() => void signInAvailable(server).then(setCanSignIn), [server]);
  const setTab = (t: Tab) => {
    setTabState(t);
    try { sessionStorage.setItem(TAB_KEY, t); } catch { /* private mode */ }
  };

  const load = useCallback(async () => {
    if (!server) return;
    const [n, b] = await Promise.all([noticesOn ? loadNotices(server) : Promise.resolve([]), member ? loadBox(server) : Promise.resolve(null)]);
    setNotices(n);
    setBox(b);
    if (giftsOn) {
      try {
        setView(await rewards(server));
        setGiftsOff(false);
      } catch (e) {
        if (e instanceof EconomyError && ["RETENTION_OFF", "ECONOMY_OFF", "NOT_FOUND"].includes(e.code)) setGiftsOff(true);
      }
    }
  }, [server, noticesOn, member, giftsOn]);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    const on = () => setReadTick((n) => n + 1);
    window.addEventListener("yachtlab-mailbox", on);
    return () => window.removeEventListener("yachtlab-mailbox", on);
  }, []);

  const read = useMemo(() => readSet(box), [box, readTick]);
  const entries = useMemo(() => buildEntries(notices, box, view), [notices, box, view]);
  const unread = (e: Entry) => (e.type === "gift" ? e.gift.status === "inboxed" : !read.has(e.key));
  const counts = {
    all: entries.filter(unread).length,
    gift: entries.filter((e) => e.type === "gift" && unread(e)).length,
    notice: entries.filter((e) => e.type === "notice" && unread(e)).length,
    alert: entries.filter((e) => e.type === "message" && unread(e)).length,
  };
  const shown = entries.filter((e) => tab === "all" || (tab === "gift" ? e.type === "gift" : tab === "notice" ? e.type === "notice" : e.type === "message"));
  const unreadKeys = shown.filter((e) => e.type !== "gift" && unread(e)).map((e) => e.key);
  const claimable = (view?.inbox ?? []).filter((g) => (g.expiresAt ?? Infinity) > Date.now());

  const act = async (fn: () => Promise<RewardsView>, ok: (v: RewardsView) => string): Promise<boolean> => {
    if (busy || !server) return false;
    setBusy(true);
    setMsg(null);
    try {
      const next = await fn();
      setView(next);
      setMsg({ text: ok(next) });
      window.dispatchEvent(new Event("yachtlab-mailbox"));
      return true;
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : String(e), error: true });
      if (!(e instanceof EconomyError && e.code === "NETWORK")) await load();
      return false;
    } finally {
      setBusy(false);
    }
  };
  const got = (v: RewardsView) => {
    const g = v.granted ?? [];
    return g.length ? tr("{p0}을(를) 받았어요.", { p0: amount(g.reduce((a, x) => a + x.coins, 0), g.reduce((a, x) => a + x.gems, 0)) }) : tr("받을 선물이 없어요.");
  };
  const toggle = (e: Entry) => {
    setOpen(open === e.key ? null : e.key);
    if (e.type !== "gift" && !read.has(e.key)) void markRead(server, [e.key]);
  };

  if (!server) return <section className="eng mbx"><h1>{tr("보관함")}</h1><p className="eng-muted">{tr("온라인 서버에 연결되어 있지 않아요.")}</p></section>;
  const nothingOn = !noticesOn && !member;
  return (
    <section className="eng mbx" aria-labelledby="mbx-title">
      <header className="mbx-head">
        <h1 id="mbx-title">{tr("보관함")}</h1>
        {unreadKeys.length > 0 && <button type="button" className="eng-btn mbx-readall" onClick={() => void markRead(server, unreadKeys)}><CheckCheck size={16} aria-hidden="true" /> {tr("모두 읽기")}</button>}
      </header>
      {msg && <p className={msg.error ? "eng-error" : "eng-note"} role={msg.error ? "alert" : "status"}>{msg.text}</p>}
      <div className="mbx-layout">
        <nav className="mbx-tabs" role="tablist" aria-label={tr("보관함 분류")}>
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} type="button" role="tab" id={`mbx-tab-${id}`} aria-selected={tab === id} aria-controls="mbx-panel" onClick={() => setTab(id)}>
              <Icon size={16} aria-hidden="true" /><span>{label}</span>
              {counts[id] > 0 && <b className="mbx-count" aria-label={tr("읽지 않음 {p0}개", { p0: counts[id] })}>{counts[id] > 99 ? "99+" : counts[id]}</b>}
            </button>
          ))}
        </nav>
        <div className="mbx-panel" id="mbx-panel" role="tabpanel" aria-labelledby={`mbx-tab-${tab}`}>
          {nothingOn ? (
            <SignInGate server={server} canSignIn={canSignIn} />
          ) : <>
            {(tab === "gift" || tab === "all") && giftsOn && !giftsOff && claimable.length > 1 && (
              <div className="mbx-bulk">
                <span><Gift size={16} aria-hidden="true" /> {tr("받을 선물")} {claimable.length}{tr("개 ·")} {amount(claimable.reduce((a, g) => a + g.coins, 0), claimable.reduce((a, g) => a + g.gems, 0))}</span>
                <button type="button" className="eng-btn primary" disabled={busy} onClick={() => void act(() => claimReward(server, "all"), got)}>{tr("모두 받기")}</button>
              </div>
            )}
            {tab === "gift" && member && !giftsOn && <p className="eng-muted">{tr("선물 기능은 준비 중이에요.")}</p>}
            {tab === "gift" && giftsOff && <p className="eng-muted">{tr("선물 기능은 준비 중이에요.")}</p>}
            {tab === "notice" && !noticesOn && <p className="eng-muted">{tr("공지사항은 준비 중이에요.")}</p>}
            {(tab === "alert" || tab === "gift") && !member && <SignInGate server={server} canSignIn={canSignIn} />}
            {shown.length > 0 ? (
              <ul className="mbx-list">
                {shown.map((e) => <Row key={e.key} entry={e} open={open === e.key} unread={unread(e)} busy={busy} onToggle={() => toggle(e)}
                  onClaim={(tx) => void act(() => claimReward(server, tx), got)} go={go} />)}
              </ul>
            ) : <Empty tab={tab} member={member} />}
            {tab === "alert" && member && <Sanctions server={server} />}
            {(tab === "gift" || tab === "all") && giftsOn && !giftsOff && view && (
              <RedeemCard enabled={view.redeem} busy={busy} onRedeem={(code) => act(() => redeemCode(server, code), got)} />
            )}
            {tab === "gift" && view && <History view={view} />}
          </>}
        </div>
      </div>
      <p className="mbx-foot eng-muted">{tr("받은 선물·읽은 알림은 90일 뒤 정리돼요. 친구 요청은 친구 메뉴에서 확인해요.")}</p>
    </section>
  );
}

/**
 * Gifts = the C5 reward inbox (claimable) + recently expired ones; a mailbox message with the same id as a gift
 * (an operator reward's note) is folded into that gift instead of appearing twice.
 */
export function buildEntries(notices: MailNotice[], box: MailboxBox | null, view: RewardsView | null): Entry[] {
  const now = Date.now();
  const messages = new Map((box?.items ?? []).filter((m) => !m.revoked).map((m) => [m.id, m]));
  const gifts: Entry[] = [
    ...(view?.inbox ?? []),
    ...(view?.history ?? []).filter((g) => g.status === "expired" && now - (g.expiresAt ?? g.createdAt) < 30 * DAY),
  ].map((g) => {
    const message = messages.get(g.txId);
    messages.delete(g.txId);
    return { type: "gift" as const, key: "g:" + g.txId, at: g.createdAt, gift: g, message };
  });
  const list: Entry[] = [
    ...gifts,
    ...notices.map((n) => ({ type: "notice" as const, key: noticeKey(n), at: n.publishAt, notice: n })),
    // a reward note whose gift is gone (claimed long ago, or C5 off) is not a separate alert
    ...[...messages.values()].filter((m) => m.kind !== "reward").map((m) => ({ type: "message" as const, key: messageKey(m), at: m.at, message: m })),
  ];
  // claimable gifts and important notices first, then newest
  const rank = (e: Entry) => (e.type === "gift" && e.gift.status === "inboxed" ? 0 : e.type === "notice" && e.notice.important ? 1 : 2);
  return list.sort((a, b) => rank(a) - rank(b) || b.at - a.at);
}

function Row({ entry: e, open, unread, busy, onToggle, onClaim, go }: {
  entry: Entry; open: boolean; unread: boolean; busy: boolean; onToggle: () => void; onClaim: (tx: string) => void; go: (r: Route) => void;
}) {
  if (e.type === "gift") {
    const g = e.gift;
    const expired = g.status === "expired" || (g.expiresAt ?? Infinity) <= Date.now();
    const soon = !expired && g.expiresAt !== null && g.expiresAt - Date.now() < 3 * DAY;
    return (
      <li className={"mbx-row mbx-gift" + (unread && !expired ? " unread" : "") + (expired ? " expired" : "")}>
        <span className="mbx-icon" aria-hidden="true"><Gift size={18} /></span>
        <span className="mbx-main">
          <span className="mbx-kind">{tr("선물")}{expired ? tr(" · 만료") : soon ? tr(" · 곧 만료") : ""}</span>
          <strong>{g.label}</strong>
          <span className="mbx-meta">{amount(g.coins, g.gems)}{g.expiresAt ? ` · ${day(g.expiresAt)}${expired ? tr(" 만료") : tr("까지")}` : tr(" · 기한 없음")}</span>
          {e.message?.body && <span className="mbx-text eng-body">{e.message.body}</span>}
        </span>
        {expired ? <span className="mbx-chip">{tr("만료")}</span> : <button type="button" className="eng-btn primary mbx-claim" disabled={busy} onClick={() => onClaim(g.txId)}>{tr("받기")}</button>}
      </li>
    );
  }
  const n = e.type === "notice" ? e.notice : null;
  const m = e.type === "message" ? e.message : null;
  const title = n ? n.title : m!.title;
  const body = n ? n.body : m!.body;
  const kind = n ? NOTICE_KIND[n.kind] ?? tr("공지") : MESSAGE_KIND[m!.kind] ?? tr("알림");
  const link: { label: string; route: Route } | null = m?.kind === "suggestion" || m?.kind === "suggestion-update" ? { label: tr("제안 및 건의 보기"), route: "suggestions" } : null;
  return (
    <li className={"mbx-row" + (unread ? " unread" : "") + (n?.important ? " important" : "")}>
      <span className="mbx-icon" aria-hidden="true">{n ? <Megaphone size={18} /> : <Bell size={18} />}</span>
      <button type="button" className="mbx-main mbx-toggle" aria-expanded={open} onClick={onToggle}>
        <span className="mbx-kind">{kind}{n?.important ? tr(" · 중요") : ""}{unread && <span className="sr-only"> {tr("· 읽지 않음")}</span>}</span>
        <strong>{title}</strong>
        <span className="mbx-meta">{day(e.at)}{m?.expiresAt ? tr(" · {p0}까지", { p0: day(m.expiresAt) }) : ""}</span>
      </button>
      <ChevronRight size={16} className="mbx-chevron" aria-hidden="true" />
      {open && (
        <div className="mbx-detail">
          {body ? <p className="eng-body">{body}</p> : <p className="eng-muted">{tr("내용이 없어요.")}</p>}
          {link && <button type="button" className="eng-btn" onClick={() => go(link.route)}>{link.label}</button>}
        </div>
      )}
    </li>
  );
}

function Empty({ tab, member }: { tab: Tab; member: boolean }) {
  const text: Record<Tab, string> = { all: tr("보관함이 비어 있어요."), gift: member ? tr("받을 선물이 없어요.") : "", notice: tr("새 공지가 없어요."), alert: member ? tr("새 알림이 없어요.") : "" };
  return text[tab] ? <p className="mbx-empty eng-muted">{text[tab]}</p> : null;
}

function SignInGate({ server, canSignIn }: { server: string; canSignIn: boolean }) {
  return (
    <div className="mbx-gate">
      <p>{tr("로그인하면 운영 선물과 알림을 받을 수 있어요.")}</p>
      {canSignIn ? <button type="button" className="eng-btn primary" onClick={() => void startSignInOrGuide(server)}>{tr("로그인")}</button> : <a className="eng-btn" href="#account">{tr("계정 설정")}</a>}
    </div>
  );
}

/** Redeem code (§8.4): the existing C5 route, its rate limits and its single answer for every unusable code. */
function RedeemCard({ enabled, busy, onRedeem }: { enabled: boolean; busy: boolean; onRedeem: (code: string) => Promise<boolean> }) {
  const [code, setCode] = useState("");
  return (
    <section className="mbx-code" aria-labelledby="mbx-code-title">
      <h2 id="mbx-code-title"><Ticket size={16} aria-hidden="true" /> {tr("교환 코드")}</h2>
      <form className="mbx-code-form" onSubmit={(e) => {
        e.preventDefault();
        const c = code.trim();
        if (!enabled || !c || busy) return;
        void onRedeem(c).then((ok) => ok && setCode(""));
      }}>
        <label className="sr-only" htmlFor="mbx-redeem">{tr("교환 코드")}</label>
        <input id="mbx-redeem" value={code} maxLength={40} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="done"
          placeholder={enabled ? tr("코드 입력") : tr("준비 중이에요")} disabled={!enabled || busy} onChange={(e) => setCode(e.target.value)} />
        <button type="submit" className="eng-btn" disabled={!enabled || busy || !code.trim()}>{tr("사용")}</button>
      </form>
      <p className="eng-muted">{tr("코드는 계정당 한 번만 쓸 수 있어요.")}</p>
    </section>
  );
}

function History({ view }: { view: RewardsView }) {
  const done = view.history.filter((g) => g.status === "granted" || g.status === "claimed");
  if (!done.length) return null;
  return (
    <details className="mbx-history">
      <summary>{tr("최근 받은 보상")} {done.length}{tr("개")}</summary>
      <ul>{done.map((g) => <li key={g.txId}><span>{g.label}</span><span>{amount(g.coins, g.gems)}</span></li>)}</ul>
    </details>
  );
}

/** Sanction notices and appeals (ADMIN-1, unchanged behaviour; appeals answer 404 while the board is off). */
function Sanctions({ server }: { server: string }) {
  const [sanctions, setSanctions] = useState<{ id: string; kind: string; reason: string; until: number | null; liftedAt: number | null }[]>([]);
  const [appeals, setAppeals] = useState<{ id: string; sanction_id: string; status: string; answer: string }[]>([]);
  const [appeal, setAppeal] = useState<{ id: string; text: string } | null>(null);
  const [note, setNote] = useState("");
  const load = useCallback(() => {
    api<{ sanctions: typeof sanctions }>(server, "/api/me/sanctions").then((r) => setSanctions(r.sanctions)).catch(() => undefined);
    api<{ appeals: typeof appeals }>(server, "/api/me/appeals").then((r) => setAppeals(r.appeals)).catch(() => undefined);
  }, [server]);
  useEffect(() => load(), [load]);
  if (!sanctions.length) return null;
  const KIND: Record<string, string> = { warning: tr("경고"), nickname_reset: tr("닉네임 초기화"), restrict: tr("이용 제한"), suspend: tr("이용 정지") };
  const STATUS: Record<string, string> = { submitted: tr("접수"), reviewing: tr("검토 중"), accepted: tr("인용"), rejected: tr("기각") };
  return (
    <Box title={tr("이용 제한 안내")}>
      {note && <p className="eng-note" role="status">{note}</p>}
      <ul className="eng-mail">{sanctions.map((s) => {
        const a = appeals.filter((x) => x.sanction_id === s.id);
        return (
          <li key={s.id}>
            <b>{KIND[s.kind] ?? s.kind}</b> <span className="eng-muted">{s.liftedAt ? tr("해제됨") : s.until ? tr("{p0}까지", { p0: day(s.until) }) : s.kind === "suspend" ? tr("무기한") : ""}</span>
            <p className="eng-body">{tr("사유:")} {s.reason}</p>
            {a.map((x) => <p key={x.id} className="eng-note">{tr("이의제기")} {STATUS[x.status] ?? x.status}{x.answer ? ` — ${x.answer}` : ""}</p>)}
            {appeal?.id === s.id ? (
              <form className="eng-form" onSubmit={(e) => {
                e.preventDefault();
                api(server, "/api/me/appeals", { body: { sanctionId: s.id, text: appeal.text } })
                  .then(() => { setAppeal(null); setNote(tr("이의제기가 접수됐어요.")); load(); })
                  .catch((err) => setNote((err as Error).message));
              }}>
                <textarea aria-label={tr("이의제기 내용")} required minLength={10} maxLength={2000} value={appeal.text} onChange={(e) => setAppeal({ id: s.id, text: e.target.value })} />
                <div className="eng-row"><button type="button" className="eng-btn" onClick={() => setAppeal(null)}>{tr("취소")}</button><button className="eng-btn primary">{tr("제출")}</button></div>
              </form>
            ) : !s.liftedAt && !a.some((x) => x.status === "submitted" || x.status === "reviewing") && <button type="button" className="eng-btn" onClick={() => setAppeal({ id: s.id, text: "" })}>{tr("이의제기")}</button>}
          </li>
        );
      })}</ul>
    </Box>
  );
}
const Box = ({ title, children }: { title: string; children: ReactNode }) => <section className="mbx-section"><h2>{title}</h2>{children}</section>;
