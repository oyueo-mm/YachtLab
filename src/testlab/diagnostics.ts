import type { PlayerView } from "../online/server-engine";
import type { LabFaults } from "./mode";
import type { SeatSnapshot, TrailEntry } from "./seat-monitor";

/**
 * TEST-LAB-2 (§5.4): the bug report of a lab session — what a developer needs to reproduce a problem, with nothing that
 * could be used to act as a seat: no seat token, no lab key, no storage content. The room code is included (a lab room
 * needs the key to join and is gone within hours). Everything here is public game state of the lab room.
 */
export type ReportInput = {
  at: number;
  build: string;
  page: { width: number; height: number; dpr: number; orientation: string; userAgent: string };
  lab: { server: string; code: string | null; mode: "turns" | "simultaneous"; timeoutMs: number | null; seats: { slot: number; name: string; look: string; lookSeed: number }[]; spectators: number[] };
  size: string;
  frames: { slot: number; width: number; height: number }[];
  snapshots: { slot: number; snap: SeatSnapshot | null }[];
  /** Network fault settings per seat at the time of the report. */
  faults?: ({ slot: number } & LabFaults)[];
  trail: TrailEntry[];
};

const publicView = (view: PlayerView | null) =>
  view
    ? {
        status: view.status,
        mode: view.mode,
        round: view.round,
        version: view.version,
        you: view.you ? { playerId: view.you.playerId, seat: view.you.seat, isHost: view.you.isHost } : null,
        turn: view.turn ? { playerId: view.turn.playerId, rolls: view.turn.rolls, dice: view.turn.dice } : null,
        players: view.players.map((p) => ({ name: p.name, seat: p.seat, status: p.status, total: p.total, upper: p.upper, bonus: p.bonus, card: p.card })),
        standings: view.standings,
      }
    : null;

export function buildReport(input: ReportInput) {
  return {
    report: "YachtDiceLab 온라인 테스트 연구실 진단",
    createdAt: new Date(input.at).toISOString(),
    build: input.build,
    environment: input.page,
    lab: input.lab,
    seatPageSizes: input.size,
    frames: input.frames,
    seats: input.snapshots.map(({ slot, snap }) => ({
      slot,
      socket: snap?.status ?? "none",
      autopilot: snap?.auto ?? false,
      fatal: snap?.fatal ?? null,
      lobby: snap?.lobby ? { hostId: snap.lobby.hostId, ready: snap.lobby.ready, settings: snap.lobby.settings, maxPlayers: snap.lobby.maxPlayers } : null,
      online: snap?.online ?? [],
      game: publicView(snap?.view ?? null),
    })),
    network: (input.faults ?? []).map((f) => ({ slot: f.slot, latencyMs: f.latencyMs ?? 0, jitterMs: f.jitterMs ?? 0, blocked: !!f.blocked, duplicate: !!f.duplicate })),
    // newest last; "op" entries are the operator's steps (the reproduction steps), the rest is what the seats saw
    steps: input.trail.filter((e) => e.kind === "op").map((e) => `${new Date(e.at).toISOString().slice(11, 23)} ${e.detail}`),
    events: input.trail.filter((e) => e.kind !== "op").slice(-150).map((e) => `${new Date(e.at).toISOString().slice(11, 23)} P${e.slot} ${e.kind} ${e.detail}`),
    notes: ["스크린샷은 포함되지 않아요(브라우저 제한). 필요하면 기기의 화면 캡처를 함께 붙여 주세요.", "주사위는 서버가 정해요. 같은 눈을 다시 만들려면 시나리오 기능(TEST-LAB-2)의 주사위 지정을 써요."],
  };
}
