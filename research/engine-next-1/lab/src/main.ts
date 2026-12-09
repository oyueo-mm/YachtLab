import { measure, type RunStats } from "./gl";
import { makeParticleCase, type Tech } from "./particles";

export type Cfg = { scene: string; ms?: number; warmMs?: number; [k: string]: unknown };
export type Result = { cfg: Cfg; initMs: number; stats: RunStats; extra?: Record<string, unknown> };
type Factory = (stage: HTMLElement, cfg: Cfg) => Promise<{ initMs: number; frame: (dt: number, t: number) => void; flush?: () => void; dispose: () => void; everyMs?: number; extra?: () => Record<string, unknown> }>;
const scenes: Record<string, Factory> = {
  particles: (stage, cfg) => makeParticleCase(stage, cfg.tech as Tech, cfg.n as number),
};
export function register(name: string, f: Factory) { scenes[name] = f; }

async function run(cfg: Cfg): Promise<Result> {
  const stage = document.getElementById("stage")!;
  stage.innerHTML = "";
  const c = await scenes[cfg.scene](stage, cfg);
  const stats = await measure(c.frame, { ms: cfg.ms ?? 4000, warmMs: cfg.warmMs ?? 1000, flush: cfg.flush === false ? undefined : c.flush, everyMs: c.everyMs });
  const extra = c.extra?.();
  c.dispose();
  return { cfg, initMs: c.initMs, stats, extra };
}
/** Keeps a scene running (for screenshots) until the next call. */
let stopShow: (() => void) | null = null;
async function show(cfg: Cfg) {
  stopShow?.();
  const stage = document.getElementById("stage")!; stage.innerHTML = "";
  const c = await scenes[cfg.scene](stage, cfg);
  let alive = true, last = performance.now(), last2 = 0; const start = last;
  const tick = (now: number) => { if (!alive) return; if (now - last2 >= (c.everyMs ?? 0) - 1) { c.frame(Math.min(0.1, (now - last) / 1000), (now - start) / 1000); last2 = now; } last = now; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  stopShow = () => { alive = false; c.dispose(); };
}
const w = window as unknown as { __lab: { show: typeof show; run: typeof run; scenes: () => string[]; heap: () => number } };
w.__lab = { show, run, scenes: () => Object.keys(scenes), heap: () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? -1 };
import("./scenes").then(() => import("./baseline")).then(() => import("./physics-browser")).catch((e) => console.error(e)); // scene modules register themselves
