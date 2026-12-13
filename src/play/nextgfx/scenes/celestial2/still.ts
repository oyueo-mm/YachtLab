import { NextGfx, type SceneFactory } from "../../core";
import { probeCaps } from "../../gl";
import { loadArt } from "../../art";

/**
 * CELESTIAL-INFERNAL-2: a still of the real WebGL2 scene for the Canvas2D twin, taken at run time (lab only).
 * BOARD-FALLBACK-1 (D-1410, #649) lays build-time stills of the WebGL2 scene as the Canvas2D floor, so the fallback shows the same picture. A
 * prototype has no build-time still (it is not in NEXT_BOARDS), so the lab asks the real scene for one: an off-screen tray, one frame at Lv.1, copied
 * into a 2D canvas inside that frame (the drawing buffer is not preserved). When WebGL2 is not available there is nothing to capture and the
 * caller keeps its painted floor. Once a prototype is adopted, its still joins the build-time set and this module goes away.
 */
export function captureStill(factory: SceneFactory, w: number, h: number, ratio: number): Promise<HTMLCanvasElement | null> {
  if (!probeCaps().ok) return Promise.resolve(null);
  return new Promise((resolve) => {
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = `position:fixed;left:0;top:0;width:${Math.round(w)}px;height:${Math.round(h)}px;opacity:0;pointer-events:none;z-index:-1;overflow:hidden`;
    document.body.appendChild(host);
    let g: NextGfx | null = null;
    let done = false;
    let blank = 0;
    const finish = (c: HTMLCanvasElement | null) => {
      if (done) return;
      done = true;
      window.setTimeout(() => { g?.dispose(); host.remove(); }, 0);
      resolve(c);
    };
    const timer = window.setTimeout(() => finish(null), 12000);
    const wrapped: SceneFactory = () => {
      const s = factory();
      const draw = s.draw.bind(s);
      s.draw = (rt) => {
        draw(rt);
        if (done) return;
        const c = document.createElement("canvas");
        c.width = Math.max(2, Math.round(w * ratio)); c.height = Math.max(2, Math.round(h * ratio));
        const g2 = c.getContext("2d", { willReadFrequently: true })!;
        g2.drawImage(rt.canvas, 0, 0, c.width, c.height);
        // a driver (or a software renderer) can hand back an empty buffer: an empty still would cover the painted floor, so try again on the next frames and then give up
        if (looksEmpty(g2, c.width, c.height)) {
          if (++blank < 8) rt.invalidate(); else { window.clearTimeout(timer); finish(null); }
          return;
        }
        window.clearTimeout(timer);
        finish(c);
      };
      return s;
    };
    try {
      g = new NextGfx({ tray: host, factory: wrapped, level: 1, quality: "mid", scale: 1, art: loadArt, onLost: () => finish(null) });
    } catch {
      window.clearTimeout(timer);
      finish(null);
    }
  });
}

/** True when the picture has (almost) no lit pixels: transparent or black everywhere. A real scene is never that dark (sky, floor and buildings are lit). */
export function looksEmpty(g: CanvasRenderingContext2D, w: number, h: number): boolean {
  let lit = 0, n = 0;
  const d = g.getImageData(0, 0, w, h).data;
  const step = 4 * 37;
  for (let i = 0; i < d.length; i += step) {
    n++;
    if (d[i + 3] > 8 && d[i] + d[i + 1] + d[i + 2] > 36) lit++;
  }
  return lit < Math.max(4, n * 0.02);
}
