/**
 * SOCIAL-LATENCY-1 server-side measurement (D-800): what one preset chat / emote costs the room, and how long it
 * waits behind other work of the same room (the room runs one message at a time). In-process, no network:
 * numbers are CPU / queue time of OnlineRoom only. Run: `npx tsx scripts/perf/social-server.ts`.
 */
import { performance } from "node:perf_hooks";
import { seededDiceSource } from "../../src/online";
import { OnlineRoom, ROOM_LIMITS, type RoomConnection } from "../../src/online/room";
import type { ServerMessage } from "../../src/online/wire";
import { DEFAULT_EMOTES } from "../../src/social/catalog";

class Conn implements RoomConnection {
  playerId: string | null = null;
  seenSeq = 0;
  bucket = { tokens: ROOM_LIMITS.burst, at: 0 };
  frames = 0;
  bytes = 0;
  send(m: ServerMessage) { if (m.t === "said") { this.frames++; this.bytes += JSON.stringify(m).length; } }
  close() {}
}
const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))];

async function build(players: number, spectators: number, saveMs = 0) {
  let t = 1_000_000;
  const room = OnlineRoom.create("ABCDEF", { now: () => t, dice: seededDiceSource(3), save: async () => { if (saveMs) await new Promise((r) => setTimeout(r, saveMs)); }, schedule: () => {} }, { seats: players });
  const conns: Conn[] = [], ids: string[] = [];
  for (let i = 0; i < players; i++) {
    const j = await room.join("p" + i);
    if (!j.ok) throw Error("join");
    const c = new Conn(); room.connect(c); await room.message(c, JSON.stringify({ t: "hello", token: j.token }));
    conns.push(c); ids.push(j.playerId);
  }
  for (let i = 0; i < spectators; i++) { const c = new Conn(); room.connect(c); conns.push(c); }
  return { room, conns, advance: (ms: number) => (t += ms), tick: () => t };
}

async function main() {
  const emote = DEFAULT_EMOTES[0];
  console.log("A) cost of one say (CPU, in-process), per room size");
  for (const [players, spectators] of [[2, 0], [4, 0], [8, 0], [20, 5]] as const) {
    const { room, conns, advance } = await build(players, spectators);
    const times: number[] = [];
    for (let i = 0; i < 300; i++) {
      advance(2500);
      const c = conns[i % players];
      const s = performance.now();
      await room.message(c, JSON.stringify({ t: "say", id: emote }));
      times.push((performance.now() - s) * 1000);
    }
    const frames = conns.reduce((n, c) => n + c.frames, 0);
    const bytes = conns.reduce((n, c) => n + c.bytes, 0);
    console.log(`  ${players} players + ${spectators} spectators: p50 ${q(times, 50).toFixed(0)} us, p99 ${q(times, 99).toFixed(0)} us; ${(frames / 300).toFixed(1)} outgoing frames and ${(bytes / frames).toFixed(0)} bytes/frame per say`);
  }
  console.log("B) how long a say waits behind a game command of the same room (save takes X ms)");
  for (const saveMs of [0, 10, 30, 100]) {
    const { room, conns, advance } = await build(2, 0, saveMs);
    await room.message(conns[0], JSON.stringify({ t: "cmd", id: "s", action: { type: "start" } }));
    const waits: number[] = [];
    for (let i = 0; i < 12; i++) {
      advance(2500);
      const turn = room.match.turn; if (!turn) break;
      const owner = conns[room.match.players.findIndex((p) => p.playerId === turn.playerId)];
      const other = conns.find((c) => c !== owner)!;
      const cmd = room.message(owner, JSON.stringify({ t: "cmd", id: "c" + i, action: { type: "roll", keep: [] } }));
      const s = performance.now();
      const before = other.frames;
      const say = room.message(other, JSON.stringify({ t: "say", id: emote }));
      await say;
      if (other.frames === before && owner.frames === 0) { /* said goes to everyone incl. sender */ }
      waits.push(performance.now() - s);
      await cmd;
    }
    console.log(`  save ${saveMs} ms: say handled after p50 ${q(waits, 50).toFixed(0)} ms (max ${Math.max(...waits).toFixed(0)} ms)`);
  }
}

/** C) refusal rate of the anti-spam bucket for plausible tapping (ESTIMATE from a model, not telemetry). */
function limitsModel() {
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  console.log("C) MODEL (not measured): clusters of k different reactions, 0.3-0.9 s apart, clusters 6-20 s apart; share of taps refused");
  for (const [burst, refill] of [[3, 0.5], [4, 0.5], [5, 0.5], [6, 0.5], [5, 0.7]] as const) {
    const out: string[] = [];
    for (const maxK of [3, 4, 5, 6]) {
      let tokens = burst, at = 0, taps = 0, refused = 0, clock = 0;
      for (let c = 0; c < 20000; c++) {
        clock += 6 + rnd() * 14;
        const k = 1 + Math.floor(rnd() * maxK);
        for (let i = 0; i < k; i++) {
          clock += i === 0 ? 0 : 0.3 + rnd() * 0.6;
          tokens = Math.min(burst, tokens + (clock - at) * refill); at = clock; taps++;
          if (tokens < 1) refused++; else tokens -= 1;
        }
      }
      out.push(`k<=${maxK}: ${(100 * refused / taps).toFixed(1)}%`);
    }
    console.log(`  burst ${burst}, refill ${refill}/s -> ${out.join("  ")}`);
  }
}
limitsModel();
main();
