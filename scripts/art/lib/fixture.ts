import { encodePng } from "./png";
import { blankRgba, hexToRgb } from "./pixels";
import type { GenRequest } from "./types";

/**
 * ART-PIPELINE-1: TEST CHARTS, NOT ART. Used only to exercise the pipeline without a provider (tests, dry runs with ART_PIPELINE_FIXTURE=1):
 * a smooth gradient with a calm middle for "base", a flat colour with an ellipse for key-colour objects, soft noise for overlays. Output made from these
 * must never be committed under art-packs/ (the CLI refuses unless --out points elsewhere).
 */
const hash = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

export function fixtureMaker(req: GenRequest): Uint8Array {
  const w = Math.min(512, req.width), h = Math.min(512, req.height);
  const img = blankRgba(w, h, [0, 0, 0, 255]);
  const key = req.prompt.match(/\((#[0-9A-Fa-f]{6})\)/)?.[1];
  const hh = hash(req.prompt + req.seed);
  const hue = [(hh & 255), ((hh >> 8) & 255), ((hh >> 16) & 255)];
  if (key) {
    const [kr, kg, kb] = hexToRgb(key);
    const col = [60 + (hue[0] >> 1), 90 + (hue[1] >> 2), 80 + (hue[2] >> 1)];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const nx = (x / w - 0.5) / 0.28, ny = (y / h - 0.5) / 0.18, i = (y * w + x) * 4;
      const inside = nx * nx + ny * ny < 1;
      const shade = inside ? 0.7 + 0.3 * (1 - (nx * nx + ny * ny)) : 0;
      img.data[i] = inside ? col[0] * shade : kr; img.data[i + 1] = inside ? col[1] * shade : kg; img.data[i + 2] = inside ? col[2] * shade : kb;
    }
  } else if (/atmospheric layer/.test(req.prompt)) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 110 + 40 * Math.sin(x / 23 + hue[0]) * Math.cos(y / 31 + hue[1]); const i = (y * w + x) * 4; img.data[i] = v * 0.8; img.data[i + 1] = v; img.data[i + 2] = v * 1.1; }
  } else {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, nx = x / w - 0.5, ny = y / h - 0.5, edge = Math.min(1, Math.hypot(nx / 0.5, ny / 0.5));
      const stripe = edge > 0.55 ? 22 * Math.sin((x + y) / 7 + hue[2]) : 0;
      img.data[i] = 20 + 60 * edge + stripe + hue[0] / 16; img.data[i + 1] = 50 + 90 * (1 - edge * 0.6) + stripe + hue[1] / 16; img.data[i + 2] = 80 + 110 * (1 - edge * 0.5) + stripe;
    }
  }
  return encodePng(img);
}
