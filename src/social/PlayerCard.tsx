import { localeTag } from "../i18n/locale";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, Clock, Medal, Trophy, X } from "lucide-react";
import { publicProfile, type PublicProfile } from "../identity/account-client";
import { achievementById } from "../economy/live/config";
import { itemById, type PublicLook } from "../economy/live/catalog";
import { useSettings } from "../settings";
import { useSocialV2 } from "../shell/entries";
import { ProfileAvatar, type PlayerTone } from "../play/Looks";
import { FriendRequestButton } from "./FriendRequestButton";
import "./player-card.css";
import { tr } from "../i18n/tm";

/**
 * A player's card during (and after) an online match — NEXT-2 add-on §1. One tap on a seat chip opens
 * it directly (the old "정보" popover with the upper-bonus figure and a second "프로필 보기" step is
 * gone; the upper bonus stays on the scoreboard). Shows only what is already public:
 *   look      the server-validated look the table already has (picture + frame, name effect, title)
 *   numbers   `GET /api/profiles/:id` — join month and server-verified online totals (same as before)
 *   friends   the shared FriendRequestButton (server-verified relation, one request per tap)
 * Never shown: e-mail, account id, private records. Guests and the server AI have no account: their
 * card says so instead of guessing anything.
 *
 * Opening it changes nothing in the match: it is a layer over the page (portal to <body>), the turn
 * clock keeps running and is repeated inside the card, and when my turn starts the close button turns
 * into "내 차례 진행하기".
 */
export type CardRole = "me" | "opponent" | "ai" | "guest";
export type CardSeat = { playerId: string; name: string; look?: PublicLook | null; tone: PlayerTone; role: CardRole; userId?: string | null };
export type CardTurn = { mine: boolean; name: string; remaining: number | null; finished: boolean };

const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; value: PublicProfile }>();
/** Cached public profile (opening the same card again within a minute makes no request). */
function loadProfile(server: string, userId: string): Promise<PublicProfile> {
  const key = server + "|" + userId;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit.value);
  return publicProfile(server, userId).then((value) => {
    cache.set(key, { at: Date.now(), value });
    return value;
  });
}
export const clearPlayerCardCache = () => cache.clear();

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
/** Same definition as the profile page (src/identity/records.ts): a draw counts half. */
export const winRate = (o: PublicProfile["online"]) => (o.games > 0 ? Math.round(((o.wins + o.draws / 2) / o.games) * 100) : null);

export function PlayerCard({ server, seat, room, turn, onClose }: { server: string | null; seat: CardSeat; room?: string | null; turn?: CardTurn; onClose: () => void }) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [error, setError] = useState("");
  const v2 = useSocialV2(server);
  const { opponentFx } = useSettings();
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const userId = seat.role === "ai" ? null : seat.userId ?? null;

  useEffect(() => {
    setProfile(null);
    setError("");
    if (!server || !userId) return;
    let alive = true;
    loadProfile(server, userId)
      .then((p) => alive && setProfile(p))
      .catch((e: Error) => alive && setError(e.message || tr("프로필을 불러오지 못했어요.")));
    return () => {
      alive = false;
    };
  }, [server, userId]);

  // Keyboard: Esc closes, focus starts on the close button and returns where it was.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onCloseRef.current());
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("keydown", esc, true);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  const mine = seat.role === "me";
  const showFx = mine || opponentFx;
  const look = seat.look ?? null;
  const nameItem = itemById(look?.nameFx);
  const nameCss = showFx && nameItem?.look.css ? ` ${nameItem.look.css} fx-lv${look?.nameFxLv ?? 1}` : "";
  const titleItem = itemById(look?.title);
  const title = titleItem?.look.text ?? "";
  const myTurnNow = !!turn && turn.mine && !turn.finished;
  const label = mine ? tr("내 프로필") : tr("{name} 프로필", { name: seat.name });
  const rate = profile ? winRate(profile.online) : null;
  const badge = mine ? tr("나") : seat.role === "ai" ? "AI" : seat.role === "guest" ? tr("비회원") : null;

  return createPortal(
    <div className="player-card-layer" role="presentation" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`player-card tone-${seat.tone}`} role="dialog" aria-modal="false" aria-label={label} data-role={seat.role}>
        <header className="player-card-head">
          <ProfileAvatar look={look} me={mine} tone={seat.tone} size={64} />
          <div className="player-card-id">
            <p className="player-card-name">
              <span className={"player-name" + nameCss} data-text={seat.name}>{seat.name}</span>
              {badge && <em className={"player-card-badge" + (seat.role === "ai" ? " ai" : "")}>{seat.role === "ai" && <Bot size={12} aria-hidden="true" />}{badge}</em>}
            </p>
            {title && <span className={"player-title" + (titleItem?.look.css ? " " + titleItem.look.css : "")} data-title={titleItem?.id}>{title}</span>}
            {profile && <p className="player-card-since">{new Date(profile.joinedAt).toLocaleDateString(localeTag(), { year: "numeric", month: "long" })} {tr("가입")}</p>}
          </div>
          <button type="button" className="player-card-x" aria-label={tr("프로필 닫기")} onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {seat.role === "ai" ? (
          <p className="player-card-note">{tr("서버에서 움직이는 AI 상대예요. 전적과 친구 기능이 없어요.")}</p>
        ) : !userId ? (
          <p className="player-card-note">{tr("비회원 플레이어라 공개 전적이 없어요.")}{mine ? tr(" 로그인하면 전적이 쌓여요.") : ""}</p>
        ) : error ? (
          <p className="player-card-note" role="alert">{error}</p>
        ) : !profile ? (
          <dl className="player-card-stats loading" aria-busy="true" aria-label={tr("전적 불러오는 중")}>
            {[0, 1, 2, 3].map((i) => <div key={i}><dt>&nbsp;</dt><dd>&nbsp;</dd></div>)}
          </dl>
        ) : (
          <>
            <dl className="player-card-stats" aria-label={tr("온라인 대전 전적 (서버 확인)")}>
              <div><dt>{tr("온라인 대전")}</dt><dd>{profile.online.games}<small>{tr("경기")}</small></dd></div>
              <div><dt>{tr("승 · 무 · 패")}</dt><dd>{profile.online.wins} · {profile.online.draws} · {profile.online.losses}</dd></div>
              <div><dt>{tr("승률")}</dt><dd>{rate === null ? "—" : <>{rate}<small>%</small></>}</dd></div>
              <div><dt>{tr("최고 점수")}</dt><dd>{profile.online.best ?? "—"}{profile.online.best !== null && <small>{tr("점")}</small>}</dd></div>
            </dl>
            {v2 && profile.pins && profile.pins.length > 0 && (
              <ul className="player-card-pins" aria-label={tr("대표 업적")}>
                {profile.pins.map((id) => <li key={id}><Medal size={13} aria-hidden="true" />{achievementById(id)?.label ?? id}</li>)}
              </ul>
            )}
            <p className="player-card-fine"><Trophy size={12} aria-hidden="true" /> {tr("서버가 확인한 온라인 경기 기준")}</p>
          </>
        )}

        {userId && !mine && <div className="player-card-friend"><FriendRequestButton server={server} userId={userId} nickname={seat.name} room={room} /></div>}

        <footer className={"player-card-turn" + (myTurnNow ? " my-turn" : "")}>
          {turn && !turn.finished && (
            <p role="status" aria-live="polite">
              <Clock size={14} aria-hidden="true" />
              {myTurnNow ? tr("나의 차례예요") : tr("{name} 님의 차례", { name: turn.name })}
              {turn.remaining !== null && <b>{clock(turn.remaining)}</b>}
            </p>
          )}
          <button ref={closeRef} type="button" className={myTurnNow ? "primary" : "secondary"} onClick={onClose}>
            {myTurnNow ? tr("내 차례 진행하기") : tr("경기로 돌아가기")}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
