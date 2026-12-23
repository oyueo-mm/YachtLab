/**
 * 13칸(yahtzee-13@1) 기보 `YachtLab-13-v1`. 12칸 기보(`multi-replay.ts`, `YachtLab-12-*`)와 형식·저장소·규칙 버전을 섞지 않는다.
 * 시드와 행동 목록만 믿지 않고 불러올 때 상태기계로 다시 계산해 최종 상태와 대조한다. 오류 문구는 개발자용(영문)이다.
 */
import { createGame13, transition13, type Action13, type Game13 } from "./game13";
import { categories13 } from "./yahtzee13";

export const REPLAY13_RULE = "YachtLab-13-v1";
export const replay13Limit = 1024 * 1024;
export const replay13ActionLimit = 4 * 13 * 12; // 4 players × 13 rounds × (≤3 rolls + holds + order + score) with room to spare
export type Replay13 = {
  format: "YachtLab13Replay";
  version: 1;
  metadata: { id: string; name: string; createdAt: string; ruleVersion: typeof REPLAY13_RULE; players: string[] };
  seed: number;
  actions: Action13[];
  finalState: Game13;
};

const clone = <T>(v: T): T => structuredClone(v);
const obj = (v: unknown): Record<string, any> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw Error("replay13: not an object");
  return v as Record<string, any>;
};
const label = (v: unknown, max = 80) => {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw Error("replay13: bad name");
  return v;
};

export function newReplay13(state: Game13, players: string[], title: string): Replay13 {
  if (players.length !== state.cards.length) throw Error("replay13: player count mismatch");
  return {
    format: "YachtLab13Replay",
    version: 1,
    metadata: { id: crypto.randomUUID(), name: title, createdAt: new Date().toISOString(), ruleVersion: REPLAY13_RULE, players: [...players] },
    seed: state.seed,
    actions: [],
    finalState: clone(state),
  };
}
export function appendAction13(replay: Replay13, action: Action13): Replay13 {
  if (replay.actions.length >= replay13ActionLimit) throw Error("replay13: too many actions");
  return { ...replay, actions: [...replay.actions, clone(action)], finalState: transition13(replay.finalState, action) };
}
function validAction13(raw: unknown): Action13 {
  const a = obj(raw);
  const keys = Object.keys(a).length;
  if (a.type === "roll" && keys === 1) return { type: "roll" };
  if ((a.type === "hold" || a.type === "order") && keys === 2 && Array.isArray(a.ids) && a.ids.length <= 5 && new Set(a.ids).size === a.ids.length && a.ids.every((v: unknown) => Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 4)) return { type: a.type, ids: [...a.ids] };
  if (a.type === "score" && keys === 2 && (categories13 as readonly string[]).includes(a.category)) return { type: "score", category: a.category };
  throw Error("replay13: illegal action");
}
export function validateReplay13(raw: unknown): Replay13 {
  const o = obj(raw);
  if (o.format !== "YachtLab13Replay" || o.version !== 1) throw Error("replay13: unsupported format");
  const meta = obj(o.metadata);
  if (meta.ruleVersion !== REPLAY13_RULE) throw Error("replay13: unsupported rule version");
  if (!Array.isArray(meta.players) || meta.players.length < 1 || meta.players.length > 4) throw Error("replay13: bad player count");
  const players = meta.players.map((p: unknown) => label(p));
  if (!Number.isInteger(o.seed) || o.seed < 0 || o.seed > 0xffffffff || !Number.isFinite(Date.parse(meta.createdAt))) throw Error("replay13: bad seed or date");
  if (!Array.isArray(o.actions) || o.actions.length > replay13ActionLimit) throw Error("replay13: bad action list");
  let state = createGame13(players.length, o.seed);
  const actions: Action13[] = [];
  for (const rawAction of o.actions) {
    const action = validAction13(rawAction);
    state = transition13(state, action);
    actions.push(action);
  }
  if (JSON.stringify(state) !== JSON.stringify(o.finalState)) throw Error("replay13: final state mismatch");
  return { format: "YachtLab13Replay", version: 1, metadata: { id: label(meta.id, 100), name: label(meta.name), createdAt: new Date(meta.createdAt).toISOString(), ruleVersion: REPLAY13_RULE, players }, seed: o.seed, actions, finalState: state };
}
export function parseReplay13(content: string): Replay13 {
  if (new TextEncoder().encode(content).byteLength > replay13Limit) throw Error("replay13: file too large");
  let raw: unknown;
  try { raw = JSON.parse(content); } catch { throw Error("replay13: invalid JSON"); }
  return validateReplay13(raw);
}
/** The state after `index` actions (recomputed from the seed; a 13-cell game has at most a few hundred actions). */
export function seek13(replay: Replay13, index: number): Game13 {
  if (!Number.isInteger(index) || index < 0 || index > replay.actions.length) throw Error("replay13: bad position");
  let state = createGame13(replay.metadata.players.length, replay.seed);
  for (let i = 0; i < index; i++) state = transition13(state, replay.actions[i]);
  return state;
}
export function downloadReplay13(replay: Replay13) {
  const checked = validateReplay13(replay);
  const url = URL.createObjectURL(new Blob([JSON.stringify(checked, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "YachtDiceLab_13_" + new Date().toLocaleDateString("sv-SE") + ".json";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
