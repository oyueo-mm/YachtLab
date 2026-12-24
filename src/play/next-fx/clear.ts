/** What a moment must not hide: the title, the scores and the buttons of the result, the roll button on the board. */
const KEEP = ".a3-result-head h2, .a3-drama-ribbon, .a3-score, .a3-result-close, .a3-actions button, .roll-button";
/** How much of the picture is taken away there, in soft steps from the edge inwards. */
const STEPS = 5, TAKE = 0.8;

/**
 * A mask of the places to keep readable, measured when the moment starts and again a few times while it plays. Drawing it over a finished frame (`clear`) thins the picture there and leaves the
 * rest alone. Null when nothing of the kind is on screen (shop preview).
 */
export function keepClear(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  const box = canvas.getBoundingClientRect(), host = canvas.closest(".a3-result, .game-board");
  if (!host || !box.width || !box.height) return null;
  const kx = canvas.width / box.width, ky = canvas.height / box.height, mask = document.createElement("canvas"), soft = 9;
  mask.width = canvas.width; mask.height = canvas.height;
  const x = mask.getContext("2d")!;
  let any = false;
  for (const el of host.querySelectorAll(KEEP)) {
    const r = el.getBoundingClientRect();
    if (!r.width || r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom) continue;
    any = true;
    x.globalAlpha = 1 - (1 - TAKE) ** (1 / STEPS); // the steps multiply up to TAKE in the middle
    for (let i = 0; i < STEPS; i++) {
      const grow = soft * (1 - (2 * i) / (STEPS - 1)) * 0.5 + 3;
      const w = (r.width + grow * 2) * kx, h = (r.height + grow * 2) * ky;
      x.beginPath();
      x.roundRect((r.left - box.left - grow) * kx, (r.top - box.top - grow) * ky, w, h, Math.min(w, h, 28 * kx) / 2);
      x.fill();
    }
  }
  return any ? mask : null;
}

export function clear(canvas: HTMLCanvasElement, mask: HTMLCanvasElement | null) {
  if (!mask) return;
  const x = canvas.getContext("2d")!;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.globalCompositeOperation = "destination-out";
  x.drawImage(mask, 0, 0);
  x.globalCompositeOperation = "source-over";
}
