import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import "./testlab.css";
import { LabSession, LabSessionError, LAB_SESSION_MESSAGES, labAuthServerUrl } from "./lab-session";
import { LabApiError, clearLabBrowserData, labAuth, labMakeRoom, labPurge, labRooms, labSetDice, seedSeatStorage, type LabAuth, type LabRoomRow, type LabSeat } from "./lab-api";
import { BUILD_ID } from "../version";
import { buildReport } from "./diagnostics";
import { LOOK_PRESETS, buildLook, seeded, type LookPreset } from "./looks";
import { labServerUrl, type LabFaults, type LabHost } from "./mode";
import type { FaultControl } from "./faults";
import { SeatMonitor, type TrailEntry } from "./seat-monitor";

/**
 * TEST-LAB-1 — 온라인 테스트 연구실 (#test-lab). One person plays 2–4 seats (plus spectators) of a REAL online match on the
 * isolated lab server: every seat is the real app page in a full-size same-origin iframe with its own storage and its own
 * WebSocket (src/testlab/isolation.ts), so each one is a separate client of the real room engine. The console adds the seat
 * switcher, a status chip per seat, an optional autopilot per seat and clean-up. It holds the administrator lab session
 * (LAB-FIX-1: issued by the game Worker to the signed-in administrator, kept in memory only, renewed while open; there is no key to
 * type) and hands its token to the seat pages through `window.__ylLabHost`. The only production call is that session request.
 * Docs: docs/online/TEST-LAB.md.
 */
const SESSION_KEY = "yl.tl.console.session";
/** Older builds kept a typed lab key here; it is removed on open. */
const LEGACY_KEY_STORE = "yl.tl.console.key";
const MAX_SEATS = 4;
type Phase = "setup" | "stage";
type Mode = "turns" | "simultaneous";
type SeatDef = { name: string; look: LookPreset };
type Session = { lab: string; code: string | null; seats: { slot: number; name: string; look: LookPreset; lookSeed: number; seat?: LabSeat }[]; spectators: { slot: number; sid: string; key: string }[]; mode: Mode; createdAt: number };
type SizeId = "fit" | "p390" | "p360" | "p320" | "l844" | "t768" | "pc";
const SIZES: { id: SizeId; label: string; w?: number; h?: number }[] = [
  { id: "fit", label: "내 화면 그대로" },
  { id: "p390", label: "폰 390×844", w: 390, h: 844 },
  { id: "p360", label: "폰 360×740", w: 360, h: 740 },
  { id: "p320", label: "소형 320×568", w: 320, h: 568 },
  { id: "l844", label: "가로 844×390", w: 844, h: 390 },
  { id: "t768", label: "태블릿 768×1024", w: 768, h: 1024 },
  { id: "pc", label: "PC 1280×800", w: 1280, h: 800 },
];
const TIMEOUTS: { value: number | null; label: string }[] = [
  { value: null, label: "제한 없음" },
  { value: 30_000, label: "30초" },
  { value: 60_000, label: "60초" },
  { value: 120_000, label: "120초" },
];

/** Dice scripts of the console: the faces are used in order, one per die that is rolled (5 dice = one full roll). */
const DICE_PRESETS: { id: string; label: string; faces: number[] }[] = [
  { id: "yacht", label: "야추 (6 × 5)", faces: [6, 6, 6, 6, 6] },
  { id: "ones", label: "전부 1", faces: [1, 1, 1, 1, 1] },
  { id: "large", label: "라지 스트레이트 (1~5)", faces: [1, 2, 3, 4, 5] },
  { id: "full", label: "풀하우스 (3 3 5 5 5)", faces: [3, 3, 5, 5, 5] },
  { id: "four", label: "포 오브 어 카인드 (4 4 4 4 2)", faces: [4, 4, 4, 4, 2] },
  { id: "random", label: "무작위로 되돌리기", faces: [] },
];
/** "1 2 3 4 5", "12345" or "1,2,3" → faces, or null when something is not a die. */
const parseFaces = (text: string): number[] | null => {
  const digits = text.replace(/[\s,]+/g, "");
  return /^[1-6]{0,60}$/.test(digits) ? [...digits].map(Number) : null;
};
const newLab = () => crypto.randomUUID().replace(/-/g, "").slice(0, 8);
const read = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: the session lives in this tab only */
  }
};

function useMonitor(monitor: SeatMonitor | undefined) {
  return useSyncExternalStore(
    useCallback((fn) => (monitor ? monitor.subscribe(fn) : () => undefined), [monitor]),
    () => monitor?.snapshot ?? null,
  );
}

function SeatChip({ slot, name, monitor, active, onPick }: { slot: number; name: string; monitor?: SeatMonitor; active: boolean; onPick: () => void }) {
  const snap = useMonitor(monitor);
  const view = snap?.view;
  const me = view?.players.find((p) => p.playerId === view.you?.playerId);
  const myTurn = !!view?.legal;
  const state = !snap ? "—" : snap.fatal ? "끊김" : snap.status !== "online" ? "연결 중" : view?.status === "lobby" ? "대기실" : view?.status === "finished" ? "종료" : myTurn ? "내 차례" : "대기";
  return (
    <button type="button" className="tl-chip" data-active={active} data-state={snap?.status ?? "none"} data-turn={myTurn} aria-pressed={active} onClick={onPick}>
      <span className="tl-chip-no">P{slot}</span>
      <span className="tl-chip-name">{name}</span>
      <span className="tl-chip-state">
        {state}
        {view?.status === "playing" ? ` · ${view.round}/12` : ""}
        {me ? ` · ${me.total}점` : ""}
        {snap?.auto ? " · 자동" : ""}
      </span>
    </button>
  );
}

export default function TestLab({ onExit }: { onExit?: () => void }) {
  const server = labServerUrl();
  // LAB-FIX-1: no typed key. The administrator session lives in this object's memory (src/testlab/lab-session.ts); a key an older
  // build left in this browser is removed.
  const authServer = labAuthServerUrl();
  const [lost, setLost] = useState("");
  const lab = useRef<LabSession | null>(null);
  if (!lab.current) {
    for (const store of [localStorage, sessionStorage]) {
      try {
        store.removeItem(LEGACY_KEY_STORE);
      } catch {
        /* storage unavailable */
      }
    }
    lab.current = new LabSession(authServer, (reason) => {
      setAuth(null);
      setLost(LAB_SESSION_MESSAGES[reason]);
    });
  }
  const token = useCallback(() => lab.current!.token(), []);
  const [auth, setAuth] = useState<LabAuth | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>("setup");
  const [count, setCount] = useState(3);
  const [mode, setMode] = useState<Mode>("simultaneous");
  const [timeoutMs, setTimeoutMs] = useState<number | null>(120_000);
  const [defs, setDefs] = useState<SeatDef[]>(() => Array.from({ length: MAX_SEATS }, (_, i) => ({ name: `테스터${i + 1}`, look: "default" as LookPreset })));
  const [manual, setManual] = useState(false);
  const [session, setSession] = useState<Session | null>(() => read<Session>(SESSION_KEY));
  const [rooms, setRooms] = useState<LabRoomRow[]>([]);
  const [active, setActive] = useState(1);
  const [opened, setOpened] = useState<number[]>([1]);
  const [size, setSize] = useState<SizeId>("fit");
  const [split, setSplit] = useState(false);
  const [bare, setBare] = useState(false);
  const [menu, setMenu] = useState(false);
  const [isolation, setIsolation] = useState<Record<number, string | null>>({});
  const [trail, setTrail] = useState<TrailEntry[]>([]);
  const monitors = useRef(new Map<number, SeatMonitor>());
  const frames = useRef(new Map<number, HTMLIFrameElement>());
  const [, bump] = useState(0);
  /** Network fault settings per seat (read by the seat page on every call, src/testlab/faults.ts). */
  const faultsRef = useRef(new Map<number, LabFaults>());
  const hiddenRef = useRef(new Set<number>());

  const note = useCallback((e: TrailEntry) => setTrail((t) => [...t.slice(-399), e]), []);
  /** An operator step (the reproduction steps of a diagnostics report). */
  const op = useCallback((detail: string, slot = 0) => note({ at: Date.now(), slot, kind: "op", detail }), [note]);
  // The host object the seat pages read (same origin only): the lab session token and their isolation report.
  useEffect(() => {
    const host: LabHost = {
      token: () => lab.current!.token(),
      report: (slot, state) => setIsolation((cur) => ({ ...cur, [slot]: state.ok ? null : state.reason ?? "storage" })),
      log: (slot, kind, text) => note({ at: Date.now(), slot, kind, detail: text }),
      faults: (slot) => faultsRef.current.get(slot),
    };
    window.__ylLabHost = host;
    return () => {
      if (window.__ylLabHost === host) delete window.__ylLabHost;
    };
  }, [note]);

  const trailRef = useRef(trail);
  trailRef.current = trail;
  (window as unknown as { __ylLabTrail?: () => TrailEntry[] }).__ylLabTrail = () => trailRef.current;
  const stopMonitors = useCallback(() => {
    monitors.current.forEach((m) => m.stop());
    monitors.current.clear();
  }, []);
  useEffect(() => stopMonitors, [stopMonitors]);

  // A monitor per seat of the running session: keeps the seat present and feeds the chips.
  useEffect(() => {
    if (!server || !session?.code) return;
    for (const seat of session.seats) {
      if (!seat.seat || monitors.current.has(seat.slot)) continue;
      const m = new SeatMonitor(server, session.code, seat.seat.token, seat.slot, note, token);
      monitors.current.set(seat.slot, m);
      m.start();
    }
    bump((n) => n + 1);
  }, [server, session, note, token]);

  const connect = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!server) return;
    setBusy(true);
    setError("");
    setLost("");
    try {
      await lab.current!.start();
      setAuth(await labAuth(server, token()));
      void refresh();
    } catch (e) {
      setAuth(null);
      lab.current!.stop();
      setError(
        e instanceof LabSessionError
          ? e.message
          : e instanceof LabApiError
            ? e.code === "LAB_OFF" ? "테스트 연구실 서버가 꺼져 있어요." : e.code === "LAB_AUTH" ? LAB_SESSION_MESSAGES.denied : e.message
            : "연결하지 못했어요.",
      );
    } finally {
      setBusy(false);
    }
  };
  const refresh = useCallback(async () => {
    if (!server) return;
    try {
      setRooms(await labRooms(server, token()));
    } catch {
      /* the list is a convenience */
    }
  }, [server, token]);

  // Opening the console connects it with the administrator session; a reload restores a running session when its room still exists.
  useEffect(() => {
    if (server && !auth) void connect();
    return () => lab.current?.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async () => {
    if (!server || !auth) return;
    setBusy(true);
    setError("");
    try {
      await clearLabBrowserData();
      stopMonitors();
      const lab = newLab();
      const picked = defs.slice(0, count);
      const seeds = picked.map(() => (Math.random() * 2 ** 31) >>> 0);
      let made: Awaited<ReturnType<typeof labMakeRoom>> | null = null;
      if (!manual) {
        made = await labMakeRoom(server, token(), {
          seats: picked.map((d, i) => ({ name: d.name.trim() || `테스터${i + 1}`, look: buildLook(d.look, seeded(seeds[i])) })),
          maxPlayers: count,
          settings: { mode, timeoutMs: mode === "simultaneous" ? timeoutMs ?? 120_000 : timeoutMs },
        });
      }
      const seats = picked.map((d, i) => {
        const seat = made?.seats[i];
        const name = d.name.trim() || `테스터${i + 1}`;
        seedSeatStorage(lab, i + 1, { name, seat: made && seat ? { code: made.code, playerId: seat.playerId, token: seat.token } : undefined });
        return { slot: i + 1, name, look: d.look, lookSeed: seeds[i], seat };
      });
      const next: Session = { lab, code: made?.code ?? null, seats, spectators: [], mode, createdAt: Date.now() };
      write(SESSION_KEY, next);
      setSession(next);
      setTrail([]);
      op(`연구실 시작: ${count}명 · ${manual ? "수동 입장" : mode === "simultaneous" ? "동시 진행" : "순차 진행"} · 제한 ${mode === "simultaneous" ? timeoutMs ?? 120_000 : timeoutMs ?? "없음"} · 꾸미기 ${picked.map((d) => d.look).join("/")}`);
      setActive(1);
      setOpened([1]);
      setPhase("stage");
      void refresh();
    } catch (e) {
      setError(e instanceof LabApiError ? e.message : "방을 만들지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  const purge = async () => {
    if (!server) return;
    setBusy(true);
    op("연구실 정리");
    try {
      stopMonitors();
      // Unmount the seat pages first (they write their own storage while closing), then clear what they left.
      write(SESSION_KEY, null);
      setSession(null);
      setPhase("setup");
      setTrail([]);
      await new Promise((r) => setTimeout(r, 400));
      await labPurge(server, token()).catch(() => undefined);
      await clearLabBrowserData();
      void refresh();
    } finally {
      setBusy(false);
    }
  };

  const addSpectator = async () => {
    const host = monitors.current.get(1);
    if (!session || !host) return;
    op("관전자 추가(방장이 관전 허용)");
    host.allowSpectators("invite");
    const started = Date.now();
    while (Date.now() - started < 5000) {
      const sp = host.snapshot.spectate;
      if (sp?.sid && sp.key) {
        const slot = MAX_SEATS + 1 + session.spectators.length;
        if (slot > 9) return;
        const next = { ...session, spectators: [...session.spectators, { slot, sid: sp.sid, key: sp.key }] };
        seedSeatStorage(session.lab, slot, { name: `관전자${slot - MAX_SEATS}` });
        write(SESSION_KEY, next);
        setSession(next);
        pick(slot);
        return;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    setError("관전을 허용하지 못했어요. 모든 참가자가 대기실에 있는지 확인해 주세요.");
  };

  const pick = (slot: number) => {
    op(`P${slot} 화면으로 전환`, slot);
    setActive(slot);
    setOpened((o) => (o.includes(slot) ? o : [...o, slot]));
    setMenu(false);
  };
  const src = (slot: number) => {
    if (!session) return "about:blank";
    const url = new URL(location.href);
    const online = url.searchParams.get("online-server");
    url.search = "";
    url.searchParams.set("tl", `${session.lab}.${slot}`);
    if (online) url.searchParams.set("online-server", online);
    const spec = session.spectators.find((s) => s.slot === slot);
    if (spec) {
      url.searchParams.set("watch", spec.sid);
      url.searchParams.set("k", spec.key);
      url.hash = "spectate";
    } else {
      if (session.code) url.searchParams.set("room", session.code);
      url.hash = "online";
    }
    return url.toString();
  };
  const slots = useMemo(() => [...(session?.seats.map((s) => s.slot) ?? []), ...(session?.spectators.map((s) => s.slot) ?? [])], [session]);
  const nameOf = (slot: number) => session?.seats.find((s) => s.slot === slot)?.name ?? `관전자${slot - MAX_SEATS}`;
  const setAuto = (slot: number, on: boolean) => {
    op(`P${slot} 자동 진행 ${on ? "켜기" : "끄기"}`, slot);
    monitors.current.get(slot)?.setAuto(on);
  };
  const allAuto = (on: boolean, except?: number) => monitors.current.forEach((m, slot) => m.setAuto(on && slot !== except));
  const reload = (slot: number) => {
    op(`P${slot} 화면 새로고침`, slot);
    frames.current.get(slot)?.contentWindow?.location.reload();
  };
  const faultCtl = (slot: number) => (frames.current.get(slot)?.contentWindow as (Window & { __ylLabFaultControl?: FaultControl }) | null | undefined)?.__ylLabFaultControl;
  const setFault = (slot: number, patch: Partial<LabFaults>, what: string) => {
    const next = { ...faultsRef.current.get(slot), ...patch };
    faultsRef.current.set(slot, next);
    op(`P${slot} 네트워크: ${what}`, slot);
    bump((n) => n + 1);
  };
  const dropSeat = (slot: number) => {
    const n = faultCtl(slot)?.dropSockets() ?? 0;
    op(`P${slot} 연결 끊기(소켓 ${n}개)`, slot);
  };
  const toggleHidden = (slot: number) => {
    const hide = !hiddenRef.current.has(slot);
    if (hide) hiddenRef.current.add(slot);
    else hiddenRef.current.delete(slot);
    faultCtl(slot)?.setHidden(hide);
    op(`P${slot} ${hide ? "백그라운드로 보냄" : "백그라운드에서 돌아옴"}`, slot);
    bump((n) => n + 1);
  };
  const [diceText, setDiceText] = useState("");
  const [diceNote, setDiceNote] = useState("");
  const applyDice = async (faces: number[] | null, label: string) => {
    if (!server || !session?.code) return;
    if (!faces) {
      setDiceNote("주사위 눈은 1~6만 쓸 수 있어요(최대 60개).");
      return;
    }
    try {
      const out = await labSetDice(server, token(), session.code, faces);
      op(`주사위 지정: ${label}${faces.length ? ` [${faces.join("")}]` : ""}`);
      setDiceNote(faces.length ? `다음 주사위 ${out.queued}개를 순서대로 써요. 다 쓰면 무작위로 돌아와요.` : "무작위로 돌아갔어요.");
    } catch (e) {
      setDiceNote(e instanceof LabApiError ? e.message : "주사위를 지정하지 못했어요.");
    }
  };
  const [report, setReport] = useState("");
  const makeReport = () => {
    const text = JSON.stringify(
      buildReport({
        at: Date.now(),
        build: BUILD_ID,
        page: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, orientation: screen.orientation?.type ?? (innerWidth > innerHeight ? "landscape" : "portrait"), userAgent: navigator.userAgent },
        lab: { server: new URL(server!).host, code: session?.code ?? null, mode: session?.mode ?? "turns", timeoutMs, seats: (session?.seats ?? []).map((s) => ({ slot: s.slot, name: s.name, look: s.look, lookSeed: s.lookSeed })), spectators: (session?.spectators ?? []).map((s) => s.slot) },
        size: sizeDef.label,
        frames: [...frames.current.entries()].map(([slot, el]) => ({ slot, width: el.clientWidth, height: el.clientHeight })),
        snapshots: (session?.seats ?? []).map((s) => ({ slot: s.slot, snap: monitors.current.get(s.slot)?.snapshot ?? null })),
        faults: [...faultsRef.current.entries()].map(([slot, f]) => ({ slot, ...f })),
        trail,
      }),
      null,
      2,
    );
    setReport(text);
    return text;
  };
  const copyReport = async () => {
    const text = makeReport();
    try {
      await navigator.clipboard.writeText(text);
      op("진단 정보 복사");
    } catch {
      /* the text box below holds it for a manual copy */
    }
  };
  const downloadReport = () => {
    const text = makeReport();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = `testlab-report-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  if (!server)
    return (
      <section className="tl" aria-labelledby="tl-title">
        <h2 id="tl-title">온라인 테스트 연구실</h2>
        <p className="tl-note" role="status">이 빌드에는 연구실 서버 주소가 설정되어 있지 않아요(준비 중).</p>
      </section>
    );

  const sizeDef = SIZES.find((s) => s.id === size)!;
  const stage = phase === "stage" && session;
  const failed = Object.entries(isolation).filter(([, v]) => v);
  const autoOn = useAutoCount(monitors.current, session);

  return (
    <section className="tl" data-phase={phase} aria-labelledby="tl-title">
      {!stage && (
        <>
          <h2 id="tl-title">온라인 테스트 연구실</h2>
          <p className="tl-note">혼자서 2~4명의 참가자와 관전자를 직접 조작해 실제 온라인 대전을 시험해요. 실제 서버와 분리된 연구실 서버에서만 동작하고, 코인·퀘스트·전적은 쌓이지 않아요.</p>
          {!auth ? (
            <div className="tl-card" aria-busy={busy}>
              {busy ? <p className="tl-note" role="status">관리자 권한을 확인하는 중…</p> : <p className="tl-note">관리자 인증으로 연결해요.</p>}
              {(error || lost) && <p role="alert" className="tl-error">{error || lost}</p>}
              {!busy && (
                <button type="button" className="primary" onClick={() => void connect()}>다시 연결</button>
              )}
            </div>
          ) : (
            <div className="tl-card">
              <fieldset>
                <legend>참가자 수</legend>
                <div className="tl-seg" role="radiogroup" aria-label="참가자 수">
                  {[2, 3, 4].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={count === n} className={count === n ? "on" : ""} onClick={() => setCount(n)}>{n}명</button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>진행 방식</legend>
                <div className="tl-seg" role="radiogroup" aria-label="진행 방식">
                  <button type="button" role="radio" aria-checked={mode === "turns"} className={mode === "turns" ? "on" : ""} onClick={() => setMode("turns")}>순차</button>
                  <button type="button" role="radio" aria-checked={mode === "simultaneous"} className={mode === "simultaneous" ? "on" : ""} onClick={() => setMode("simultaneous")}>동시</button>
                </div>
              </fieldset>
              <label>
                제한 시간
                <select value={String(timeoutMs)} onChange={(e) => setTimeoutMs(e.target.value === "null" ? null : Number(e.target.value))}>
                  {TIMEOUTS.filter((t) => mode === "turns" || t.value !== null).map((t) => <option key={String(t.value)} value={String(t.value)}>{t.label}</option>)}
                </select>
              </label>
              <ul className="tl-seats">
                {defs.slice(0, count).map((d, i) => (
                  <li key={i}>
                    <span className="tl-chip-no">P{i + 1}</span>
                    <input aria-label={`참가자 ${i + 1} 이름`} maxLength={12} value={d.name} onChange={(e) => setDefs((cur) => cur.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    <select aria-label={`참가자 ${i + 1} 꾸미기`} value={d.look} onChange={(e) => setDefs((cur) => cur.map((x, j) => (j === i ? { ...x, look: e.target.value as LookPreset } : x)))}>
                      {LOOK_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
              <label className="tl-check">
                <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} /> 방 만들기·입장 과정을 직접 해보기(대기실 전 단계부터)
              </label>
              <button type="button" className="primary" disabled={busy} onClick={() => void start()}>{busy ? "만드는 중…" : manual ? "참가자 화면 열기" : "방 만들고 시작"}</button>
              {session && (
                <button type="button" className="secondary" onClick={() => { setPhase("stage"); setOpened(slots); }}>진행 중인 연구실로 돌아가기 ({session.code ?? "수동"})</button>
              )}
              {error && <p role="alert" className="tl-error">{error}</p>}
              <p className="tl-usage">오늘 방 {auth.usage.roomsToday}/{auth.usage.dailyRoomLimit} · 열린 방 {auth.usage.liveRooms}/{auth.usage.maxRooms} · 방은 최대 {Math.round(auth.roomMaxAgeMs / 3600_000)}시간 뒤 자동 정리</p>
              {rooms.length > 0 && (
                <div className="tl-rooms">
                  <strong>열린 테스트 방 {rooms.length}개</strong>
                  <button type="button" className="secondary" onClick={() => void purge()} disabled={busy}>모두 정리</button>
                </div>
              )}
            </div>
          )}
          {onExit && <button type="button" className="text-button" onClick={onExit}>연구실 목록으로</button>}
        </>
      )}
      {stage && (
        <div className="tl-stage" data-split={split} data-bare={bare} data-size={size}>
          {!bare && (
            <div className="tl-bar" role="toolbar" aria-label="연구실 참가자 전환">
              <div className="tl-chips">
                {slots.map((slot) => (
                  <SeatChip key={slot} slot={slot} name={nameOf(slot)} monitor={monitors.current.get(slot)} active={active === slot} onPick={() => pick(slot)} />
                ))}
              </div>
              <button type="button" className="tl-more" aria-expanded={menu} aria-label="연구실 도구" onClick={() => setMenu((m) => !m)}>⋯</button>
            </div>
          )}
          {(menu || bare) && (
            <div className={bare ? "tl-fab" : "tl-menu"} role="group" aria-label="연구실 도구">
              {bare && (
                <div className="tl-chips">
                  {slots.map((slot) => (
                    <SeatChip key={slot} slot={slot} name={nameOf(slot)} monitor={monitors.current.get(slot)} active={active === slot} onPick={() => pick(slot)} />
                  ))}
                </div>
              )}
              {session?.code && <p className="tl-code">방 코드 <b>{session.code}</b> · {session.mode === "simultaneous" ? "동시" : "순차"}</p>}
              <label className="tl-check">
                <input type="checkbox" checked={monitors.current.get(active)?.snapshot.auto ?? false} disabled={!monitors.current.has(active)} onChange={(e) => { setAuto(active, e.target.checked); bump((n) => n + 1); }} /> P{active} 자동 진행
              </label>
              <div className="tl-row">
                <button type="button" onClick={() => { allAuto(true, active); bump((n) => n + 1); }}>나머지 모두 자동</button>
                <button type="button" onClick={() => { allAuto(false); bump((n) => n + 1); }}>모두 직접{autoOn ? ` (${autoOn} 자동 중)` : ""}</button>
              </div>
              <label>
                화면 크기
                <select value={size} onChange={(e) => setSize(e.target.value as SizeId)}>
                  {SIZES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </label>
              <label className="tl-check"><input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} /> 분할 보기(PC)</label>
              <label className="tl-check"><input type="checkbox" checked={bare} onChange={(e) => { setBare(e.target.checked); setMenu(false); }} /> 도구줄 숨기고 전체 화면</label>
              <fieldset className="tl-net" disabled={!slots.includes(active)}>
                <legend>P{active} 네트워크</legend>
                <div className="tl-row">
                  <label>
                    지연
                    <select aria-label="지연" value={faultsRef.current.get(active)?.latencyMs ?? 0} onChange={(e) => setFault(active, { latencyMs: Number(e.target.value) }, `지연 ${e.target.value}ms`)}>
                      {[0, 200, 800, 2000, 5000].map((v) => <option key={v} value={v}>{v === 0 ? "없음" : `${v}ms`}</option>)}
                    </select>
                  </label>
                  <label>
                    흔들림
                    <select aria-label="흔들림" value={faultsRef.current.get(active)?.jitterMs ?? 0} onChange={(e) => setFault(active, { jitterMs: Number(e.target.value) }, `흔들림 ${e.target.value}ms`)}>
                      {[0, 300, 1000, 3000].map((v) => <option key={v} value={v}>{v === 0 ? "없음" : `0~${v}ms`}</option>)}
                    </select>
                  </label>
                </div>
                <label className="tl-check"><input type="checkbox" checked={faultsRef.current.get(active)?.blocked ?? false} onChange={(e) => setFault(active, { blocked: e.target.checked }, e.target.checked ? "차단(오프라인)" : "차단 해제")} /> 차단(오프라인)</label>
                <label className="tl-check"><input type="checkbox" checked={faultsRef.current.get(active)?.duplicate ?? false} onChange={(e) => setFault(active, { duplicate: e.target.checked }, e.target.checked ? "요청 중복 전송 켜기" : "요청 중복 전송 끄기")} /> 요청 중복 전송</label>
                <div className="tl-row">
                  <button type="button" onClick={() => dropSeat(active)}>연결 끊기</button>
                  <button type="button" onClick={() => toggleHidden(active)} aria-pressed={hiddenRef.current.has(active)}>{hiddenRef.current.has(active) ? "화면으로 돌아오기" : "백그라운드로 보내기"}</button>
                </div>
              </fieldset>
              <fieldset className="tl-net" disabled={!session?.code}>
                <legend>주사위 지정</legend>
                <div className="tl-row">
                  <select aria-label="주사위 모양" defaultValue="" onChange={(e) => { const p = DICE_PRESETS.find((x) => x.id === e.target.value); if (p) void applyDice(p.faces, p.label); e.target.value = ""; }}>
                    <option value="">모양 고르기</option>
                    {DICE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                </div>
                <div className="tl-row">
                  <input aria-label="주사위 눈 직접 입력" inputMode="numeric" placeholder="예: 6 6 6 6 6" value={diceText} onChange={(e) => setDiceText(e.target.value)} />
                  <button type="button" onClick={() => void applyDice(parseFaces(diceText), "직접 입력")}>적용</button>
                </div>
                {diceNote && <p className="tl-note" role="status">{diceNote}</p>}
              </fieldset>
              <div className="tl-row">
                <button type="button" onClick={() => reload(active)}>이 화면 새로고침</button>
                <button type="button" onClick={() => void addSpectator()} disabled={!session?.code}>관전자 추가</button>
              </div>
              <div className="tl-row">
                <button type="button" onClick={() => void copyReport()}>진단 복사</button>
                <button type="button" onClick={downloadReport}>진단 내려받기</button>
              </div>
              {report && <textarea className="tl-report" readOnly aria-label="진단 정보" value={report} onFocus={(e) => e.currentTarget.select()} />}
              <div className="tl-row">
                <button type="button" onClick={() => { setPhase("setup"); setMenu(false); }}>설정으로</button>
                <button type="button" className="danger" onClick={() => void purge()}>연구실 정리</button>
              </div>
              {error && <p role="alert" className="tl-error">{error}</p>}
            </div>
          )}
          {failed.length > 0 && (
            <p role="alert" className="tl-error">참가자 화면 {failed.map(([s]) => `P${s}`).join(", ")}의 저장소 분리에 실패했어요. 이 브라우저에서는 연구실을 쓸 수 없어요.</p>
          )}
          <div className="tl-frames">
            {opened.filter((slot) => slots.includes(slot)).map((slot) => (
              <div key={slot} className="tl-cell" data-active={split || active === slot} style={sizeDef.w ? { width: sizeDef.w, height: sizeDef.h } : undefined}>
                <iframe
                  ref={(el) => { if (el) frames.current.set(slot, el); else frames.current.delete(slot); }}
                  title={`참가자 ${slot} 화면`}
                  src={src(slot)}
                  allow="autoplay"
                />
                {split && <span className="tl-cell-tag">P{slot} {nameOf(slot)}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** How many seats are on autopilot now (re-read on every render of the console). */
function useAutoCount(monitors: Map<number, SeatMonitor>, _session: Session | null) {
  let n = 0;
  monitors.forEach((m) => {
    if (m.snapshot.auto) n++;
  });
  return n;
}
