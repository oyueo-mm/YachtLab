// In-browser physics timing (same adapters/scenarios as physics/bench.mjs), to get the CPU-throttled numbers and the real wasm load + compile cost.
import { register } from "./main";
// @ts-expect-error plain .mjs shared with the node benchmark
import { cannon, makeRapier, makeJolt } from "../../physics/engines.mjs";
// @ts-expect-error plain .mjs
import { DICE_PROFILE as D, CRANE as C, diceThrow, capsulePour, stats } from "../../physics/scenario.mjs";

register("physics", async (_stage, cfg) => {
  const which = cfg.engine as string;
  const t0 = performance.now();
  let engine;
  if (which === "cannon") engine = cannon;
  else if (which === "rapier") engine = makeRapier((await import("@dimforge/rapier3d-compat")).default);
  else engine = makeJolt((await import("jolt-physics")).default);
  const importMs = performance.now() - t0;
  const initMs = await engine.init();
  const dice: number[] = [];
  for (let i = 0; i < 40; i++) { const s = engine.dice(diceThrow(i + 1)); const a = performance.now(); for (let k = 0; k < D.steps; k++) s.step(D.dt, k); const ms = performance.now() - a; if (i >= 5) dice.push(ms); s.dispose(); }
  const first: number[] = [];
  { const s = engine.dice(diceThrow(777)); const a = performance.now(); for (let k = 0; k < D.steps; k++) s.step(D.dt, k); first.push(performance.now() - a); s.dispose(); }
  const crane = (n: number) => { const ms: number[] = []; for (let r = 0; r < 4; r++) { const s = engine.crane(capsulePour(r + 1, n)); for (let k = 0; k < C.steps; k++) { const a = performance.now(); s.step(C.dt, k); ms.push(performance.now() - a); } s.dispose(); } return stats(ms); };
  const res = { importMs, initMs, dice5ThrowMs: stats(dice), crane120StepMs: crane(120), crane250StepMs: crane(250) };
  return { initMs: importMs + initMs, frame: () => {}, dispose: () => {}, extra: () => res };
});
