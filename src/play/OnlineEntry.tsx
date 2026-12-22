import { BrandMark } from "../ui/BrandLoading";
import { useEffect, useState } from "react";
import { ArrowRight, Eye, LogIn, Plus, Shuffle, UserRound, UsersRound } from "lucide-react";
import {
  checkSeat,
  createRoom,
  forgetSeat,
  joinRoom,
  publicRooms,
  publicWatchKey,
  refreshSeats,
  roomFromUrl,
  roomSummary,
  saveName,
  saveSeat,
  savedSeat,
  savedSeats,
  SEAT_MAX_AGE_MS,
  serverFeatures,
  setRoomInUrl,
  serverActivity,
  type ServerActivity,
  type Features,
  type PublicRoom,
  type SavedSeat,
  type SeatState,
} from "../online/client";
import type { MatchController } from "../online/useBackgroundMatch";
import type { RoomSummary } from "../online/wire";
import { PlayerTag } from "./Looks";
import { useNickname } from "../identity/display-name";
import { ROUND_LIMITS, TURN_LIMITS } from "../online/wire";
import type { RoomSettings } from "../online/room";
import "./online-entry.css";
import { tr } from "../i18n/tm";
import { live } from "../i18n/live";


/** The nickname this screen will use (edited on the profile page only). */
function NickLine({ name }: { name: string }) {
  return (
    <p className="online-nick">
      <UserRound size={14} aria-hidden="true" /> <strong>{name}</strong>{tr("(으)로 참가해요 ·")} <a href="#profile">{tr("프로필에서 변경")}</a>
    </p>
  );
}

type Seat = { code: string; playerId: string; token: string };

/**
 * Invite link (`…/YachtLab/?room=CODE#online`): a screen for exactly that room — no code to type.
 * The saved nickname is filled in; one clear "입장하기" button joins. Rooms that cannot be joined
 * (missing/expired, full, already playing, finished) say so. The seat token never appears in the URL.
 */
function InviteJoin({ server, code, onJoined, onOther }: { server: string; code: string; onJoined: (seat: Seat, name: string) => void; onOther: () => void }) {
  const name = useNickname();
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [state, setState] = useState<"loading" | "missing" | "error" | "ready">("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = () => {
    setState("loading");
    roomSummary(server, code)
      .then((summary) => {
        setRoom(summary);
        setState("ready");
      })
      .catch((e: unknown) => setState((e as { code?: string })?.code === "ROOM_NOT_FOUND" ? "missing" : "error"));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [code]);
  const trimmed = name.trim();
  const joinable = !!room && room.status === "lobby" && room.players.length < room.seats;
  const join = async () => {
    setBusy(true);
    setError("");
    try {
      onJoined(await joinRoom(server, code, trimmed), trimmed);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      if ((e as { code?: string })?.code !== "NAME_TAKEN") load(); // the room may have changed meanwhile
    } finally {
      setBusy(false);
    }
  };
  const blocked =
    state === "missing"
      ? tr("방을 찾을 수 없어요. 링크가 만료되었거나 방이 삭제되었어요.")
      : state === "error"
        ? tr("서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.")
        : room && room.status === "playing"
          ? tr("이미 경기가 진행 중인 방이에요.")
          : room && room.status === "finished"
            ? tr("이미 끝난 경기예요.")
            : room && !joinable
              ? room.seats > 2 ? tr("방이 가득 찼어요.") : tr("이미 두 명이 모두 들어온 방이에요.")
              : "";
  return (
    <section className="setup online-entry online-invite-join" aria-labelledby="online-title">
      <h1 id="online-title" className="sr-only">{tr("온라인 대전 초대")}</h1>
      <div className="setup-body">
        {state === "loading" ? (
          <p className="online-lead" role="status">
            <BrandMark /> {tr("방 정보를 불러오는 중…")}
          </p>
        ) : (
          <>
            <div className="online-invite-card">
              <span>{tr("초대 코드")} {code}</span>
              <strong>{room?.players[0] ? tr("{p0} 님의 방에 초대받았어요", { p0: room.players[0] }) : tr("온라인 대전 방")}</strong>
              {room && room.seats > 2 && (
                <span className="invite-size">
                  {room.players.length}/{room.seats}{tr("명 ·")} {room.mode === "simultaneous" ? tr("동시 진행") : tr("순서대로")}
                </span>
              )}
            </div>
            {blocked ? (
              <p className="online-invite-blocked" role="alert">
                {blocked}
              </p>
            ) : (
              <div className="online-invite-form">
                <button type="button" className="primary online-start" disabled={busy} onClick={() => void join()}>
                  <LogIn size={17} /> {busy ? tr("입장 중…") : tr("입장하기")}
                </button>
                <NickLine name={trimmed} />
              </div>
            )}
            {error && (
              <p className="error-message" role="alert">
                {error}
              </p>
            )}
          </>
        )}
        <button type="button" className="text-button online-leave" onClick={onOther}>
          {tr("다른 방 만들기 · 코드로 입장")}
        </button>
      </div>
    </section>
  );
}

type Tab = "quick" | "friend" | "watch";
const TAB_KEY = "yachtlab.online.tab";
/** Home (D-243): a mode card opens the online screen on a given tab (the screen reads the remembered tab). */
export function rememberOnlineTab(tab: "quick" | "friend" | "watch") {
  try {
    localStorage.setItem(TAB_KEY, tab);
  } catch {
    /* ignore */
  }
}
const readTab = (): Tab => {
  try {
    const t = localStorage.getItem(TAB_KEY);
    return t === "friend" || t === "watch" || t === "quick" ? t : "quick";
  } catch {
    return "quick";
  }
};
/**
 * Online start screen with three tabs: 빠른 대전 (random opponent), 친구 대전 (invite code), 관전방
 * (public matches). An invite link (`?room=CODE`) opens InviteJoin for that room instead.
 * A server without quick match (older Worker, local Node dev server) shows the friend tab only.
 */
export default function OnlineEntry({ server, onEnter, onBack, match, onWatch }: { server: string; onEnter: (code: string, quick?: boolean) => void; onBack: () => void; match: MatchController; onWatch: (code: string, key: string) => void }) {
  const name = useNickname();
  const [inviteCode, setInviteCode] = useState<string | null>(roomFromUrl);
  const [features, setFeatures] = useState<Features | null>(null);
  const [tab, setTabState] = useState<Tab>(readTab);
  const setTab = (t: Tab) => {
    setTabState(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    let live = true;
    void serverFeatures(server).then((f) => live && setFeatures(f));
    return () => {
      live = false;
    };
  }, [server]);

  // Invite link: if this browser already sits in that room, go straight back in (refresh / second tab).
  useEffect(() => {
    if (inviteCode && savedSeat(inviteCode)) onEnter(inviteCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trimmed = name.trim();
  const enter = (seat: Seat, as = trimmed, quick = false) => {
    saveName(as);
    saveSeat({ ...seat, name: as, at: Date.now() });
    onEnter(seat.code, quick);
  };
  if (inviteCode && !savedSeat(inviteCode))
    return (
      <InviteJoin
        server={server}
        code={inviteCode}
        onJoined={(seat, as) => enter(seat, as)}
        onOther={() => {
          setRoomInUrl(null);
          setInviteCode(null);
          // "다른 방 만들기 · 코드로 입장" means the friend tab.
          setTab("friend");
        }}
      />
    );
  const quickOn = !!features?.quickMatch;
  const shown: Tab = !features ? tab : !quickOn && tab !== "friend" ? "friend" : tab;
  return (
    <section className="setup online-entry" aria-labelledby="online-title">
      <h1 id="online-title" className="sr-only">{tr("온라인 대전")}</h1>
      <div className="setup-body">
        {quickOn && (
          <div className="online-tabs" role="tablist" aria-label={tr("온라인 대전 메뉴")}>
            {(
              [
                ["quick", tr("빠른 대전"), Shuffle],
                ["friend", tr("친구 대전"), UsersRound],
                ["watch", tr("관전방"), Eye],
              ] as const
            ).map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={shown === id} className={shown === id ? "active" : ""} onClick={() => setTab(id)}>
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>
        )}
        {shown !== "watch" && <NickLine name={trimmed} />}
        {!features ? (
          <p className="online-lead" role="status">
            <BrandMark /> {tr("서버 정보를 불러오는 중…")}
          </p>
        ) : shown === "quick" ? (
          <QuickPanel name={trimmed} match={match} />
        ) : shown === "watch" ? (
          <WatchRooms server={server} activityOn={!!features.activity} onWatch={onWatch} />
        ) : (
          <FriendPanel defaultTurnTimeoutMs={features.defaultTurnTimeoutMs} createSettings={!!features.createSettings} dynamicRooms={!!features.dynamicRooms} server={server} name={trimmed} enter={enter} onEnter={onEnter} />
        )}
      </div>
    </section>
  );
}

const formatLimit = (ms: number | null) => ms === null ? tr("시간 제한 없음") : tr("{p0}초", { p0: ms / 1000 });

/** Invite a friend: create a room or join with a code (the original online screen). */
/** FRIEND-ROOM-1: rooms on a server with `dynamicRooms` take up to this many players; the host changes it in the waiting room. */
const DYNAMIC_ROOM_SIZE = 4;

function FriendPanel({ server, name, enter, onEnter, createSettings, dynamicRooms, defaultTurnTimeoutMs }: { createSettings: boolean; dynamicRooms: boolean; defaultTurnTimeoutMs?: number | null; server: string; name: string; enter: (seat: Seat) => void; onEnter: (code: string) => void }) {
  const [code, setCode] = useState("");
  const [size, setSize] = useState(() => {
    try {
      const n = Number(localStorage.getItem("yachtlab.online.size"));
      return Number.isInteger(n) && n >= 2 && n <= 20 ? n : 2;
    } catch {
      return 2;
    }
  });
  // Without an explicit selection, preserve the deployment's existing room default.
  const [settings, setSettings] = useState<RoomSettings | null>(null);
  const mode = settings?.mode ?? "turns";
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState("");
  const run = async (kind: "create" | "join") => {
    const target = code.trim().toUpperCase();
    if (kind === "join" && !/^[A-Z2-9]{6}$/.test(target)) return setError(tr("초대 코드 6자리를 입력해 주세요."));
    setBusy(kind);
    setError("");
    try {
      try {
        if (kind === "create" && !dynamicRooms) localStorage.setItem("yachtlab.online.size", String(size));
      } catch {
        /* ignore */
      }
      enter(kind === "create" ? await createRoom(server, name, dynamicRooms ? DYNAMIC_ROOM_SIZE : size, createSettings && settings ? settings : undefined) : await joinRoom(server, target, name));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <div className="online-actions friend-entry-choices">
        <form className="online-card" aria-labelledby="create-room-title" onSubmit={(event) => {
          event.preventDefault();
          void run("create");
        }}>
          <h2 id="create-room-title"><Plus size={18} aria-hidden="true" /> {tr("새 방 만들기")}</h2>
          {dynamicRooms ? (
            <p className="room-size-note">{tr("최대 {n}명 · 대기실에서 바꿀 수 있어요", { n: DYNAMIC_ROOM_SIZE })}</p>
          ) : (
            <label className="room-size">
              {tr("최대 인원")}
              <select aria-label={tr("최대 인원")} value={size} onChange={(e) => setSize(Number(e.target.value))}>
                {Array.from({ length: 19 }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>{n === 2 ? tr("2명 (1:1)") : tr("{n}명", { n })}</option>
                ))}
              </select>
            </label>
          )}
          {createSettings && (
            <>
              <label className="room-size">
                {tr("진행 방식")}
                <select value={mode} onChange={(event) => {
                  const simultaneous = event.target.value === "simultaneous";
                  setSettings(simultaneous ? { mode: "simultaneous", timeoutMs: 90_000 } : null);
                }}>
                  <option value="turns">{tr("순서대로")}</option>
                  <option value="simultaneous">{tr("동시 진행")}</option>
                </select>
              </label>
              <label className="room-size">
                {mode === "simultaneous" ? tr("라운드 제한 시간") : tr("턴 제한 시간")}
                <select value={settings ? String(settings.timeoutMs) : "default"} onChange={(event) => {
                  const selected = event.target.value;
                  setSettings(selected === "default" ? null : { mode, timeoutMs: selected === "null" ? null : Number(selected) });
                }}>
                  {mode === "turns" && <option value="default">{defaultTurnTimeoutMs === undefined ? tr("선택 안 함") : tr("{p0} (기본)", { p0: formatLimit(defaultTurnTimeoutMs) })}</option>}
                  {(mode === "simultaneous" ? ROUND_LIMITS : TURN_LIMITS.filter((ms) => ms !== defaultTurnTimeoutMs)).map((ms) => (
                    <option key={String(ms)} value={String(ms)}>{formatLimit(ms)}</option>
                  ))}
                </select>
              </label>
            </>
          )}
          <button type="submit" className="primary" disabled={!!busy}>
            {busy === "create" ? tr("만드는 중…") : tr("방 만들기")}
          </button>
        </form>
        <form className="online-card" aria-labelledby="join-room-title" onSubmit={(event) => {
          event.preventDefault();
          void run("join");
        }}>
          <h2 id="join-room-title"><LogIn size={18} aria-hidden="true" /> {tr("방 참가하기")}</h2>
          <label className="friend-entry-code">
            {tr("초대 코드")}
            <input
              className="online-code-input"
              value={code}
              maxLength={6}
              placeholder="ABC234"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            />
          </label>
          <button type="submit" className="secondary" disabled={!!busy}>
            {busy === "join" ? tr("입장 중…") : tr("입장하기")}
          </button>
        </form>
      </div>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      <ResumeRooms server={server} onEnter={onEnter} />
    </>
  );
}

const STATE_LABEL: Record<SeatState, string> = live(() => ({ lobby: tr("대기 중"), playing: tr("경기 중"), finished: tr("경기 종료"), unknown: tr("확인하지 못함") }));

/**
 * BUG-ROOM (D-320, D-323): rooms this browser sits in, checked against the server each time the panel opens. Rooms
 * that were cleaned up, and seats that were freed or left, disappear; the rest show their state. A waiting or
 * finished room can be left from here (the server frees the seat); a match in progress is left from the board
 * (기권), never silently. A seat the server could not be asked about can be removed from this device only.
 */
function ResumeRooms({ server, onEnter }: { server: string; onEnter: (code: string) => void }) {
  type Row = SavedSeat & { state: SeatState | "checking" };
  const [rows, setRows] = useState<Row[]>(() => savedSeats().filter((s) => Date.now() - s.at <= SEAT_MAX_AGE_MS).map((s) => ({ ...s, state: "checking" })));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void refreshSeats(server).then((list) => live && setRows(list));
    return () => {
      live = false;
    };
  }, [server]);
  const drop = (code: string) => setRows((list) => list.filter((r) => r.code !== code));
  const leave = async (row: Row) => {
    setBusy(row.code);
    setError("");
    try {
      if (row.state === "unknown") {
        forgetSeat(row.code);
        return drop(row.code);
      }
      const r = await checkSeat(server, row, true);
      if (r.seat === "gone") {
        forgetSeat(row.code);
        drop(row.code);
      } else setRows((list) => list.map((x) => (x.code === row.code ? { ...x, state: r.status } : x)));
    } catch (e) {
      if ((e as { code?: string })?.code === "ROOM_NOT_FOUND") {
        forgetSeat(row.code);
        drop(row.code);
      } else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const shown = rows.slice(0, 3);
  if (!shown.length) return null;
  return (
    <div className="online-resume">
      <span className="setup-label">{tr("참가 중인 방")}</span>
      {shown.map((seat) => (
        <div key={seat.code} className="online-resume-row" data-state={seat.state}>
          <button type="button" className="online-resume-item" disabled={seat.state === "checking" || busy === seat.code} onClick={() => onEnter(seat.code)}>
            <span>
              <strong>{seat.code}</strong> · {seat.name}
              <small className="online-resume-state">{seat.state === "checking" ? tr("확인 중…") : STATE_LABEL[seat.state]}</small>
            </span>
            <span>
              {seat.state === "finished" ? tr("결과 보기") : tr("다시 들어가기")} <ArrowRight size={14} />
            </span>
          </button>
          {seat.state !== "checking" && seat.state !== "playing" && (
            <button type="button" className="text-button online-resume-leave" disabled={busy === seat.code} aria-label={tr("{code} 방 {p1}", { code: seat.code, p1: seat.state === "unknown" ? tr("목록에서 지우기") : tr("나가기") })} onClick={() => void leave(seat)}>
              {busy === seat.code ? tr("처리 중…") : seat.state === "unknown" ? tr("목록에서 지우기") : tr("나가기")}
            </button>
          )}
          {seat.state === "playing" && <small className="online-resume-hint">{tr("나가려면 들어가서 기권해 주세요.")}</small>}
        </div>
      ))}
      {error && <p className="error-message" role="alert">{error}</p>}
    </div>
  );
}

function QuickPanel({ name, match }: { name: string; match: MatchController }) {
  // UX-AUDIT-1: the server AI match was retired; AI opponents are the offline 사람 vs AI game.
  const idle = match.state.phase === "idle" || (match.state.phase === "error" && match.state.code !== "NETWORK");
  return (
    <>
      <button type="button" className="primary online-start" disabled={!idle} onClick={() => match.start(name)}>
        <Shuffle size={17} /> {tr("빠른 대전 시작")}
      </button>
      <p className="quick-public-note">
        <Eye size={13} aria-hidden="true" /> {tr("빠른 대전은 관전방에 공개돼요(보기 전용).")}
      </p>
    </>
  );
}

/** Public spectating list: refreshed every 10 s while this tab is visible; the live connection opens only on 관전하기. */
function WatchRooms({ server, activityOn, onWatch }: { server: string; activityOn: boolean; onWatch: (code: string, key: string) => void }) {
  const [activity, setActivity] = useState<ServerActivity | null>(null);
  const [rooms, setRooms] = useState<PublicRoom[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      publicRooms(server)
        .then((r) => live && (setRooms(r), setError("")))
        .catch((e: Error) => live && setError(e.message));
    };
    load();
    const loadActivity = () => {
      if (activityOn && document.visibilityState !== "hidden") {
        void serverActivity(server).then((data) => live && setActivity(data)).catch(() => live && setActivity(null));
      }
    };
    loadActivity();
    const updateActivity = activityOn ? setInterval(loadActivity, 30_000) : undefined;
    const t = setInterval(load, 10_000);
    return () => {
      live = false;
      clearInterval(t);
      clearInterval(updateActivity);
    };
  }, [server, activityOn]);
  const watch = async (code: string) => {
    setBusy(code);
    setError("");
    try {
      const { key } = await publicWatchKey(server, code);
      onWatch(code, key);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };
  return (
    <div className="watch-rooms">
      {activity && <p>
        {tr("빠른 대전 대기")} {activity.waiting}{tr("명")}
        {activity.playing && tr(" · 진행 중 {p0}경기", { p0: Object.values(activity.playing).reduce((sum, count) => sum + count, 0) })}
        {activity.privatePlaying !== null && tr(" · 비공개 {privatePlaying}경기", { privatePlaying: activity.privatePlaying })}
      </p>}
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {rooms === null ? (
        <p className="online-lead" role="status">
          <BrandMark /> {tr("불러오는 중…")}
        </p>
      ) : rooms.length === 0 ? (
        <p className="watch-empty">{tr("지금 공개된 경기가 없어요.")}</p>
      ) : (
        <ul className="watch-list" aria-label={tr("공개 경기")}>
          {rooms.map((r) => (
            <li key={r.code}>
              <div className="watch-players">
                {r.players.map((p, i) => (
                  <span key={i} className="watch-player">
                    <PlayerTag name={p.name} look={p.look} compact />
                    <strong>{p.score}</strong>
                  </span>
                ))}
              </div>
              <span className="watch-meta">
                {r.kind === "friend" ? tr("친구 대전 · ") : ""}{r.round}/{r.rounds ?? 12} {tr("라운드 · 관전")} {r.spectators}/{r.max}
              </span>
              <button type="button" className="secondary" disabled={busy !== null || r.spectators >= r.max} onClick={() => void watch(r.code)}>
                <Eye size={15} /> {r.spectators >= r.max ? tr("가득 참") : busy === r.code ? tr("연결 중…") : tr("관전하기")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
