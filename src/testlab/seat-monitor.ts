import { OnlineConnection, type ConnectionStatus } from "../online/client";
import type { PlayerView } from "../online/server-engine";
import type { LobbyState, SpectateState } from "../online/wire";
import { serverAiMove } from "../online/server-ai";
import type { OnlineAction } from "../online/protocol";

/**
 * TEST-LAB-1: the console's own connection to one lab seat. It is a real client of the lab server (the same
 * `OnlineConnection` the game page uses), kept next to the seat's page for three jobs:
 *   1. keep the seat present while its page is not on screen (so a hidden seat is not forfeited),
 *   2. feed the console's status chips (round, whose turn, score) and the diagnostics report,
 *   3. optionally play the seat ("자동 진행"): the room's "보통" AI policy decides, through the same wire commands a
 *      person's page sends — the server validates every one of them like any other client's.
 * A seat can have its page and this connection at once (like a second tab); switching a seat between 자동 and
 * 직접 only turns the autopilot on or off.
 */
export type SeatSnapshot = {
  status: ConnectionStatus;
  view: PlayerView | null;
  lobby: LobbyState | null;
  spectate: SpectateState | null;
  online: string[];
  fatal: string | null;
  auto: boolean;
};

export type TrailEntry = { at: number; slot: number; kind: string; detail: string };

const STEP_MS = [450, 900] as const;

export class SeatMonitor {
  private conn: OnlineConnection;
  private snap: SeatSnapshot = { status: "connecting", view: null, lobby: null, spectate: null, online: [], fatal: null, auto: false };
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private busy = false;
  private stopped = false;
  private lastKey = "";

  constructor(
    base: string,
    readonly code: string,
    token: string,
    readonly slot: number,
    private readonly note: (e: TrailEntry) => void = () => undefined,
    labToken: () => string = () => "",
  ) {
    const trail = (kind: string, detail: string) => this.note({ at: Date.now(), slot, kind, detail });
    this.conn = new OnlineConnection(base, code, token, {
      onView: (view, live) => {
        this.set({ view });
        trail("view", `v${view.version} ${view.status} r${view.round}${live ? "" : " (sync)"}`);
        this.schedule();
      },
      onHold: () => undefined,
      onLobby: (lobby) => {
        this.set({ lobby });
        this.schedule();
      },
      onSpectate: (spectate) => this.set({ spectate }),
      onPresence: (online) => this.set({ online }),
      onStatus: (status) => {
        this.set({ status });
        trail("socket", status);
      },
      onNotice: (code2, message) => trail("notice", `${code2} ${message}`),
      onFatal: (message, reason) => {
        this.set({ fatal: message });
        trail("fatal", `${reason ?? ""} ${message}`);
      },
    }, () => {
      const t = labToken();
      return t ? "?lt=" + encodeURIComponent(t) : "";
    });
  }

  start() {
    this.conn.start();
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.conn.stop();
  }
  get snapshot() {
    return this.snap;
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private set(patch: Partial<SeatSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    for (const fn of this.listeners) fn();
  }

  /** Ask the room (as this seat's host) to allow spectators; the watch key comes back through `snapshot.spectate`. */
  allowSpectators(visibility: "invite" | "private" = "invite") {
    return this.conn.spectate(true, visibility);
  }
  startMatch() {
    return this.conn.command({ type: "start" });
  }
  say(id: string) {
    return this.conn.say(id);
  }
  ready(on: boolean) {
    return this.conn.ready(on);
  }
  rematch(op: "request" | "start", matchId?: string) {
    return this.conn.rematch(op, matchId);
  }

  setAuto(on: boolean) {
    this.set({ auto: on });
    this.note({ at: Date.now(), slot: this.slot, kind: "auto", detail: on ? "on" : "off" });
    if (on) this.schedule();
    else clearTimeout(this.timer);
  }

  /** One autopilot step, a moment after the last change, so the other seats see each roll and score happen. */
  private schedule() {
    if (!this.snap.auto || this.stopped || this.busy) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.step(), STEP_MS[0] + Math.random() * (STEP_MS[1] - STEP_MS[0]));
  }

  private async step() {
    const { view, lobby, auto } = this.snap;
    if (!auto || !view || this.stopped || this.busy) return;
    if (view.status === "lobby") {
      // Not the host: say "준비 완료" once; the host (a person) starts the match.
      if (lobby && view.you && !lobby.ready[view.you.playerId] && lobby.hostId !== view.you.playerId) this.conn.ready(true);
      return;
    }
    if (view.status !== "playing" || !view.you || !view.legal || !view.turn) return;
    const me = view.players.find((p) => p.playerId === view.you!.playerId);
    if (!me) return;
    const key = `${view.version}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.busy = true;
    try {
      const turn = view.turn;
      let action: OnlineAction = { type: "roll", keep: [] };
      if (turn.rolls > 0 && turn.dice.length) {
        const move = serverAiMove(turn.dice, turn.rolls, me.card);
        action = move.type === "roll" ? { type: "roll", keep: move.keep } : { type: "score", category: move.category };
      }
      this.note({ at: Date.now(), slot: this.slot, kind: "auto-move", detail: JSON.stringify(action) });
      await this.conn.command(action, view.version);
    } finally {
      this.busy = false;
      // The server may send the resulting view before the ack: look at the latest view once this command is settled.
      this.schedule();
    }
  }
}
