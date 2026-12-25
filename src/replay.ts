import { algorithms, type Algorithm } from "./algorithm-list";
import type { Decision } from "./ai";
import { isResearchModelId, type ResearchModelId } from "./model-ids";
import {
  createGame,
  transition,
  categories,
  names,
  total,
  type Action,
  type Game,
} from "./engine";
import type { Frame, Match } from "./match";
import { tr } from "./i18n/tm";
export const replayLimit = 8 * 1024 * 1024;
export type Player = {
  name: string;
  type: "human" | "ai";
  algorithm?: Algorithm | ResearchModelId;
};
export type Replay = {
  format: "YachtLabReplay";
  version: 1 | 2;
  metadata: {
    id: string;
    name: string;
    createdAt: string;
    ruleVersion: "YachtLab-12-v1" | "YachtLab-12-v2";
    players: [Player, Player];
    source?: { replayId: string; frameIndex: number };
  };
  initialState: Game;
  frames: Frame[];
  finalState: Game;
};
export const clone = <T>(value: T): T => structuredClone(value);
export function actionText(action: Action | null, state: Game, actor: 0 | 1) {
  if (!action) return tr("경기 준비");
  if (action.type === "roll") return tr("{rolls}번째 굴림", { rolls: state.rolls });
  if (action.type === "hold") return tr("주사위 {p0}개 고정", { p0: action.ids.length });
  if (action.type === "order") return tr("주사위 정렬");
  return tr("{p0} {p1}점 기록", { p0: names[action.category], p1: state.cards[actor][action.category] });
}
export function newReplay(
  state: Game,
  players: [Player, Player],
  name = tr("요트 대국"),
  version: 1 | 2 = 1,
): Replay {
  return {
    format: "YachtLabReplay",
    version,
    metadata: {
      id: crypto.randomUUID(),
      name,
      createdAt: new Date().toISOString(),
      ruleVersion: `YachtLab-12-v${version}`,
      players: clone(players),
    },
    initialState: clone(state),
    frames: [
      {
        state: clone(state),
        action: null,
        actor: state.player,
        label: tr("경기 준비"),
        actorName: players[state.player].name,
      },
    ],
    finalState: clone(state),
  };
}
export function appendFrame(
  replay: Replay,
  action: Action,
  decision?: Decision,
): Replay {
  if (replay.frames.length >= 4096)
    throw Error(tr("기보 행동 수 한도에 도달했습니다. 현재 기보를 저장해주세요."));
  const actor = replay.finalState.player,
    state = transition(replay.finalState, action),
    frame: Frame = {
      state,
      action: clone(action),
      actor,
      label: actionText(action, state, actor),
      actorName: replay.metadata.players[actor].name,
      ...(decision ? { decision: clone(decision) } : {}),
    };
  return { ...replay, frames: [...replay.frames, frame], finalState: state };
}
export function replayFromMatch(match: Match): Replay {
  const players = match.algorithms.map((algorithm) => ({
    name: algorithm,
    type: "ai" as const,
    algorithm,
  })) as [Player, Player];
  const initialState = match.frames[0].state;
  // Old v1 matches seeded both players identically. New independent matches use v2.
  const legacy =
    initialState.actions === 0 &&
    initialState.rng.every((value) => value === initialState.seed);
  const r = newReplay(
    initialState,
    players,
    `${players[0].name} vs ${players[1].name}`,
    legacy ? 1 : 2,
  );
  return {
    ...r,
    frames: clone(match.frames).map((f) => ({
      ...f,
      label: actionText(f.action, f.state, f.actor),
      actorName: f.actorName ?? players[f.actor].name,
    })),
    finalState: clone(match.frames.at(-1)!.state),
  };
}
export function branchReplay(
  source: Replay,
  index: number,
  match: Match,
): Replay {
  const trusted = validateReplay(source);
  if (!Number.isInteger(index) || index < 0 || index >= trusted.frames.length)
    throw Error(tr("잘못된 분기 위치입니다."));
  if (!same(trusted.frames[index].state, match.frames[0].state))
    throw Error(tr("분기 시작 상태가 원본과 다릅니다."));
  const branch = replayFromMatch(match);
  return validateReplay({
    ...branch,
    version: trusted.version,
    initialState: trusted.initialState,
    metadata: {
      ...branch.metadata,
      ruleVersion: trusted.metadata.ruleVersion,
      source: { replayId: trusted.metadata.id, frameIndex: index },
      name: tr("{name} · {index}수 분기", { name: trusted.metadata.name, index }),
    },
    frames: [...trusted.frames.slice(0, index + 1), ...branch.frames.slice(1)],
  });
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map(
          (k) =>
            JSON.stringify(k) +
            ":" +
            canonical((value as Record<string, unknown>)[k]),
        )
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
function object(x: unknown): Record<string, any> {
  if (!x || typeof x !== "object" || Array.isArray(x))
    throw Error(tr("기보 객체 구조가 올바르지 않습니다."));
  return x as Record<string, any>;
}
function text(x: unknown, max = 120) {
  if (typeof x !== "string" || !x.length || x.length > max)
    throw Error(tr("기보 문자열이 올바르지 않습니다."));
  return x;
}
export function validateAction(x: unknown): Action {
  const a = object(x);
  if (a.type === "roll" && Object.keys(a).length === 1) return { type: "roll" };
  if (
    (a.type === "hold" || a.type === "order") &&
    Object.keys(a).length === 2 &&
    Array.isArray(a.ids) &&
    a.ids.length <= 5 &&
    new Set(a.ids).size === a.ids.length &&
    a.ids.every(
      (id: unknown) =>
        Number.isInteger(id) && Number(id) >= 0 && Number(id) < 5,
    )
  )
    return { type: a.type, ids: [...a.ids] };
  if (
    a.type === "score" &&
    Object.keys(a).length === 2 &&
    categories.includes(a.category)
  )
    return { type: "score", category: a.category };
  throw Error(tr("불법 행동이 포함된 기보입니다."));
}
export function validateGameShape(x: unknown): asserts x is Game {
  const s = object(x),
    uint = (n: unknown) =>
      Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 4294967295;
  if (
    !uint(s.seed) ||
    !Array.isArray(s.rng) ||
    s.rng.length !== 2 ||
    !s.rng.every(uint) ||
    ![0, 1].includes(s.player) ||
    !Number.isInteger(s.rolls) ||
    s.rolls < 0 ||
    s.rolls > 3 ||
    !Number.isInteger(s.actions) ||
    s.actions < 0 ||
    s.actions > 1000000
  )
    throw Error(tr("게임의 난수·차례·굴림 상태가 올바르지 않습니다."));
  if (
    !Array.isArray(s.dice) ||
    s.dice.length !== 5 ||
    s.dice.some(
      (d: any, i: number) =>
        !d ||
        d.id !== i ||
        !Number.isInteger(d.value) ||
        d.value < 1 ||
        d.value > 6 ||
        typeof d.held !== "boolean",
    ) ||
    !Array.isArray(s.order) ||
    s.order.length !== 5 ||
    new Set(s.order).size !== 5 ||
    s.order.some(
      (id: unknown) =>
        !Number.isInteger(id) || Number(id) < 0 || Number(id) > 4,
    )
  )
    throw Error(tr("주사위 상태가 올바르지 않습니다."));
  if (!Array.isArray(s.cards) || s.cards.length !== 2)
    throw Error(tr("점수판 구조가 올바르지 않습니다."));
  const counts = s.cards.map((card: unknown) => {
    const c = object(card);
    for (const [key, v] of Object.entries(c))
      if (
        !categories.includes(key as any) ||
        !Number.isInteger(v) ||
        Number(v) < 0 ||
        Number(v) > 50
      )
        throw Error(tr("점수판 값이 올바르지 않습니다."));
    return Object.keys(c).length;
  });
  const done = counts[0] === 12 && counts[1] === 12;
  if (
    s.done !== done ||
    (!done &&
      (s.player === 0
        ? counts[0] !== counts[1]
        : counts[0] !== counts[1] + 1)) ||
    s.round !== (done ? 12 : 1 + counts[1]) ||
    (!s.rolls && s.dice.some((d: any) => d.held))
  )
    throw Error(tr("라운드와 점수판 상태가 일치하지 않습니다."));
  const winner = done
    ? total(s.cards[0]) === total(s.cards[1])
      ? "draw"
      : total(s.cards[0]) > total(s.cards[1])
        ? 0
        : 1
    : null;
  if (s.winner !== winner) throw Error(tr("승패 정보가 올바르지 않습니다."));
}
function safeDecision(
  x: unknown,
  action: Action,
  state: Game,
): Decision | undefined {
  if (x === undefined) return;
  const d = object(x);
  if (
    !Number.isFinite(d.value) ||
    !Array.isArray(d.candidates) ||
    d.candidates.length > 64
  )
    throw Error(tr("AI 판단 정보가 올바르지 않습니다."));
  const note = text(d.note, 500),
    candidates = d.candidates.map((c: any) => {
      if (
        !Number.isFinite(c.value) ||
        (c.visits !== undefined &&
          (!Number.isInteger(c.visits) || c.visits < 0 || c.visits > 50000))
      )
        throw Error(tr("판단 후보 값이 올바르지 않습니다."));
      return {
        label: text(c.label),
        value: c.value,
        ...(c.visits !== undefined ? { visits: c.visits } : {}),
      };
    });
  const execution = d.execution && typeof d.execution.id === "string" && typeof d.execution.version === "string"
    ? { execution: { id: text(d.execution.id, 100), version: text(d.execution.version, 100) } } : {};
  if (
    d.type === "score" &&
    action.type === "score" &&
    d.category === action.category
  )
    return {
      type: "score",
      category: action.category,
      value: d.value,
      note,
      candidates,
      ...execution,
    };
  if (
    d.type === "reroll" &&
    action.type === "hold" &&
    Array.isArray(d.ids) &&
    same([...d.ids].sort(), [...action.ids].sort()) &&
    state.rolls < 3
  )
    return {
      type: "reroll",
      ids: [...action.ids],
      value: d.value,
      note,
      candidates,
      ...execution,
    };
  throw Error(tr("판단 정보와 실제 행동이 일치하지 않습니다."));
}
export function validateReplay(input: unknown): Replay {
  const raw = object(input);
  // v0.3 exports used the unversioned Match envelope.
  if (
    raw.format === undefined &&
    Array.isArray(raw.algorithms) &&
    raw.algorithms.length === 2 &&
    raw.algorithms.every((a: unknown) => algorithms.includes(a as Algorithm)) &&
    Array.isArray(raw.frames)
  ) {
    return validateReplay(replayFromMatch(raw as unknown as Match));
  }
  if (raw.format !== "YachtLabReplay" || (raw.version !== 1 && raw.version !== 2))
    throw Error(tr("지원하지 않는 기보 형식 또는 버전입니다."));
  const meta = object(raw.metadata);
  if (
    meta.ruleVersion !== `YachtLab-12-v${raw.version}` ||
    !Array.isArray(meta.players) ||
    meta.players.length !== 2
  )
    throw Error(tr("지원하지 않는 규칙 또는 플레이어 정보입니다."));
  const players = meta.players.map((p: any) => {
    if (
      !p ||
      !["human", "ai"].includes(p.type) ||
      (p.type === "ai" && !algorithms.includes(p.algorithm) && !isResearchModelId(p.algorithm))
    )
      throw Error(tr("알 수 없는 플레이어입니다."));
    return {
      name: text(p.name, 80),
      type: p.type,
      ...(p.type === "ai" ? { algorithm: p.algorithm } : {}),
    };
  }) as [Player, Player];
  if (!Number.isFinite(Date.parse(meta.createdAt)))
    throw Error(tr("저장 날짜가 올바르지 않습니다."));
  validateGameShape(raw.initialState);
  let state = createGame(raw.initialState.seed, raw.version === 2);
  if (
    !same(state, raw.initialState) ||
    !Array.isArray(raw.frames) ||
    raw.frames.length < 1 ||
    raw.frames.length > 4096
  )
    throw Error(tr("기보의 시작 상태가 올바르지 않습니다."));
  const frames: Frame[] = [];
  for (let i = 0; i < raw.frames.length; i++) {
    const f = object(raw.frames[i]);
    if (![0, 1].includes(f.actor))
      throw Error(tr("행동 플레이어가 올바르지 않습니다."));
    const actor = state.player;
    let action: Action | null = null,
      decision: Decision | undefined;
    if (i === 0) {
      if (f.action !== null) throw Error(tr("시작 행동이 올바르지 않습니다."));
    } else {
      action = validateAction(f.action);
      if (f.actor !== actor) throw Error(tr("차례가 아닌 플레이어의 행동입니다."));
      decision = safeDecision(f.decision, action, state);
      state = transition(state, action);
    }
    if (!same(state, f.state))
      throw Error(tr("{i}번째 행동의 점수·주사위·난수 상태가 일치하지 않습니다.", { i }));
    frames.push({
      state: clone(state),
      action,
      actor,
      label: actionText(action, state, actor),
      actorName: f.actorName ? text(f.actorName, 80) : players[actor].name,
      ...(decision ? { decision } : {}),
    });
  }
  if (!same(state, raw.finalState))
    throw Error(tr("최종 상태가 행동 기록과 일치하지 않습니다."));
  const source = meta.source ? object(meta.source) : undefined;
  if (
    source &&
    (!Number.isInteger(source.frameIndex) ||
      source.frameIndex < 0 ||
      source.frameIndex >= frames.length)
  )
    throw Error(tr("분기 출처가 올바르지 않습니다."));
  return {
    format: "YachtLabReplay",
    version: raw.version,
    metadata: {
      id: text(meta.id, 100),
      name: text(meta.name, 80),
      createdAt: new Date(meta.createdAt).toISOString(),
      ruleVersion: meta.ruleVersion,
      players,
      ...(source
        ? {
            source: {
              replayId: text(source.replayId, 100),
              frameIndex: source.frameIndex,
            },
          }
        : {}),
    },
    initialState: clone(raw.initialState),
    frames,
    finalState: clone(state),
  };
}
export function parseReplay(text: string): Replay {
  if (new TextEncoder().encode(text).byteLength > replayLimit)
    throw Error(tr("기보 파일은 8MiB 이하여야 합니다."));
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw Error(tr("올바른 JSON 파일이 아닙니다."));
  }
  return validateReplay(raw);
}
export function downloadReplay(replay: Replay) {
  const value = validateReplay(replay),
    url = URL.createObjectURL(
      new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = `YachtDiceLab_${new Date().toLocaleDateString("sv-SE")}_${value.metadata.players[1].name.replace(/[^\w-]/g, "-")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
