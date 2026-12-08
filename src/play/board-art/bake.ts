/**
 * Floors of the redrawn boards (BOARD-ART-1), baked once into a bitmap and handed to CSS as `--art-<key>` on :root
 * (same idea as board-grain.ts / volcano-bake.ts): the flagstone lane and the seabed are the Lv.1 floor everywhere,
 * thumbnails and previews included. Until a bitmap is ready the board shows its plain gradient; nothing waits.
 * The drawing code loads lazily (it is also the board layer's chunk).
 */
const FLOORS: Record<string, { sel: string; make: () => Promise<HTMLCanvasElement>; png?: boolean }> = {
  sakura: { sel: ".bd-sakura", make: async () => (await import("./sakura")).sakuraFloor(640, 400, 1.25) },
  volcano: { sel: ".bd-volcano", make: async () => (await import("./volcano-plus")).volcanoRiver(640, 400, 1), png: true },
  neon: { sel: ".bd-neon", make: async () => (await import("./neon")).neonFloor() },
  gold: { sel: ".bd-gold", make: async () => (await import("./gold")).goldFloor() },
  space: { sel: ".bd-space", make: async () => (await import("./space")).spaceFloor() },
  aurora: { sel: ".bd-aurora", make: async () => (await import("./aurora")).auroraFloor() },
  storm: { sel: ".bd-storm", make: async () => (await import("./storm")).stormFloor() },
  marble: { sel: ".bd-marble", make: async () => (await import("./marble")).marbleFloor() },
  zen: { sel: ".bd-zen", make: async () => (await import("./zen")).zenFloor() },
  chart: { sel: ".bd-seachart", make: async () => (await import("./chart")).chartFloor() },
  ink: { sel: ".bd-ink", make: async () => (await import("./ink")).inkFloor() },
  deep: { sel: ".bd-deepsea", make: async () => (await import("./deep")).deepFloor(640, 400, 1) },
};
const started = new Set<string>();

const FLOOR_OF: Record<string, string> = { "board.sakura": "sakura", "board.volcano": "volcano", "board.neon": "neon", "board.gold_table": "gold", "board.space": "space", "board.aurora": "aurora", "board.storm": "storm", "board.deep_sea": "deep", "board.marble": "marble", "board.zen_garden": "zen", "board.sea_chart": "chart", "board.ink_landscape": "ink" };
/** A fresh 640×400 bitmap of a redrawn board's floor (GACHA-ART-FINAL: the reveal stage lays it on a slab); null for boards without art. */
export async function boardFloorCanvas(boardId: string): Promise<HTMLCanvasElement | null> {
  const key = FLOOR_OF[boardId];
  return key ? FLOORS[key].make().catch(() => null) : null;
}

async function bake(key: string) {
  if (started.has(key)) return;
  started.add(key);
  try {
    const canvas = await FLOORS[key].make();
    const blob = await new Promise<Blob | null>((res) => (FLOORS[key].png ? canvas.toBlob(res, "image/png") : canvas.toBlob(res, "image/jpeg", 0.9)));
    if (blob) document.documentElement.style.setProperty(`--art-${key}`, `url("${URL.createObjectURL(blob)}")`);
  } catch {
    started.delete(key);
  }
}

/** Bake a floor when a board that uses it first appears in the page (a class on any element). */
export function installBoardArt() {
  if (typeof document === "undefined") return;
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  const scan = () => {
    for (const [key, f] of Object.entries(FLOORS)) if (!started.has(key) && document.querySelector(f.sel)) (w.requestIdleCallback ? w.requestIdleCallback(() => void bake(key), { timeout: 2000 }) : window.setTimeout(() => void bake(key), 300));
  };
  scan();
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
}
