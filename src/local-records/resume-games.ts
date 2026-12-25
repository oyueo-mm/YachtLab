/**
 * RESUME-1: what each kind of game stores, and how it is rebuilt. Only seeds and actions are kept; the state is
 * always recomputed with the game's own engine.
 */
import type { Decision } from "../ai";
import { createGame, type Action } from "../engine";
import { createMultiGame, createSoloGame } from "../multi-engine";
import { appendMultiAction, newMultiReplay, type MultiReplay } from "../multi-replay";
import { appendFrame, newReplay, type Replay } from "../replay";
import { createGame13, type Action13 } from "../rules/game13";
import { appendAction13, newReplay13, type Replay13 } from "../rules/replay13";
import type { AiMatchConfig, LocalOrder } from "../setup";

export type AiSave = {
  config: AiMatchConfig;
  humanSeat: 0 | 1;
  id: string;
  createdAt: string;
  name: string;
  seed: number;
  actions: Action[];
  decisions: (Decision | null)[];
  startedAt: number;
};
export function aiSave(replay: Replay, config: AiMatchConfig, humanSeat: 0 | 1, startedAt: number): AiSave {
  const frames = replay.frames.slice(1);
  return { config, humanSeat, id: replay.metadata.id, createdAt: replay.metadata.createdAt, name: replay.metadata.name, seed: replay.initialState.seed, actions: frames.map((f) => f.action!), decisions: frames.map((f) => f.decision ?? null), startedAt };
}
export function restoreAi(data: AiSave) {
  const human = { type: "human" as const, name: data.config.humanName };
  const ai = { type: "ai" as const, name: data.config.algorithm, algorithm: data.config.algorithm };
  let replay = newReplay(createGame(data.seed, true), (data.humanSeat === 0 ? [human, ai] : [ai, human]) as Replay["metadata"]["players"], data.name, 2);
  replay = { ...replay, metadata: { ...replay.metadata, id: data.id, createdAt: data.createdAt } };
  data.actions.forEach((action, i) => {
    replay = appendFrame(replay, action, data.decisions[i] ?? undefined);
  });
  if (replay.finalState.done) return null;
  const state = replay.finalState;
  const last = data.actions.filter((a) => a.type !== "order").at(-1);
  return { data, replay, aiHeld: state.player !== data.humanSeat && last?.type === "hold" };
}

export type PvpSave = {
  rule: 12;
  inputNames: string[];
  order: LocalOrder;
  team: boolean;
  names: string[];
  id: string;
  createdAt: string;
  name: string;
  seed: number;
  actions: Action[];
};
export function pvpSave(replay: MultiReplay, inputNames: string[], order: LocalOrder, team: boolean): PvpSave {
  const { id, createdAt, name, players } = replay.metadata;
  return { rule: 12, inputNames, order, team, names: players.map((p) => p.name), id, createdAt, name, seed: replay.seed, actions: replay.actions };
}
export function restorePvp(data: PvpSave, count: number) {
  if (data.rule !== 12 || data.names.length !== count) return null;
  let replay = newMultiReplay(createMultiGame(count, data.seed), data.names.map((name) => ({ type: "human" as const, name })), data.name);
  replay = { ...replay, metadata: { ...replay.metadata, id: data.id, createdAt: data.createdAt } };
  for (const action of data.actions) replay = appendMultiAction(replay, action);
  return replay.finalState.done ? null : { names: data.names, replay };
}

export type Save13 = { rule: 13; names: string[]; id: string; createdAt: string; name: string; seed: number; actions: Action13[] };
export function save13(replay: Replay13): Save13 {
  const { id, createdAt, name, players } = replay.metadata;
  return { rule: 13, names: players, id, createdAt, name, seed: replay.seed, actions: replay.actions };
}
export function restore13(data: Save13, count: number): Replay13 | null {
  if (data.rule !== 13 || data.names.length !== count) return null;
  let replay = newReplay13(createGame13(count, data.seed), data.names, data.name);
  replay = { ...replay, metadata: { ...replay.metadata, id: data.id, createdAt: data.createdAt } };
  for (const action of data.actions) replay = appendAction13(replay, action);
  return replay.finalState.done ? null : replay;
}

export type SoloSave = { id: string; createdAt: string; name: string; playerName: string; seed: number; actions: Action[]; startedAt: number };
export function soloSave(replay: MultiReplay, startedAt: number): SoloSave {
  const { id, createdAt, name, players } = replay.metadata;
  return { id, createdAt, name, playerName: players[0].name, seed: replay.seed, actions: replay.actions, startedAt };
}
export function restoreSolo(data: SoloSave): { data: SoloSave; replay: MultiReplay } | null {
  let replay = newMultiReplay(createSoloGame(data.seed), [{ type: "human", name: data.playerName }], data.name);
  replay = { ...replay, metadata: { ...replay.metadata, id: data.id, createdAt: data.createdAt } };
  for (const action of data.actions) replay = appendMultiAction(replay, action);
  return replay.finalState.done ? null : { data, replay };
}
