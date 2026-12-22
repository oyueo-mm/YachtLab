import { useRef } from "react";
import { categories, createGame, score, transition, type Action, type Game } from "../engine";
import type { Replay } from "../replay";
import ReviewPage from "../review/ReviewPage";
import { fromReplay } from "../review/sources";

/** One example match with a fixed seed: both sides keep their most common number, and sometimes nothing, so there is something to review. */
export function exampleReplay(): Replay {
  const start = createGame(40, true);
  const players: Replay["metadata"]["players"] = [{ name: "Captain", type: "human" }, { name: "Marina", type: "human" }];
  const replay: Replay = {
    format: "YachtLabReplay", version: 2,
    metadata: { id: "design-review", name: "design-review", createdAt: "2026-12-22T00:00:00.000Z", ruleVersion: "YachtLab-12-v2", players },
    initialState: start, finalState: start, frames: [{ state: start, action: null, actor: 0, label: "", actorName: players[0].name }],
  };
  const now = () => replay.finalState;
  const act = (action: Action) => {
    const actor = now().player;
    replay.finalState = transition(now(), action);
    replay.frames.push({ action, state: replay.finalState, actor, label: action.type, actorName: players[actor].name });
  };
  const keep = ({ dice, round }: Game) => {
    const count = (value: number) => dice.filter((d) => d.value === value).length;
    const [eye] = dice.map((d) => d.value).sort((a, b) => count(b) - count(a) || b - a);
    return round % 5 === 3 ? [] : dice.filter((d) => d.value === eye).map((d) => d.id);
  };
  while (!now().done) {
    act({ type: "roll" });
    for (let roll = 1; roll < 3; roll++) {
      const ids = keep(now());
      if (ids.length === 5) break;
      act({ type: "hold", ids });
      act({ type: "roll" });
    }
    const { dice, cards, player } = now();
    const values = dice.map((d) => d.value);
    act({ type: "score", category: categories.filter((c) => cards[player][c] === undefined).sort((a, b) => score(values, b) - score(values, a))[0] });
  }
  return replay;
}

const source = fromReplay(exampleReplay());

/** `?scene=review`: the real review page; the analysis runs on this device like any other review. */
export default function ReviewScene() {
  const position = useRef(0);
  return <ReviewPage source={source} close={() => undefined} position={position} />;
}
