/** AI-SOCIAL-1 frequency/diversity simulation: `npx tsx scripts/ai-social/simulate.ts [games]` */
import { available, createGame, score, transition, categories, type Game, type Action } from "../../src/engine";
import { AiReactor, AI_PERSONALITIES } from "../../src/ai-social/reactor";
import { finalScoreEvent, publicEventOf } from "../../src/ai-social/events";

export function playGame(seed: number, onEvent: (ev: NonNullable<ReturnType<typeof publicEventOf>>, now: number) => void) {
  let s: Game = createGame(seed, true);
  let now = 0;
  onEvent({ t: "start" }, now);
  const step = (a: Action) => {
    const b = s;
    s = transition(s, a);
    now += a.type === "roll" ? 1400 : a.type === "score" ? 1800 : 300;
    const fin = finalScoreEvent(b, a, s);
    if (fin) onEvent(fin, now);
    const ev = publicEventOf(b, a, s);
    if (ev) onEvent(ev, now);
  };
  while (!s.done) {
    step({ type: "roll" });
    for (let r = 0; r < 2; r++) {
      const vals = s.dice.map((d) => d.value);
      const best = [1, 2, 3, 4, 5, 6].sort((x, y) => vals.filter((v) => v === y).length - vals.filter((v) => v === x).length)[0];
      step({ type: "hold", ids: s.dice.filter((d) => d.value === best).map((d) => d.id) });
      step({ type: "roll" });
    }
    const open = available(s.cards[s.player]);
    const vals = s.dice.map((d) => d.value);
    const cat = open.sort((x, y) => score(vals, y) - score(vals, x) || categories.indexOf(x) - categories.indexOf(y))[0];
    step({ type: "score", category: cat });
  }
  return s;
}

if (process.argv[1]?.endsWith("simulate.ts")) {
  const N = Number(process.argv[2] ?? 2000);
  for (const personality of AI_PERSONALITIES) {
    let sum = 0, max = 0, distinct = 0, repeats = 0, firstAt: number[] = [], withNone = 0;
    const byId = new Map<string, number>();
    for (let g = 0; g < N; g++) {
      const reactor = new AiReactor({ personality, aiSeat: 1, seed: g * 7919 + 13 });
      const seen = new Map<string, number>(); let n = 0, ev = 0;
      playGame(g + 1, (e, now) => {
        ev++;
        const r = reactor.observe(e, now);
        if (r) { n++; seen.set(r.id, (seen.get(r.id) ?? 0) + 1); byId.set(r.id, (byId.get(r.id) ?? 0) + 1); if (n === 1) firstAt.push(ev); }
      });
      sum += n; max = Math.max(max, n); distinct += seen.size; repeats += n - seen.size; if (!n) withNone++;
    }
    console.log(personality.padEnd(12), "avg/game", (sum / N).toFixed(2), "max", max, "distinct/game", (distinct / N).toFixed(2), "repeat-share", (sum ? repeats / sum : 0).toFixed(3), "no-reaction games", ((withNone / N) * 100).toFixed(1) + "%", "items", byId.size);
  }
}
