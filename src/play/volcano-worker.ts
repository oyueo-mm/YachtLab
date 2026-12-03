/// <reference lib="webworker" />
import { renderVolcano } from "./volcano-render";

/** Off-main-thread bake of the volcano board background (VOLCANO-DESIGN-3): ~100–400 ms of pixel math. */
self.onmessage = (event: MessageEvent<{ size: number; seed: number }>) => {
  const { size, seed } = event.data;
  const r = renderVolcano(size, seed);
  (self as unknown as Worker).postMessage(r, [r.rock.buffer, r.hot.buffer]);
};
