import { createGame } from "../engine";
import { createGameFor } from "../multi-engine";
import { appendFrame, newReplay, validateReplay, type Player, type Replay } from "../replay";
import { appendMultiAction, newMultiReplay, validateMultiReplay, type MultiReplay } from "../multi-replay";
import { api, AccountError, session } from "../identity/account-client";
import { encodeAction, playKibo, sanitizeKibo, type Kibo } from "./kibo";
import { tr } from "../i18n/tm";

/** REC-SYNC (D-263): turn this device's replays into account kibos and back. */

/** An AI game's replay (two seats, from the first move, not a branch) → kibo; null when it cannot be rebuilt exactly. */
export function kiboFromReplay(replay: Replay): Kibo | null {
  if (!replay.finalState.done || replay.initialState.actions !== 0 || replay.metadata.source) return null;
  const legacy = replay.version === 1;
  const start = createGame(replay.initialState.seed, !legacy);
  if (start.rng[0] !== replay.initialState.rng[0] || start.rng[1] !== replay.initialState.rng[1]) return null;
  const actions = replay.frames.slice(1).map((f) => f.action);
  if (actions.some((a) => !a)) return null;
  const kibo: Kibo = {
    v: 1,
    seed: replay.initialState.seed,
    ...(legacy ? { legacy: true as const } : {}),
    players: replay.metadata.players.map((p) => ({ name: p.name.slice(0, 80), type: p.type, ...(p.algorithm ? { algorithm: String(p.algorithm) } : {}) })),
    createdAt: replay.metadata.createdAt,
    actions: actions.map((a) => encodeAction(a!)).join(","),
  };
  return sanitizeKibo(kibo) && playKibo(kibo) ? kibo : null;
}
/** A 1인 플레이 or local multi-player replay → kibo. */
export function kiboFromMultiReplay(replay: MultiReplay): Kibo | null {
  if (!replay.finalState.done) return null;
  const kibo: Kibo = {
    v: 1,
    seed: replay.seed,
    ...(replay.version === 1 ? { legacy: true as const } : {}),
    players: replay.metadata.players.map((p) => ({ name: p.name.slice(0, 80), type: p.type })),
    createdAt: replay.metadata.createdAt,
    actions: replay.actions.map(encodeAction).join(","),
  };
  return sanitizeKibo(kibo) && playKibo(kibo) ? kibo : null;
}

/** Rebuild a two-seat replay (AI game) with every frame, for the replay viewer and the game review. */
export function replayFromKibo(id: string, kibo: Kibo): Replay | null {
  const played = playKibo(kibo);
  if (!played || kibo.players.length !== 2) return null;
  try {
    let replay = newReplay(createGame(kibo.seed, !kibo.legacy), kibo.players as [Player, Player], tr("요트 대국"), kibo.legacy ? 1 : 2);
    for (const a of played.actions) replay = appendFrame(replay, a);
    return validateReplay({ ...replay, metadata: { ...replay.metadata, id, createdAt: kibo.createdAt } });
  } catch {
    return null;
  }
}
/** Rebuild a 1인 플레이 / local multi-player replay. */
export function multiReplayFromKibo(id: string, kibo: Kibo, title: string): MultiReplay | null {
  const played = playKibo(kibo);
  if (!played) return null;
  try {
    let replay = newMultiReplay(createGameFor(kibo.players.length, kibo.seed, !!kibo.legacy), kibo.players.map((p) => ({ name: p.name, type: p.type })), title);
    replay = { ...replay, version: kibo.legacy ? 1 : 2, metadata: { ...replay.metadata, ruleVersion: kibo.legacy ? "YachtLab-12-multi-v1" : "YachtLab-12-multi-v2" } };
    for (const a of played.actions) replay = appendMultiAction(replay, a);
    return validateMultiReplay({ ...replay, metadata: { ...replay.metadata, id, createdAt: kibo.createdAt } });
  } catch {
    return null;
  }
}

const cache = new Map<string, Promise<Kibo | null>>();
/** The account's kibo of one of its device records (null: none stored, or an older server without kibos). */
export function accountKibo(server: string, recordId: string): Promise<Kibo | null> {
  const owner = session()?.split(".")[1] ?? "";
  const key = owner + ":" + recordId;
  let p = cache.get(key);
  if (!p) {
    p = api<{ kibo: unknown }>(server, `/api/me/kibo/${encodeURIComponent(recordId)}`)
      .then((r) => sanitizeKibo(r.kibo))
      .catch((e) => {
        cache.delete(key);
        if (e instanceof AccountError && e.status === 404) return null;
        throw e;
      });
    cache.set(key, p);
  }
  return p;
}
