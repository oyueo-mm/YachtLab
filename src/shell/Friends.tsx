import { localeTag } from "../i18n/locale";
import ReferralInvite from "../social/ReferralInvite";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ProfileAvatar } from "../play/Looks";
import type { PublicLook } from "../economy/live/catalog";
import "./friend-invite.css";
import { keepNoticeSpace } from "../ui/notice-space";
import { RecentOpponents } from "../social/RecentOpponents";
import { Ban, Check, Copy, Link2, LoaderCircle, Mail, Search, Swords, UserMinus, UserPlus, UserRound, X } from "lucide-react";
import { session } from "../identity/account-client";
import { acceptInvite, cancelInvite, challengeFriend, declineInvite, friendAction, friendLink, friendProfile, friends, friendsForInvite, inbox, inviteFriends, linkedFriendCode, presenceGoodbye, searchFriends, setFriendSettings, type FriendData, type FriendProfile, type RoomInvite, type SearchResult, type SentInvite } from "../identity/friends-client";
import { achievementById } from "../economy/live/config";
import { saveSeat, savedName, savedSeat, serverFeatures } from "../online/client";
import { ConfirmDialog, type PendingAction } from "../ui/ConfirmDialog";
import type { Route } from "../routes";
import { socialV2On, useSocialV2 } from "./entries";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/* ----------------------------------------------------------- inbox (shared store) ----------------------------------------------------------- */
/**
 * Requests and room invites for the signed-in member: checked once a minute while the site is visible
 * (and when it becomes visible again). That check is also what tells friends "online" — there is no other
 * presence traffic. Guests and signed-out pages never poll.
 */
type InboxState = { requests: number; invites: RoomInvite[]; sent: SentInvite[] };
let state: InboxState = { requests: 0, invites: [], sent: [] };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let timer: ReturnType<typeof setInterval> | undefined;
let running: string | null = null;
export async function refreshInbox(server: string) {
  if (!session()) return;
  try {
    const r = await inbox(server);
    state = { requests: r.requests, invites: r.invites, sent: r.sent ?? [] };
    emit();
  } catch {
    /* offline: try again on the next tick */
  }
}
export function startInbox(server: string | null) {
  if (!server || running === server) return;
  running = server;
  const tick = () => document.visibilityState === "visible" && session() && void refreshInbox(server);
  tick();
  timer = setInterval(tick, 60_000);
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("yachtlab-session", tick);
  // SOC-1: this tab says goodbye when it goes away (other tabs / devices keep the member online). INT-1: only
  // when the server reports socialV2 (an older Worker or SOCIAL_V2 off has no /api/me/presence).
  let goodbye = false;
  void serverFeatures(server).then((f) => (goodbye = socialV2On(f)), () => undefined);
  window.addEventListener("pagehide", () => goodbye && presenceGoodbye(server));
}
export function stopInbox() {
  clearInterval(timer);
  running = null;
}
const dropInvite = (id: string) => {
  state = { ...state, invites: state.invites.filter((i) => i.id !== id) };
  emit();
};
export const useInbox = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => state,
  );

/** Room invites from friends, as small cards on any page (accept joins the room; decline removes it). */
export function InviteToasts({ server, onJoined }: { server: string | null; onJoined: (code: string) => void }) {
  const box = useInbox();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!box.invites.length) return;
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, [box.invites.length]);
  if (!server || !box.invites.length) return null;
  const live = box.invites.filter((i) => i.expires > now);
  if (!live.length) return null;
  const accept = async (inv: RoomInvite) => {
    setBusy(inv.id);
    setError("");
    try {
      const seat = await acceptInvite(server, inv.id);
      saveSeat({ code: seat.code, playerId: seat.playerId, token: seat.token, name: savedName(), at: Date.now() });
      dropInvite(inv.id);
      onJoined(seat.code);
    } catch (e) {
      dropInvite(inv.id);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div ref={keepNoticeSpace} className="invite-toasts" role="region" aria-label={tr("친구 초대")}>
      {live.slice(0, 3).map((inv) => (
        <div key={inv.id} className="invite-toast" role="alert">
          <Mail size={16} aria-hidden="true" />
          <span>
            <strong>{inv.from.nickname}</strong> {tr("님이 친구 대전에 초대했어요")}
            <small>{Math.max(0, Math.ceil((inv.expires - now) / 60_000))}{tr("분 안에 응답해 주세요")}</small>
          </span>
          <button type="button" className="primary" disabled={!!busy} onClick={() => void accept(inv)}>
            {busy === inv.id ? tr("입장 중…") : tr("수락")}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={!!busy}
            onClick={() => {
              dropInvite(inv.id);
              void declineInvite(server, inv.id).catch(() => undefined);
            }}
          >
            {tr("거절")}
          </button>
        </div>
      ))}
      {error && (
        <p className="invite-error" role="alert">
          {error}
          <button type="button" className="icon-button" aria-label={tr("닫기")} onClick={() => setError("")}>
            <X size={14} />
          </button>
        </p>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- friends page --------------------------------------------------------------- */

const savedSeatFor = (code: string) => {
  try {
    return savedSeat(code);
  } catch {
    return null;
  }
};

const STATUS = live(() => ({ online: tr("접속 중"), playing: tr("경기 중"), offline: tr("오프라인"), unknown: tr("상태 확인 불가") } as const));
const STATUS_ORDER = ["playing", "online", "unknown", "offline"];
const SENT_STATE = live(() => ({ pending: tr("응답 기다리는 중"), accepted: tr("수락함"), declined: tr("거절함"), expired: tr("만료됨"), cancelled: tr("취소함") } as const));

export function FriendsPage({ server, go, onEnterRoom }: { server: string | null; go: (r: Route) => void; /** SOC-1: open a friend room (challenge sent). */ onEnterRoom?: (code: string) => void }) {
  const [data, setData] = useState<FriendData | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [profile, setProfile] = useState<FriendProfile | null>(null);
  const [confirm, setConfirm] = useState<PendingAction>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const box = useInbox();
  const signed = !!session();
  // INT-1: SOC-1 social v2 UI only when the server says so (missing key = off).
  const v2 = useSocialV2(server);
  // A shared friend link (?friend=YL…): fill the search with the code once.
  useEffect(() => {
    const linked = linkedFriendCode();
    if (linked) setQuery(linked);
  }, []);
  const load = () => {
    if (!server || !session()) return;
    friends(server)
      .then((d) => (setData(d), setError("")))
      .catch((e: Error) => setError(e.message));
  };
  useEffect(() => {
    load();
    if (!server || !signed) return;
    const t = setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server, signed]);
  if (!server) return <p className="econ-note">{tr("온라인 서버에 연결되어 있지 않아요.")}</p>;
  if (!signed)
    return (
      <section className="econ-page friends-page" aria-labelledby="friends-title">
        <h1 id="friends-title">{tr("친구")}</h1>
        <div className="econ-gate">
          <p>{tr("친구 목록과 친구 초대는 Google 로그인한 회원만 쓸 수 있어요. 게스트는 초대 코드·링크로 친구 대전에 들어갈 수 있어요.")}</p>
          <button type="button" className="primary" onClick={() => go("profile")}>
            {tr("프로필에서 로그인하기")}
          </button>
        </div>
      </section>
    );
  const act = async (fn: () => Promise<unknown>, message = "") => {
    setBusy(true);
    setError("");
    try {
      await fn();
      if (message) setNote(message);
      load();
      void refreshInbox(server);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setError("");
    try {
      setResults(await searchFriends(server, query.trim()));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const openProfile = (code: string) =>
    friendProfile(server, code)
      .then(setProfile)
      .catch((e: Error) => setError(e.message));
  const copy = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.me.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the code is shown on screen */
    }
  };
  const copyLink = async () => {
    if (!data) return;
    const link = friendLink(data.me.code);
    try {
      if (navigator.share) await navigator.share({ title: tr("YachtDiceLab 친구 추가"), text: tr("요트다이스 친구 코드 {code}", { code: data.me.code }), url: link });
      else await navigator.clipboard.writeText(link);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch {
      /* cancelled share sheet: nothing to do */
    }
  };
  // SOC-1: challenge a friend directly (a 1:1 friend room + invite). A still-open challenge is reused.
  const challenge = (code: string, nickname: string) =>
    act(async () => {
      const r = await challengeFriend(server, code);
      if (r.status === "pending") {
        const seat = savedSeatFor(r.invite.room);
        if (seat && onEnterRoom) return onEnterRoom(r.invite.room);
        setNote(tr("{nickname} 님에게 보낸 대전 신청이 아직 응답을 기다리고 있어요.", { nickname }));
        return;
      }
      saveSeat({ code: r.code, playerId: r.playerId, token: r.token, name: savedName(), at: Date.now() });
      setNote(tr("{nickname} 님에게 대전을 신청했어요. 대기실에서 기다려 주세요.", { nickname }));
      onEnterRoom?.(r.code);
    });
  const sorted = data ? [...data.friends].sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.nickname.localeCompare(b.nickname)) : [];
  const sent = (v2 ? box.sent : []).filter((x) => x.kind === "challenge" || x.state !== "pending").slice(0, 8);
  return (
    <section className="econ-page friends-page" aria-labelledby="friends-title">
      <div className="econ-head">
        <h1 id="friends-title">{tr("친구")}</h1>
        {data && (
          <button type="button" className="friend-code" onClick={() => void copy()} aria-label={tr("내 친구 코드 {code} 복사", { code: data.me.code })}>
            <span>{tr("내 친구 코드")}</span>
            <strong>{data.me.code}</strong>
            <Copy size={14} /> {copied ? tr("복사됨") : ""}
          </button>
        )}
        {data && (
          <button type="button" className="text-button" onClick={() => void copyLink()} aria-label={tr("친구 추가 링크 공유")}>
            <Link2 size={14} /> {linkCopied ? tr("링크 복사됨") : tr("링크 공유")}
          </button>
        )}
      </div>
      {data && server && <ReferralInvite server={server} onTerms={() => go("terms")} />}
      {note && <p className="econ-ok" role="status">{note}</p>}
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      <form
        className="friend-search"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input aria-label={tr("친구 찾기")} placeholder={tr("닉네임 전체 또는 친구 코드")} value={query} maxLength={24} onChange={(e) => setQuery(e.target.value)} />
        <button type="submit" className="primary" disabled={busy || !query.trim()}>
          <Search size={16} /> {tr("찾기")}
        </button>
      </form>
      {results && (
        <ul className="friend-list" aria-label={tr("검색 결과")}>
          {results.length === 0 && <li className="econ-note">{tr("찾는 사람이 없어요. 닉네임 전체를 정확히 입력하거나 친구 코드를 받아 보세요.")}</li>}
          {results.map((r) => (
            <li key={r.code}>
              <span className="friend-name">
                <strong>{r.nickname}</strong>
                <small>{r.code}</small>
              </span>
              {r.relation === "self" ? (
                <span className="friend-tag">{tr("나")}</span>
              ) : r.relation === "friend" ? (
                <span className="friend-tag">{tr("친구")}</span>
              ) : r.relation === "outgoing" ? (
                <span className="friend-tag">{tr("요청 보냄")}</span>
              ) : r.relation === "incoming" ? (
                <button type="button" className="primary" disabled={busy} onClick={() => void act(() => friendAction(server, "accept", r.code), tr("{nickname} 님과 친구가 됐어요.", { nickname: r.nickname }))}>
                  {tr("수락")}
                </button>
              ) : r.relation === "blocked" ? (
                <span className="friend-tag">{tr("차단함")}</span>
              ) : (
                <button type="button" className="primary" disabled={busy} onClick={() => void act(() => friendAction(server, "request", r.code).then(() => setResults((rs) => rs?.map((x) => (x.code === r.code ? { ...x, relation: "outgoing" } : x)) ?? null)), tr("친구 요청을 보냈어요."))} aria-label={tr("{nickname} 친구 요청", { nickname: r.nickname })}>
                  <UserPlus size={15} /> {tr("요청")}
                </button>
              )}
              {r.relation !== "self" && (
                <button type="button" className="text-button" onClick={() => void openProfile(r.code)}>
                  {tr("프로필")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!data ? (
        <p className="econ-note" role="status">
          <LoaderCircle size={15} className="spin" /> {tr("불러오는 중…")}
        </p>
      ) : (
        <>
          {data.incoming.length > 0 && (
            <>
              <h2 className="econ-sub">{tr("받은 요청")} {data.incoming.length}</h2>
              <ul className="friend-list" aria-label={tr("받은 친구 요청")}>
                {data.incoming.map((r) => (
                  <li key={r.code}>
                    <span className="friend-name">
                      <strong>{r.nickname}</strong>
                      <small>{r.code}</small>
                    </span>
                    <button type="button" className="primary" disabled={busy} onClick={() => void act(() => friendAction(server, "accept", r.code), tr("{nickname} 님과 친구가 됐어요.", { nickname: r.nickname }))} aria-label={tr("{nickname} 수락", { nickname: r.nickname })}>
                      <Check size={15} /> {tr("수락")}
                    </button>
                    <button type="button" className="secondary" disabled={busy} onClick={() => void act(() => friendAction(server, "decline", r.code))} aria-label={tr("{nickname} 거절", { nickname: r.nickname })}>
                      {tr("거절")}
                    </button>
                    <button type="button" className="text-button" disabled={busy} onClick={() => setConfirm({ title: tr("차단할까요?"), message: tr("{nickname} 님의 요청과 초대를 더 받지 않아요.", { nickname: r.nickname }), confirmLabel: tr("차단"), run: () => void act(() => friendAction(server, "block", r.code), tr("차단했어요.")) })}>
                      {tr("차단")}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h2 className="econ-sub">{tr("친구")} {data.friends.length}</h2>
          {data.friends.length === 0 ? (
            <p className="econ-note">{tr("아직 친구가 없어요. 친구 코드를 알려 주거나 닉네임으로 찾아 보세요.")}</p>
          ) : (
            <ul className="friend-list" aria-label={tr("친구 목록")}>
              {sorted.map((f) => (
                <li key={f.code} data-status={f.status}>
                  <span className={"status-dot s-" + (STATUS[f.status] ? f.status : "unknown")} aria-hidden="true" />
                  <span className="friend-name">
                    <strong>{f.nickname}</strong>
                    <small>{STATUS[f.status] ?? STATUS.unknown}</small>
                  </span>
                  {onEnterRoom && v2 && data.presence === "v2" && (
                    <button type="button" className="text-button" disabled={busy || f.status === "playing"} title={f.status === "playing" ? tr("경기가 끝나면 신청할 수 있어요") : undefined} onClick={() => void challenge(f.code, f.nickname)} aria-label={tr("{nickname}에게 대전 신청", { nickname: f.nickname })}>
                      <Swords size={15} /> {tr("대전")}
                    </button>
                  )}
                  <button type="button" className="text-button" onClick={() => void openProfile(f.code)} aria-label={tr("{nickname} 프로필", { nickname: f.nickname })}>
                    <UserRound size={15} /> {tr("프로필")}
                  </button>
                  <button type="button" className="icon-button" aria-label={tr("{nickname} 친구 삭제", { nickname: f.nickname })} onClick={() => setConfirm({ title: tr("친구를 삭제할까요?"), message: tr("{nickname} 님이 친구 목록에서 빠져요.", { nickname: f.nickname }), confirmLabel: tr("삭제"), run: () => void act(() => friendAction(server, "remove", f.code), tr("친구를 삭제했어요.")) })}>
                    <UserMinus size={16} />
                  </button>
                  <button type="button" className="icon-button" aria-label={tr("{nickname} 차단", { nickname: f.nickname })} onClick={() => setConfirm({ title: tr("차단할까요?"), message: tr("{nickname} 님이 친구에서 빠지고, 요청과 초대를 더 받지 않아요.", { nickname: f.nickname }), confirmLabel: tr("차단"), run: () => void act(() => friendAction(server, "block", f.code), tr("차단했어요.")) })}>
                    <Ban size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {sent.length > 0 && (
            <>
              <h2 className="econ-sub">{tr("보낸 대전 신청·초대")}</h2>
              <ul className="friend-list" aria-label={tr("보낸 대전 신청")}>
                {sent.map((x) => (
                  <li key={x.id} data-state={x.state}>
                    <span className="friend-name">
                      <strong>{x.to.nickname}</strong>
                      <small>{SENT_STATE[x.state]}</small>
                    </span>
                    {x.state === "pending" && (
                      <button type="button" className="secondary" disabled={busy} onClick={() => void act(() => cancelInvite(server, x.id), tr("대전 신청을 취소했어요."))} aria-label={tr("{nickname} 대전 신청 취소", { nickname: x.to.nickname })}>
                        {tr("취소")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <RecentOpponents server={server} />
          {data.outgoing.length > 0 && (
            <>
              <h2 className="econ-sub">{tr("보낸 요청")}</h2>
              <ul className="friend-list" aria-label={tr("보낸 친구 요청")}>
                {data.outgoing.map((r) => (
                  <li key={r.code}>
                    <span className="friend-name">
                      <strong>{r.nickname}</strong>
                      <small>{tr("응답을 기다리는 중")}</small>
                    </span>
                    <button type="button" className="secondary" disabled={busy} onClick={() => void act(() => friendAction(server, "cancel", r.code))} aria-label={tr("{nickname} 요청 취소", { nickname: r.nickname })}>
                      {tr("요청 취소")}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {data.blocked.length > 0 && (
            <details className="friend-blocked">
              <summary>{tr("차단한 사용자")} {data.blocked.length}</summary>
              <ul className="friend-list" aria-label={tr("차단 목록")}>
                {data.blocked.map((r) => (
                  <li key={r.code}>
                    <span className="friend-name">
                      <strong>{r.nickname}</strong>
                    </span>
                    <button type="button" className="secondary" disabled={busy} onClick={() => void act(() => friendAction(server, "unblock", r.code), tr("차단을 풀었어요."))} aria-label={tr("{nickname} 차단 해제", { nickname: r.nickname })}>
                      {tr("차단 해제")}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {v2 && data.me.settings && (
            <label className="friend-setting">
              <input type="checkbox" checked={data.me.settings.presence === "hidden"} disabled={busy} onChange={(e) => void act(() => setFriendSettings(server, { presence: e.target.checked ? "hidden" : "friends" }), e.target.checked ? tr("친구에게 오프라인으로 보여요.") : tr("친구에게 접속 상태를 보여 줘요."))} />
              {tr("접속 상태 숨기기")} <small>{tr("(친구에게 항상 오프라인으로 보여요)")}</small>
            </label>
          )}
        </>
      )}
      {profile && (
        <div className="modal-backdrop" role="presentation" onClick={() => setProfile(null)}>
          <div className="modal opponent-profile" role="dialog" aria-label={tr("친구 프로필")} onClick={(e) => e.stopPropagation()}>
            <h2>{profile.nickname}</h2>
            <p className="profile-fine">
              {profile.code} · {new Date(profile.joinedAt).toLocaleDateString(localeTag(), { year: "numeric", month: "long" })} {tr("가입 · 서버가 확인한 온라인 경기 기준")}
            </p>
            <p>
              {profile.online.games}{tr("경기 ·")} {profile.online.wins}{tr("승")} {profile.online.losses}{tr("패")}{profile.online.draws ? tr(" {draws}무", { draws: profile.online.draws }) : ""}
              {profile.online.best !== null ? tr(" · 최고 {best}점", { best: profile.online.best }) : ""}
            </p>
            {profile.versus && profile.versus.games > 0 && (
              <p data-versus>
                {tr("나와의 전적")} {profile.versus.games}{tr("경기 ·")} {profile.versus.wins}{tr("승")} {profile.versus.losses}{tr("패")}{profile.versus.draws ? tr(" {draws}무", { draws: profile.versus.draws }) : ""}
              </p>
            )}
            {v2 && profile.pins && profile.pins.length > 0 && <ul className="profile-pins" aria-label={tr("대표 업적")}>{profile.pins.map((id) => <li key={id}>{achievementById(id)?.label ?? id}</li>)}</ul>}
            <button type="button" className="secondary" onClick={() => setProfile(null)}>
              {tr("닫기")}
            </button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title ?? ""}
        message={confirm?.message ?? ""}
        confirmLabel={confirm?.confirmLabel ?? tr("확인")}
        cancelLabel={tr("취소")}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const run = confirm?.run;
          setConfirm(null);
          run?.();
        }}
      />
    </section>
  );
}

/** How long a room invite stays valid (server: FRIEND_LIMITS.inviteTtlMs). Only for the countdown shown here. */
const INVITE_TTL_MS = 10 * 60_000;
/** Above this many friends the picker offers a filter by nickname (my own list only; never a lookup). */
const INVITE_FILTER_FROM = 8;
type InviteMark = { kind: "in-room" | "pending" | "recent" | "accepted" | "declined" | "expired" | "not-friend"; expires?: number };
const MARK_LABEL: Record<InviteMark["kind"], string> = live(() => ({ "in-room": tr("참여 중"), pending: tr("초대함"), recent: tr("방금 초대함"), accepted: tr("수락함"), declined: tr("거절함"), expired: tr("만료됨"), "not-friend": tr("친구 아님") }));
/** Marks that make a friend unselectable (already here, an invite still valid, or not a friend any more). */
const LOCKED: InviteMark["kind"][] = ["in-room", "pending", "recent", "accepted", "not-friend"];

/**
 * Waiting room (J): invite friends directly (members). Online friends first; several at once (up to the
 * free seats). The room code / link stay for guests. Results per friend come from the server.
 * BUG-INVITE-UI (D-590–D-594): the dialog is portalled to <body> — inside the dark room-code card it inherited
 * white text (title and nicknames vanished on the white dialog). It shows each friend's profile picture, a
 * status colour per status (unknown is grey, never green), who already sits in the room, invites still valid
 * (no duplicate), and the outcome of every invite (sent / failed / declined / expired).
 */
export function FriendInvite({ server, room, freeSeats }: { server: string; room: string; freeSeats: number }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<FriendData | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  // Outcomes of my invites from this waiting room (kept while the room is open; the inbox store adds the
  // server's view of sent invites, which survives a reload).
  const [result, setResult] = useState<Record<string, { r: string; at: number }>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [now, setNow] = useState(Date.now);
  const box = useInbox();
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(Date.now()), 15_000);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", key);
    return () => (clearInterval(t), window.removeEventListener("keydown", key));
  }, [open]);
  // Fewer free seats (someone joined): drop the picks that no longer fit.
  useEffect(() => setPicked((p) => (p.length > Math.max(0, freeSeats) ? p.slice(0, Math.max(0, freeSeats)) : p)), [freeSeats]);
  if (!session()) return null;
  const load = () =>
    friendsForInvite(server, room)
      .then((d) => {
        setData(d);
        setPicked((p) => p.filter((c) => d.friends.some((f) => f.code === c && !f.inRoom)));
      })
      .catch((e: Error) => setError(e.message));
  const show = () => {
    setOpen(true);
    setError("");
    setNotice("");
    setFilter("");
    setNow(Date.now());
    void load();
    void refreshInbox(server);
  };
  const markOf = (f: FriendData["friends"][number]): InviteMark | null => {
    if (f.inRoom) return { kind: "in-room" };
    const sent = box.sent.filter((x) => x.kind === "room" && x.room === room && x.to.code === f.code).sort((a, b) => b.at - a.at)[0];
    const mine = result[f.code];
    // The newest fact wins: what I just sent here, or the server's record of my invite.
    // A server record from (about) the same time is the same invite and knows more (declined / accepted / expired).
    if (mine && (!sent || sent.at < mine.at - 60_000)) {
      if (mine.r === "not-friend") return { kind: "not-friend" };
      const expires = mine.at + INVITE_TTL_MS;
      if (expires <= now) return { kind: "expired" };
      return { kind: mine.r === "recent" ? "recent" : "pending", expires };
    }
    if (!sent) return null;
    if (sent.state === "pending") return sent.expires > now ? { kind: "pending", expires: sent.expires } : { kind: "expired" };
    if (sent.state === "accepted" || sent.state === "declined" || sent.state === "expired") return { kind: sent.state };
    return null;
  };
  const send = async () => {
    const codes = picked.slice(0, Math.max(0, freeSeats));
    if (!codes.length || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await inviteFriends(server, room, codes);
      const at = Date.now();
      setNow(at);
      setResult((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(r).map(([code, v]) => [code, { r: v, at }])) }));
      setPicked([]);
      const ok = Object.values(r).filter((v) => v === "sent").length;
      const failed = codes.length - ok;
      setNotice(ok && !failed ? tr("{ok}명에게 초대를 보냈어요.", { ok }) : ok ? tr("{ok}명에게 보냈어요. {failed}명은 보내지 못했어요.", { ok, failed }) : tr("초대를 보내지 못했어요. 표시된 상태를 확인해 주세요."));
      void refreshInbox(server);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const order = ["online", "playing", "unknown", "offline"];
  const all = data ? [...data.friends].sort((a, b) => Number(!!a.inRoom) - Number(!!b.inRoom) || order.indexOf(a.status) - order.indexOf(b.status)) : [];
  const q = filter.trim().toLowerCase();
  const list = q ? all.filter((f) => f.nickname.toLowerCase().includes(q) || f.code.toLowerCase() === q) : all;
  const seats = Math.max(0, freeSeats);
  const full = picked.length >= seats;
  const left = (ms?: number) => (ms ? Math.min(INVITE_TTL_MS / 60_000, Math.max(1, Math.ceil((ms - now) / 60_000))) : 0);
  const dialog = (
    <div className="modal-backdrop friend-invite-backdrop" role="presentation" onClick={() => setOpen(false)}>
      <div className="modal friend-invite" role="dialog" aria-modal="true" aria-labelledby="friend-invite-title" onClick={(e) => e.stopPropagation()}>
        <div className="item-detail-head">
          <h2 id="friend-invite-title">{tr("친구 초대")}</h2>
          <button type="button" className="icon-button" aria-label={tr("닫기")} onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
        </div>
        <p className="econ-note friend-invite-meta">
          {seats > 0 ? <>{tr("빈자리")} {seats}{tr("석 · 초대는 10분 동안 유효해요.")}</> : tr("빈자리가 없어요. 자리가 나면 초대할 수 있어요.")}
        </p>
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="friend-invite-notice" role="status">
            {notice}
          </p>
        )}
        {!data ? (
          !error && (
            <p className="econ-note" role="status">
              <LoaderCircle size={15} className="spin" /> {tr("불러오는 중…")}
            </p>
          )
        ) : all.length === 0 ? (
          <p className="econ-note">{tr("친구가 없어요. 친구 메뉴에서 친구를 추가하거나 초대 링크를 보내 주세요.")}</p>
        ) : (
          <>
            {all.length > INVITE_FILTER_FROM && (
              <label className="friend-invite-filter">
                <Search size={15} aria-hidden="true" />
                <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={tr("닉네임으로 찾기")} aria-label={tr("초대할 친구 찾기")} />
              </label>
            )}
            {list.length === 0 ? (
              <p className="econ-note">{tr("찾는 친구가 없어요.")}</p>
            ) : (
              <ul className="friend-list friend-invite-list" aria-label={tr("초대할 친구")}>
                {list.map((f) => {
                  const mark = markOf(f);
                  const locked = !!mark && LOCKED.includes(mark.kind);
                  const checked = picked.includes(f.code);
                  const status = STATUS[f.status] ? f.status : "unknown";
                  return (
                    <li key={f.code} data-status={status} data-mark={mark?.kind} className={checked ? "is-picked" : undefined}>
                      <label className="friend-pick">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={locked || (!checked && full)}
                          aria-label={tr("{nickname} 초대", { nickname: f.nickname })}
                          onChange={(e) => setPicked((p) => (e.target.checked ? (p.includes(f.code) || p.length >= seats ? p : [...p, f.code]) : p.filter((c) => c !== f.code)))}
                        />
                        <span className="friend-invite-avatar">
                          <ProfileAvatar look={f.look as PublicLook | undefined} size={36} />
                          <span className={"status-dot s-" + status} aria-hidden="true" />
                        </span>
                        <span className="friend-name">
                          <strong>{f.nickname}</strong>
                          <small className="friend-status">{STATUS[status]}</small>
                        </span>
                      </label>
                      {mark && (
                        <span className={"friend-tag invite-" + mark.kind}>
                          {MARK_LABEL[mark.kind]}
                          {mark.expires && (mark.kind === "pending" || mark.kind === "recent") ? tr(" · {p0}분", { p0: left(mark.expires) }) : ""}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
        <div className="friend-invite-foot">
          <span className="friend-invite-count" aria-live="polite">
            {seats > 0 ? tr("{p0} / {seats}명 선택", { p0: picked.length, seats }) : tr("빈자리 없음")}
          </span>
          <button type="button" className="primary" disabled={busy || picked.length === 0 || seats === 0} onClick={() => void send()}>
            {busy ? tr("보내는 중…") : picked.length ? tr("{p0}명 초대하기", { p0: picked.length }) : tr("초대할 친구를 고르세요")}
          </button>
        </div>
      </div>
    </div>
  );
  return (
    <>
      <button type="button" className="secondary" onClick={show} disabled={freeSeats <= 0}>
        <UserPlus size={15} /> {tr("친구 초대")}
      </button>
      {open && createPortal(dialog, document.body)}
    </>
  );
}
