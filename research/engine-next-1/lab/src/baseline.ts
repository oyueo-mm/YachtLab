// Production board scenes (src/play/board-scene.ts) as the same-loop baseline. Imports production code: lives in its own chunk, never in the prototype size.
import { register } from "./main";
import { RATIO as R, W, H } from "./particles";
import { mkCanvas, impactAt, IMPACT_MS } from "./scenes";
import { createScene } from "@src/play/board-scene";

/* ------------------------------------------------------------------ baseline: production Canvas2D board scene, driven like BoardLayer/TrayCanvas ------------------------------------------------------------------ */
register("board-prod", async (stage, cfg) => {
  const t0 = performance.now();
  const c = mkCanvas(stage); const g = c.getContext("2d")!;
  const sc = createScene(cfg.board as string, 1)!;
  sc.level = (cfg.level as number) ?? 3;
  sc.layout(W, H);
  let nextHit = 0, hitN = 0, start = performance.now();
  return {
    initMs: performance.now() - t0, everyMs: sc.envMs ?? 32,
    frame: (dt, t) => {
      g.setTransform(R, 0, 0, R, 0, 0); g.clearRect(0, 0, W, H);
      const now = performance.now();
      if (cfg.hits !== false && now - start > nextHit) { const [x, y, s] = impactAt(hitN++); sc.hit(x, y, s, "impact"); nextHit = now - start + IMPACT_MS; }
      sc.clock = now; sc.ambient(g, t, dt);
    },
    flush: () => g.getImageData(0, 0, 1, 1), dispose: () => c.remove(),
  };
});

