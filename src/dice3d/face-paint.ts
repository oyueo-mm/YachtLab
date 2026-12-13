/**
 * Dice face painting shared by the 3D table (face textures) and the item previews (H, 2026-11-25).
 * Pure canvas 2D drawing, deterministic per pattern (seeded), no images or fonts: every design is
 * generated here, so there is nothing with unclear copyright. Pips always keep a strong contrast with
 * the face (readability is checked in tests), whatever the pattern.
 */
import type { DiceLook } from "./dice-look";
import type { DiceMaterialSpec } from "./dice-material";
export type { DiceAnim, DiceFinish, DiceLook, DicePattern } from "./dice-look";

export const PIPS: Record<number, number[][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]],
};

/** Small deterministic generator (the same face always looks the same). */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;

function paintPattern(g: Ctx, look: DiceLook, value: number, k: number) {
  const p = look.pattern ?? "none";
  const accent = look.accent ?? look.edge;
  const r = rng(value * 7919 + p.length * 104729);
  const size = 100 * k;
  switch (p) {
    case "pastel": {
      const grad = g.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, look.face);
      grad.addColorStop(1, accent);
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return;
    }
    case "marble": {
      g.strokeStyle = accent;
      g.lineCap = "round";
      for (let i = 0; i < 6; i++) {
        g.globalAlpha = 0.18 + r() * 0.3;
        g.lineWidth = (0.6 + r() * 1.8) * k;
        g.beginPath();
        let x = r() * size,
          y = 0;
        g.moveTo(x, y);
        while (y < size) {
          x += (r() - 0.5) * 22 * k;
          y += (6 + r() * 10) * k;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
      return;
    }
    case "wood": {
      for (let i = 0; i < 14; i++) {
        g.strokeStyle = accent;
        g.globalAlpha = 0.18 + r() * 0.22;
        g.lineWidth = (1 + r() * 3) * k;
        const y = (i / 14) * size + r() * 4 * k;
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(size * 0.3, y + (r() - 0.5) * 8 * k, size * 0.7, y + (r() - 0.5) * 8 * k, size, y + (r() - 0.5) * 4 * k);
        g.stroke();
      }
      g.globalAlpha = 1;
      return;
    }
    case "stars": {
      const neb = g.createRadialGradient(size * 0.3, size * 0.3, 0, size * 0.3, size * 0.3, size * 0.8);
      neb.addColorStop(0, accent);
      neb.addColorStop(1, "rgba(0,0,0,0)");
      g.globalAlpha = 0.45;
      g.fillStyle = neb;
      g.fillRect(0, 0, size, size);
      g.globalAlpha = 1;
      g.fillStyle = "#ffffff";
      for (let i = 0; i < 40; i++) {
        g.globalAlpha = 0.3 + r() * 0.7;
        g.beginPath();
        g.arc(r() * size, r() * size, (0.3 + r() * 0.9) * k, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      return;
    }
    case "aurora": {
      for (let i = 0; i < 3; i++) {
        const grad = g.createLinearGradient(0, 0, size, 0);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(0.5, i % 2 ? accent : look.glow ?? accent);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        g.globalAlpha = 0.35;
        g.fillStyle = grad;
        g.beginPath();
        const y = (20 + i * 22) * k;
        g.moveTo(0, y);
        g.bezierCurveTo(size * 0.3, y - 14 * k, size * 0.6, y + 14 * k, size, y - 4 * k);
        g.lineTo(size, y + 12 * k);
        g.bezierCurveTo(size * 0.6, y + 24 * k, size * 0.3, y, 0, y + 14 * k);
        g.fill();
      }
      g.globalAlpha = 1;
      return;
    }
    case "lava": {
      g.strokeStyle = accent;
      g.lineJoin = "round";
      for (let i = 0; i < 7; i++) {
        g.globalAlpha = 0.55 + r() * 0.4;
        g.lineWidth = (1 + r() * 2.2) * k;
        g.beginPath();
        let x = r() * size,
          y = r() * size;
        g.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += (r() - 0.5) * 30 * k;
          y += (r() - 0.5) * 30 * k;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
      return;
    }
    case "ice": {
      g.strokeStyle = accent;
      g.globalAlpha = 0.45;
      g.lineWidth = 0.8 * k;
      for (let i = 0; i < 5; i++) {
        const cx = r() * size,
          cy = r() * size,
          len = (6 + r() * 10) * k;
        for (let a = 0; a < 6; a++) {
          const t = (a / 6) * Math.PI * 2;
          g.beginPath();
          g.moveTo(cx, cy);
          g.lineTo(cx + Math.cos(t) * len, cy + Math.sin(t) * len);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
      return;
    }
    case "holo": {
      const grad = g.createLinearGradient(0, 0, size, size);
      ["#ff9ad5", "#9ad0ff", "#a8ffcf", "#fff4a3", "#d2a8ff"].forEach((c, i, a) => grad.addColorStop(i / (a.length - 1), c));
      g.globalAlpha = 0.55;
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      g.globalAlpha = 1;
      return;
    }
    case "neon": {
      g.strokeStyle = accent;
      g.lineWidth = 3 * k;
      g.shadowColor = accent;
      g.shadowBlur = 8 * k;
      g.beginPath();
      g.roundRect(9 * k, 9 * k, 82 * k, 82 * k, 14 * k);
      g.stroke();
      g.shadowBlur = 0;
      return;
    }
    case "gem": {
      for (let i = 0; i < 8; i++) {
        g.globalAlpha = 0.08 + r() * 0.14;
        g.fillStyle = r() > 0.5 ? "#ffffff" : accent;
        g.beginPath();
        g.moveTo(50 * k, 50 * k);
        const a = (i / 8) * Math.PI * 2,
          b = ((i + 1) / 8) * Math.PI * 2;
        g.lineTo(50 * k + Math.cos(a) * 70 * k, 50 * k + Math.sin(a) * 70 * k);
        g.lineTo(50 * k + Math.cos(b) * 70 * k, 50 * k + Math.sin(b) * 70 * k);
        g.fill();
      }
      g.globalAlpha = 1;
      return;
    }
    case "carbon": {
      g.globalAlpha = 0.18;
      g.fillStyle = accent;
      for (let y = 0; y < 100; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < 100; x += 6) g.fillRect(x * k, y * k, 3 * k, 3 * k);
      g.globalAlpha = 1;
      return;
    }
    case "brushed": {
      const grad = g.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, look.face);
      grad.addColorStop(0.5, accent);
      grad.addColorStop(1, look.face);
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      g.strokeStyle = "#ffffff";
      for (let i = 0; i < 60; i++) {
        g.globalAlpha = 0.04 + r() * 0.08;
        g.lineWidth = 0.5 * k;
        const y = r() * size;
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(size, y + (r() - 0.5) * 2 * k);
        g.stroke();
      }
      g.globalAlpha = 1;
      return;
    }
    case "dots": {
      g.fillStyle = accent;
      g.globalAlpha = 0.25;
      for (let y = 8; y < 100; y += 14) for (let x = (y / 14) % 2 ? 15 : 8; x < 100; x += 14) {
        g.beginPath();
        g.arc(x * k, y * k, 2 * k, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      return;
    }
    case "lightning": {
      // a storm sky: soft cloud glow and two forked bolts (thin, so pips stay readable)
      const sky = g.createRadialGradient(size * 0.25, size * 0.15, 0, size * 0.25, size * 0.15, size);
      sky.addColorStop(0, "rgba(143,180,255,0.35)");
      sky.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = sky;
      g.fillRect(0, 0, size, size);
      g.strokeStyle = accent;
      g.lineJoin = "miter";
      for (let i = 0; i < 2; i++) {
        let x = (0.2 + r() * 0.6) * size,
          y = 0;
        g.globalAlpha = 0.8;
        g.lineWidth = (1.4 - i * 0.4) * k;
        g.shadowColor = accent;
        g.shadowBlur = 4 * k;
        g.beginPath();
        g.moveTo(x, y);
        while (y < size) {
          x += (r() - 0.5) * 22 * k;
          y += (8 + r() * 10) * k;
          g.lineTo(x, y);
          if (r() < 0.25) {
            // a short fork
            g.moveTo(x, y);
            g.lineTo(x + (r() - 0.5) * 18 * k, y + 10 * k);
            g.moveTo(x, y);
          }
        }
        g.stroke();
      }
      g.shadowBlur = 0;
      g.globalAlpha = 1;
      return;
    }
    case "cookie": {
      // COSMETIC-COLLECTION-2: a frosted cookie — warm crumb speckles and coloured sprinkles (thin, pips stay readable)
      const cols = ["#ff7aa2", "#7ad0ff", "#ffd24d", "#8be28b", "#c79bff"];
      g.fillStyle = accent;
      for (let i = 0; i < 70; i++) {
        g.globalAlpha = 0.1 + r() * 0.16;
        g.fillRect(r() * size, r() * size, 1.3 * k, 1.3 * k);
      }
      g.lineCap = "round";
      g.lineWidth = 2.2 * k;
      for (let i = 0; i < 24; i++) {
        const x = r() * size, y = r() * size, a = r() * Math.PI * 2;
        g.globalAlpha = 0.85;
        g.strokeStyle = cols[i % cols.length];
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * 5 * k, y + Math.sin(a) * 5 * k);
        g.stroke();
      }
      g.globalAlpha = 1;
      return;
    }
    case "pebble": {
      // COSMETIC-COLLECTION-2: a river stone — fine grain, a faint ripple arc in one corner and a patch of moss in the other
      for (let i = 0; i < 150; i++) {
        g.globalAlpha = 0.12 + r() * 0.08;
        g.fillStyle = r() > 0.5 ? "#ffffff" : "#28281e";
        g.fillRect(r() * size, r() * size, 1.4 * k, 1.4 * k);
      }
      g.strokeStyle = "#ffffff";
      g.lineWidth = k;
      for (let i = 0; i < 4; i++) {
        g.globalAlpha = 0.26;
        g.beginPath();
        g.arc(size * 0.95, size * 0.95, size * (0.22 + i * 0.06), Math.PI, Math.PI * 1.5);
        g.stroke();
      }
      const moss = ["#6f8f4d", "#58773c", "#86a35c"];
      for (let i = 0; i < 9; i++) {
        g.globalAlpha = 0.85;
        g.fillStyle = moss[i % 3];
        g.beginPath();
        g.ellipse(size * (0.04 + r() * 0.2), size * (0.84 + r() * 0.14), size * (0.03 + r() * 0.05), size * 0.025, r(), 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      return;
    }
    case "arcade": {
      // CRT face: a dim grid, scanlines and a few pixel sprites in the corners (COSMETIC-COLLECTION-2)
      g.strokeStyle = "rgba(80,110,255,0.2)";
      g.lineWidth = 1 * k;
      for (let i = 1; i < 6; i++) {
        g.beginPath();
        g.moveTo((size * i) / 6, 0);
        g.lineTo((size * i) / 6, size);
        g.moveTo(0, (size * i) / 6);
        g.lineTo(size, (size * i) / 6);
        g.stroke();
      }
      g.fillStyle = "rgba(255,255,255,0.05)";
      for (let y = 0; y < size; y += 3 * k) g.fillRect(0, y, size, 1 * k);
      g.fillStyle = accent;
      g.globalAlpha = 0.55;
      for (let i = 0; i < 5; i++) {
        const px = Math.round(r() * 17) * 5.5 * k, py = Math.round(r() * 17) * 5.5 * k;
        g.fillRect(px, py, 5 * k, 5 * k);
      }
      g.globalAlpha = 1;
      return;
    }
    case "ink": {
      // hanji paper with three ranges of ink mountains and a small red seal (COSMETIC-COLLECTION-2)
      const range = (y0: number, amp: number, seed: number, fill: string, alpha: number) => {
        const q = rng(seed), ph = [q() * 6, q() * 6, q() * 6];
        g.beginPath();
        g.moveTo(0, size);
        for (let x = 0; x <= size; x += 4 * k) {
          const u = x / size;
          g.lineTo(x, y0 - amp * (Math.sin(u * 5 + ph[0]) * 0.5 + Math.sin(u * 11 + ph[1]) * 0.28 + Math.sin(u * 23 + ph[2]) * 0.1));
        }
        g.lineTo(size, size);
        g.closePath();
        g.globalAlpha = alpha;
        g.fillStyle = fill;
        g.fill();
      };
      range(size * 0.78, size * 0.22, 11, "#8e8c86", 0.28);
      range(size * 0.88, size * 0.2, 12, "#55534f", 0.38);
      range(size * 1.0, size * 0.18, 13, "#1d1c1a", 0.5);
      g.globalAlpha = 1;
      g.fillStyle = "#c4372a";
      g.beginPath();
      g.roundRect(size * 0.74, size * 0.06, size * 0.17, size * 0.17, 2 * k);
      g.fill();
      g.strokeStyle = "#f6dcd6";
      g.lineWidth = 1.6 * k;
      g.beginPath();
      g.moveTo(size * 0.79, size * 0.12);
      g.lineTo(size * 0.86, size * 0.12);
      g.moveTo(size * 0.825, size * 0.1);
      g.lineTo(size * 0.825, size * 0.2);
      g.moveTo(size * 0.78, size * 0.17);
      g.lineTo(size * 0.87, size * 0.17);
      g.stroke();
      return;
    }
    case "parchment": {
      // aged vellum: a darker rim, a faint compass rose and rhumb lines, a stain or two
      const vg = g.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.75);
      vg.addColorStop(0, "rgba(255,246,214,0.55)");
      vg.addColorStop(1, "rgba(120,80,30,0.35)");
      g.fillStyle = vg;
      g.fillRect(0, 0, size, size);
      g.strokeStyle = accent;
      g.globalAlpha = 0.28;
      g.lineWidth = 1 * k;
      for (const rr of [0.4, 0.32]) {
        g.beginPath();
        g.arc(size / 2, size / 2, size * rr, 0, Math.PI * 2);
        g.stroke();
      }
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        g.beginPath();
        g.moveTo(size / 2, size / 2);
        g.lineTo(size / 2 + Math.cos(a) * size * 0.45, size / 2 + Math.sin(a) * size * 0.45);
        g.stroke();
      }
      g.fillStyle = accent;
      g.globalAlpha = 0.12;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.arc(r() * size, r() * size, (6 + r() * 10) * k, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      return;
    }
    case "grass": {
      // a lighter sky band and grass blades rising from the bottom edge
      const sky = g.createLinearGradient(0, 0, 0, size);
      sky.addColorStop(0, "rgba(255,255,255,0.35)");
      sky.addColorStop(0.55, "rgba(255,255,255,0)");
      g.fillStyle = sky;
      g.fillRect(0, 0, size, size);
      g.lineCap = "round";
      for (let i = 0; i < 34; i++) {
        const x = r() * size,
          h = (12 + r() * 26) * k,
          bend = (r() - 0.5) * 12 * k;
        g.strokeStyle = r() < 0.5 ? accent : look.edge;
        g.globalAlpha = 0.35 + r() * 0.35;
        g.lineWidth = (0.9 + r() * 1.3) * k;
        g.beginPath();
        g.moveTo(x, size);
        g.quadraticCurveTo(x + bend * 0.3, size - h * 0.6, x + bend, size - h);
        g.stroke();
      }
      g.globalAlpha = 1;
      return;
    }
    case "petals": {
      // scattered five-petal flowers in two colours with yellow centres
      const colours = [accent, look.edge, "#ffd36b"];
      for (let i = 0; i < 7; i++) {
        const cx = r() * size,
          cy = r() * size,
          pr = (3 + r() * 3.5) * k;
        g.globalAlpha = 0.55;
        g.fillStyle = colours[i % 2];
        for (let a = 0; a < 5; a++) {
          const t = (a / 5) * Math.PI * 2 + r();
          g.beginPath();
          g.ellipse(cx + Math.cos(t) * pr, cy + Math.sin(t) * pr, pr * 0.75, pr * 0.5, t, 0, Math.PI * 2);
          g.fill();
        }
        g.globalAlpha = 0.8;
        g.fillStyle = colours[2];
        g.beginPath();
        g.arc(cx, cy, pr * 0.45, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      return;
    }
    case "sakura": {
      // a pink wash, a dark branch across one corner and notched cherry-blossom petals
      const wash = g.createLinearGradient(0, 0, size, size);
      wash.addColorStop(0, "rgba(255,255,255,0.5)");
      wash.addColorStop(1, "rgba(255,170,195,0.35)");
      g.fillStyle = wash;
      g.fillRect(0, 0, size, size);
      g.strokeStyle = accent;
      g.globalAlpha = 0.55;
      g.lineWidth = 2.2 * k;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(-2 * k, 18 * k);
      g.quadraticCurveTo(22 * k, 10 * k, 40 * k, 4 * k);
      g.moveTo(16 * k, 13 * k);
      g.lineTo(24 * k, 22 * k);
      g.stroke();
      const petal = (cx: number, cy: number, pr: number, rot: number) => {
        g.save();
        g.translate(cx, cy);
        g.rotate(rot);
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(-pr * 0.9, -pr * 0.4, -pr * 0.6, -pr * 1.3, -pr * 0.12, -pr * 1.2);
        g.lineTo(0, -pr * 0.95); // the notch at the tip of a cherry petal
        g.lineTo(pr * 0.12, -pr * 1.2);
        g.bezierCurveTo(pr * 0.6, -pr * 1.3, pr * 0.9, -pr * 0.4, 0, 0);
        g.fill();
        g.restore();
      };
      g.fillStyle = "#ff9fba";
      for (let i = 0; i < 9; i++) {
        g.globalAlpha = 0.4 + r() * 0.35;
        petal(r() * size, r() * size, (3.5 + r() * 3) * k, r() * Math.PI * 2);
      }
      g.globalAlpha = 1;
      return;
    }
    case "abyss": {
      // deep water: light shafts from above, faint caustic rings and bioluminescent dots
      const shaft = g.createLinearGradient(0, 0, 0, size);
      shaft.addColorStop(0, "rgba(63,224,208,0.22)");
      shaft.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = shaft;
      for (let i = 0; i < 3; i++) {
        const x = (0.15 + r() * 0.7) * size;
        g.beginPath();
        g.moveTo(x - 4 * k, 0);
        g.lineTo(x + 4 * k, 0);
        g.lineTo(x + 14 * k, size);
        g.lineTo(x - 2 * k, size);
        g.fill();
      }
      g.strokeStyle = accent;
      g.lineWidth = 0.7 * k;
      for (let i = 0; i < 4; i++) {
        g.globalAlpha = 0.18 + r() * 0.15;
        g.beginPath();
        g.ellipse(r() * size, r() * size, (8 + r() * 10) * k, (4 + r() * 5) * k, r() * Math.PI, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = accent;
      for (let i = 0; i < 16; i++) {
        g.globalAlpha = 0.3 + r() * 0.6;
        g.beginPath();
        g.arc(r() * size, r() * size, (0.5 + r() * 1.1) * k, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      return;
    }
    case "celestial": {
      // heaven: ivory marble with grey veins, a gold hairline frame with laurel corners, and a faint feathered wing pair behind the pips (a lit face with a glow gets radiant rays)
      g.strokeStyle = "rgba(120,126,150,0.35)";
      g.lineWidth = 0.7 * k;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        let x = r() * size, y = 0;
        g.moveTo(x, y);
        for (let j = 0; j < 5; j++) { x += (r() - 0.5) * 26 * k; y += size / 5; g.lineTo(x, y); }
        g.stroke();
      }
      if (look.glow) {
        const cx = size / 2, cy = size / 2;
        g.fillStyle = accent;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2, w = 0.07;
          g.globalAlpha = 0.1;
          g.beginPath();
          g.moveTo(cx, cy);
          g.lineTo(cx + Math.cos(a - w) * size, cy + Math.sin(a - w) * size);
          g.lineTo(cx + Math.cos(a + w) * size, cy + Math.sin(a + w) * size);
          g.fill();
        }
        g.globalAlpha = 1;
      }
      g.strokeStyle = accent;
      g.globalAlpha = 0.16;
      g.lineWidth = 0.8 * k;
      for (const dir of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          const t = i / 6;
          g.beginPath();
          g.moveTo(size / 2 + dir * 6 * k, size * 0.56);
          g.quadraticCurveTo(size / 2 + dir * (26 + 10 * t) * k, size * (0.52 - 0.22 * t), size / 2 + dir * (38 + 4 * t) * k, size * (0.62 - 0.4 * t));
          g.stroke();
        }
      }
      g.globalAlpha = 1;
      g.strokeStyle = accent;
      g.lineWidth = 1.1 * k;
      g.strokeRect(9 * k, 9 * k, 82 * k, 82 * k);
      g.lineWidth = 0.6 * k;
      g.strokeRect(12 * k, 12 * k, 76 * k, 76 * k);
      g.fillStyle = accent;
      for (const [cx, cy] of [[9, 9], [91, 9], [9, 91], [91, 91]]) {
        g.beginPath();
        g.arc(cx * k, cy * k, 3.2 * k, 0, Math.PI * 2);
        g.fill();
      }
      return;
    }
    case "infernal": {
      // hell: obsidian with a network of ember cracks, an engraved seal ring and ticks (more cracks and a hotter core when the face glows)
      const lit = !!look.glow;
      g.strokeStyle = "rgba(120,106,168,0.22)";
      g.lineWidth = 0.8 * k;
      g.beginPath();
      g.moveTo(0, size * 0.18); g.lineTo(size * 0.35, 0);
      g.moveTo(size, size * 0.7); g.lineTo(size * 0.62, size);
      g.stroke();
      g.strokeStyle = accent;
      g.globalAlpha = 0.18;
      g.lineWidth = 1 * k;
      g.beginPath();
      g.arc(size / 2, size / 2, 36 * k, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 0.7 * k;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        g.beginPath();
        g.moveTo(size / 2 + Math.cos(a) * 36 * k, size / 2 + Math.sin(a) * 36 * k);
        g.lineTo(size / 2 + Math.cos(a) * (i % 2 ? 40 : 43) * k, size / 2 + Math.sin(a) * (i % 2 ? 40 : 43) * k);
        g.stroke();
      }
      g.globalAlpha = 1;
      const n = lit ? 7 : 4;
      for (let i = 0; i < n; i++) {
        let x = r() < 0.5 ? 0 : size, y = r() * size;
        if (i % 2) { x = r() * size; y = r() < 0.5 ? 0 : size; }
        g.beginPath();
        g.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += (size / 2 - x) * 0.22 + (r() - 0.5) * 22 * k;
          y += (size / 2 - y) * 0.22 + (r() - 0.5) * 22 * k;
          g.lineTo(x, y);
        }
        g.strokeStyle = "rgba(255,80,30,0.2)";
        g.lineWidth = (lit ? 4 : 3) * k;
        g.stroke();
        g.strokeStyle = accent;
        g.globalAlpha = lit ? 0.95 : 0.7;
        g.lineWidth = 1 * k;
        g.stroke();
        g.globalAlpha = 1;
      }
      return;
    }
    default:
      return;
  }
}

/** Paint one die face (edge bevel, face, pattern, pips) onto a square canvas of `px` pixels. */
export function paintFace(g: Ctx, value: number, px: number, look: DiceLook) {
  const k = px / 100;
  g.clearRect(0, 0, px, px);
  g.fillStyle = look.edge; // edge tone, reads as a rounded bevel
  g.fillRect(0, 0, px, px);
  g.save();
  g.beginPath();
  g.roundRect(3 * k, 3 * k, 94 * k, 94 * k, 18 * k);
  g.clip();
  g.fillStyle = look.face;
  g.fillRect(0, 0, px, px);
  paintPattern(g, look, value, k);
  if (look.finish === "gloss" || look.finish === "glass" || look.finish === "metal") {
    // a soft highlight band (reads as a polished surface even without reflections)
    const hl = g.createLinearGradient(0, 0, px, px);
    hl.addColorStop(0, "rgba(255,255,255,0.28)");
    hl.addColorStop(0.35, "rgba(255,255,255,0)");
    g.fillStyle = hl;
    g.fillRect(0, 0, px, px);
  }
  g.restore();
  g.fillStyle = look.pip;
  if (look.glow && !glowWashesOutPips(look)) {
    g.shadowColor = look.glow;
    g.shadowBlur = 6 * k;
  }
  const kind = look.pattern;
  for (const [x, y] of PIPS[value]) {
    if (kind === "arcade") {
      // a pixel block with a pink offset shadow and a white highlight pixel
      const q = 7 * k;
      g.fillStyle = look.accent ?? "#ff2e93";
      g.fillRect(x * k - q + 1.6 * k, y * k - q + 1.6 * k, q * 2, q * 2);
      g.fillStyle = look.pip;
      g.fillRect(x * k - q, y * k - q, q * 2, q * 2);
      g.fillStyle = "#ffffff";
      g.fillRect(x * k - q, y * k - q, q * 0.6, q * 0.6);
      continue;
    }
    if (kind === "ink") {
      // an ink drop: a soft bleed around a dark disc
      const hg = g.createRadialGradient(x * k, y * k, 4 * k, x * k, y * k, 13 * k);
      hg.addColorStop(0, "rgba(20,17,15,0.5)");
      hg.addColorStop(1, "rgba(20,17,15,0)");
      g.fillStyle = hg;
      g.fillRect((x - 14) * k, (y - 14) * k, 28 * k, 28 * k);
      g.fillStyle = look.pip;
      g.beginPath();
      g.arc(x * k, y * k, 7 * k, 0, Math.PI * 2);
      g.fill();
      continue;
    }
    if (kind === "parchment") {
      // a brass rivet: dark seat, bright dome
      g.fillStyle = "#5a3a12";
      g.beginPath();
      g.arc(x * k, y * k, 8 * k, 0, Math.PI * 2);
      g.fill();
      const rv = g.createRadialGradient(x * k - 2.4 * k, y * k - 2.4 * k, 0, x * k, y * k, 7 * k);
      rv.addColorStop(0, "#ffe9a8");
      rv.addColorStop(1, "#b8863b");
      g.fillStyle = rv;
      g.beginPath();
      g.arc(x * k, y * k, 6.6 * k, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = look.pip;
      continue;
    }
    if (kind === "celestial") {
      // a gold inlay: a dark seat, a lit disc and a thin halo
      g.fillStyle = "#8a6a22";
      g.beginPath(); g.arc(x * k, y * k, 8.6 * k, 0, Math.PI * 2); g.fill();
      const gi = g.createRadialGradient(x * k - 2.2 * k, y * k - 2.2 * k, 0, x * k, y * k, 7.4 * k);
      gi.addColorStop(0, "#fff3c4"); gi.addColorStop(0.6, "#e8c25a"); gi.addColorStop(1, "#b88a2a");
      g.fillStyle = gi;
      g.beginPath(); g.arc(x * k, y * k, 7 * k, 0, Math.PI * 2); g.fill();
      g.fillStyle = look.pip;
      continue;
    }
    if (kind === "infernal") {
      // an ember in a dark seat: a hot core with a red falloff
      g.fillStyle = "#07040c";
      g.beginPath(); g.arc(x * k, y * k, 8.8 * k, 0, Math.PI * 2); g.fill();
      const eg = g.createRadialGradient(x * k, y * k, 0, x * k, y * k, 7.6 * k);
      eg.addColorStop(0, "#ffe9a0"); eg.addColorStop(0.35, "#ff8a2a"); eg.addColorStop(1, "#b01808");
      g.fillStyle = eg;
      g.beginPath(); g.arc(x * k, y * k, 7.2 * k, 0, Math.PI * 2); g.fill();
      g.fillStyle = look.pip;
      continue;
    }
    g.beginPath();
    g.arc(x * k, y * k, 7.4 * k, 0, Math.PI * 2);
    g.fill();
  }
  g.shadowBlur = 0;
}

/** Relative luminance contrast between two #rrggbb colours (WCAG formula). */
export function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const c = hex.replace("#", "");
    const v = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}


const lin8 = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const rgb8 = (h: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{6})$/i.exec(h);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum8 = (c: number[]) => 0.2126 * lin8(c[0]) + 0.7152 * lin8(c[1]) + 0.0722 * lin8(c[2]);
const ratio8 = (a: number[], b: number[]) => { const x = lum8(a), y = lum8(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/**
 * Pip legibility at Lv.2+ (2026-12-06): a glow filling a DARK pip lights it up to nearly the face colour
 * (bronze: contrast 4.9 → 1.05), so the number disappears. For such dice the emission is a halo around the
 * pip and the pip core stays dark. Light pips (glow on a dark face) are unchanged.
 */
export function glowWashesOutPips(look: Pick<DiceLook, "face" | "pip" | "glow">): boolean {
  const f = rgb8(look.face), p = rgb8(look.pip), gl = look.glow ? rgb8(look.glow) : null;
  if (!f || !p || !gl) return false;
  const lit = p.map((v, i) => Math.min(255, v + gl[i]));
  return ratio8(f, lit) < 3 && ratio8(f, p) > ratio8(f, lit);
}

/**
 * Emission mask for Lv.2/Lv.3 glow (2026-11-26): black everywhere except the pips and, for neon dice,
 * the rim. Used as the material's emissiveMap so a glowing die lights up its pips / rim only — the body
 * keeps its own colour (before, the whole die was tinted by the glow colour).
 */
export function paintGlowMap(g: Ctx, value: number, px: number, look: DiceLook) {
  const k = px / 100;
  g.fillStyle = "#000";
  g.fillRect(0, 0, px, px);
  g.fillStyle = g.strokeStyle = "#fff";
  if (look.pattern === "neon") {
    g.lineWidth = 3 * k;
    g.beginPath();
    g.roundRect(9 * k, 9 * k, 82 * k, 82 * k, 14 * k);
    g.stroke();
  }
  paintGlowPips(g, value, k, look);
}

/** Pips of an emission mask: filled discs, or a halo ring with a dark core when a fill would hide the pip. */
function paintGlowPips(g: Ctx, value: number, k: number, look: DiceLook) {
  // Dark pips on lit metal/glass (bronze, silver, gold…) stay plain black: no emission, no ring (2026-12-07).
  if (glowWashesOutPips(look)) return;
  for (const [x, y] of PIPS[value]) {
    g.beginPath();
    g.arc(x * k, y * k, 7.4 * k, 0, Math.PI * 2);
    g.fill();
  }
}

/* ------------------------------------------------------------------ FX-1 surface maps ------------------------------------------------------------------ */

/** Pip dimple: dark (deep) in the middle, a soft wall, flush at the rim — a bump map reads it as engraved. */
function dimple(g: Ctx, x: number, y: number, r: number, depth: number) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r * 1.12);
  const floor = Math.round(128 - 110 * depth);
  grad.addColorStop(0, `rgb(${floor},${floor},${floor})`);
  grad.addColorStop(0.72, `rgb(${floor + 10},${floor + 10},${floor + 10})`);
  grad.addColorStop(1, "rgb(128,128,128)");
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r * 1.12, 0, Math.PI * 2);
  g.fill();
}

/** Relief detail of a material (grey around 128 = flat). Seeded like the colour pattern. */
function paintDetail(g: Ctx, detail: DiceMaterialSpec["detail"], strength: number, value: number, k: number) {
  const r = rng(value * 4099 + detail.length * 7919);
  const size = 100 * k;
  const a = Math.min(1, strength);
  switch (detail) {
    case "grain":
      for (let i = 0; i < 46; i++) {
        const y = r() * size, w = (0.4 + r() * 1.6) * k;
        g.strokeStyle = r() > 0.5 ? `rgba(90,90,90,${0.5 * a})` : `rgba(170,170,170,${0.4 * a})`;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(size * 0.3, y + (r() - 0.5) * 8 * k, size * 0.7, y + (r() - 0.5) * 8 * k, size, y + (r() - 0.5) * 4 * k);
        g.stroke();
      }
      return;
    case "brushed":
      for (let i = 0; i < 160; i++) {
        const y = r() * size;
        g.strokeStyle = `rgba(${r() > 0.5 ? 160 : 100},${r() > 0.5 ? 160 : 100},${r() > 0.5 ? 160 : 100},${0.35 * a})`;
        g.lineWidth = 0.35 * k;
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(size, y + (r() - 0.5) * 1.5 * k);
        g.stroke();
      }
      return;
    case "veins":
      g.lineCap = "round";
      for (let i = 0; i < 6; i++) {
        g.strokeStyle = `rgba(105,105,105,${0.6 * a})`;
        g.lineWidth = (0.5 + r() * 1.2) * k;
        g.beginPath();
        let x = r() * size, y = 0;
        g.moveTo(x, y);
        while (y < size) {
          x += (r() - 0.5) * 22 * k;
          y += (6 + r() * 10) * k;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      return;
    case "frost":
      for (let i = 0; i < 26; i++) {
        const cx = r() * size, cy = r() * size, len = (3 + r() * 9) * k;
        g.strokeStyle = `rgba(175,175,175,${0.55 * a})`;
        g.lineWidth = 0.6 * k;
        for (let s = 0; s < 6; s++) {
          const t = (s / 6) * Math.PI * 2 + r() * 0.3;
          g.beginPath();
          g.moveTo(cx, cy);
          g.lineTo(cx + Math.cos(t) * len, cy + Math.sin(t) * len);
          g.stroke();
        }
      }
      return;
    case "weave":
      for (let y = 0; y < 100; y += 6)
        for (let x = (y / 6) % 2 ? 3 : 0; x < 100; x += 6) {
          const grad = g.createLinearGradient(x * k, y * k, (x + 3) * k, y * k);
          grad.addColorStop(0, `rgba(100,100,100,${0.6 * a})`);
          grad.addColorStop(0.5, `rgba(165,165,165,${0.6 * a})`);
          grad.addColorStop(1, `rgba(100,100,100,${0.6 * a})`);
          g.fillStyle = grad;
          g.fillRect(x * k, y * k, 3 * k, 3 * k);
        }
      return;
    case "facets":
      for (let i = 0; i < 8; i++) {
        const t0 = (i / 8) * Math.PI * 2, t1 = ((i + 1) / 8) * Math.PI * 2, c = 112 + Math.round(r() * 34);
        g.fillStyle = `rgba(${c},${c},${c},${0.7 * a})`;
        g.beginPath();
        g.moveTo(50 * k, 50 * k);
        g.lineTo(50 * k + Math.cos(t0) * 72 * k, 50 * k + Math.sin(t0) * 72 * k);
        g.lineTo(50 * k + Math.cos(t1) * 72 * k, 50 * k + Math.sin(t1) * 72 * k);
        g.fill();
      }
      return;
    case "crackle":
      // Cooled crust: lumpy plates, cracks between them sit lower.
      for (let i = 0; i < 18; i++) {
        const c = 128 + Math.round((r() - 0.3) * 50);
        g.fillStyle = `rgba(${c},${c},${c},${0.6 * a})`;
        g.beginPath();
        g.arc(r() * size, r() * size, (5 + r() * 12) * k, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = `rgba(40,40,40,${0.8 * a})`;
      g.lineJoin = "round";
      for (let i = 0; i < 7; i++) {
        g.lineWidth = (1 + r() * 2.2) * k;
        g.beginPath();
        let x = r() * size, y = r() * size;
        g.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += (r() - 0.5) * 30 * k;
          y += (r() - 0.5) * 30 * k;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      return;
    case "fibers":
      g.lineCap = "round";
      for (let i = 0; i < 120; i++) {
        const x = r() * size, y = r() * size, t = -Math.PI / 2 + (r() - 0.5) * 0.8, len = (2 + r() * 4) * k;
        g.strokeStyle = `rgba(160,160,160,${0.45 * a})`;
        g.lineWidth = 0.5 * k;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(t) * len, y + Math.sin(t) * len);
        g.stroke();
      }
      return;
    default:
      return;
  }
}

/**
 * Bump map of one face: flat body, a slight roll-off at the bevel, the material's relief detail and
 * engraved pips. Grey 128 = the face plane.
 */
export function paintBumpMap(g: Ctx, value: number, px: number, look: DiceLook, s: DiceMaterialSpec) {
  const k = px / 100;
  g.fillStyle = "rgb(128,128,128)";
  g.fillRect(0, 0, px, px);
  // bevel roll-off: the edge band sits a little lower than the face (reads as a soft rounded edge)
  g.strokeStyle = "rgb(104,104,104)";
  g.lineWidth = 4 * k;
  g.beginPath();
  g.roundRect(1 * k, 1 * k, 98 * k, 98 * k, 19 * k);
  g.stroke();
  if (s.detail !== "none" && s.relief > 0) {
    g.save();
    g.beginPath();
    g.roundRect(3 * k, 3 * k, 94 * k, 94 * k, 18 * k);
    g.clip();
    paintDetail(g, s.detail, s.relief, value, k);
    g.restore();
  }
  if (s.pipDepth > 0) for (const [x, y] of PIPS[value]) dimple(g, x * k, y * k, 7.4 * k, s.pipDepth);
  void look;
}

/**
 * Roughness (green) and metalness (blue) map, absolute values (the material's own factors are 1).
 * Pips are paint: never metallic, a little rougher than a polished body. Detail varies roughness.
 */
export function paintSurfaceMap(g: Ctx, value: number, px: number, look: DiceLook, s: DiceMaterialSpec) {
  const k = px / 100;
  const rough = (v: number) => Math.round(Math.max(0.02, Math.min(1, v)) * 255);
  const body = `rgb(0,${rough(s.roughness)},${Math.round(s.metalness * 255)})`;
  g.fillStyle = body;
  g.fillRect(0, 0, px, px);
  const r = rng(value * 131 + 17);
  if (s.detail === "brushed") {
    for (let i = 0; i < 120; i++) {
      g.strokeStyle = `rgba(0,${rough(s.roughness + (r() - 0.5) * 0.18)},${Math.round(s.metalness * 255)},0.6)`;
      g.lineWidth = 0.4 * k;
      const y = r() * px;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(px, y);
      g.stroke();
    }
  } else if (s.detail === "frost") {
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(0,${rough(0.75)},0,${0.25 + r() * 0.3})`;
      g.beginPath();
      g.arc(r() * px, r() * px, (6 + r() * 16) * k, 0, Math.PI * 2);
      g.fill();
    }
  } else if (s.detail === "grain" || s.detail === "crackle" || s.detail === "veins") {
    for (let i = 0; i < 30; i++) {
      g.fillStyle = `rgba(0,${rough(s.roughness + (r() - 0.5) * 0.25)},${Math.round(s.metalness * 255)},0.35)`;
      g.fillRect(0, r() * px, px, (1 + r() * 3) * k);
    }
  }
  // the bevel band is slightly less polished than the face
  g.strokeStyle = `rgb(0,${rough(s.roughness + 0.08)},${Math.round(s.metalness * 255)})`;
  g.lineWidth = 3 * k;
  g.strokeRect(1.5 * k, 1.5 * k, 97 * k, 97 * k);
  g.fillStyle = `rgb(0,${rough(Math.max(0.38, s.roughness))},0)`;
  for (const [x, y] of PIPS[value]) {
    g.beginPath();
    g.arc(x * k, y * k, 7.6 * k, 0, Math.PI * 2);
    g.fill();
  }
  void look;
}

/** Alpha map for see-through bodies (green channel): the body at `s.opacity`, pips solid. */
export function paintAlphaMap(g: Ctx, value: number, px: number, s: DiceMaterialSpec) {
  const k = px / 100;
  const a = Math.round(s.opacity * 255);
  g.fillStyle = `rgb(${a},${a},${a})`;
  g.fillRect(0, 0, px, px);
  g.fillStyle = "#fff";
  // the bevel band is denser glass (it is seen edge-on)
  g.strokeStyle = `rgb(${Math.min(255, a + 30)},${Math.min(255, a + 30)},${Math.min(255, a + 30)})`;
  g.lineWidth = 4 * k;
  g.strokeRect(2 * k, 2 * k, 96 * k, 96 * k);
  for (const [x, y] of PIPS[value]) {
    g.beginPath();
    g.arc(x * k, y * k, 7.6 * k, 0, Math.PI * 2);
    g.fill();
  }
}

/**
 * Self-glow mask (FX-1): the parts of the pattern that give off light by themselves (lava cracks,
 * lightning, abyss plankton) in white on black, painted with the same seeded pattern as the face.
 * `withPips` adds the pips (Lv.2+ glowing dice, same as paintGlowMap).
 */
export function paintSelfGlowMap(g: Ctx, value: number, px: number, look: DiceLook, withPips: boolean) {
  const k = px / 100;
  g.fillStyle = "#000";
  g.fillRect(0, 0, px, px);
  g.save();
  g.beginPath();
  g.roundRect(3 * k, 3 * k, 94 * k, 94 * k, 18 * k);
  g.clip();
  paintPattern(g, { ...look, face: "#000000", accent: "#ffffff", edge: "#000000", glow: "#ffffff" }, value, k);
  g.restore();
  if (withPips) {
    g.fillStyle = "#fff";
    if (look.pattern === "neon") {
      g.strokeStyle = "#fff";
      g.lineWidth = 3 * k;
      g.beginPath();
      g.roundRect(9 * k, 9 * k, 82 * k, 82 * k, 14 * k);
      g.stroke();
    }
    g.strokeStyle = "#fff";
    paintGlowPips(g, value, k, look);
  } else {
    // keep pips dark so the numbers never glow at Lv.1
    g.fillStyle = "#000";
    for (const [x, y] of PIPS[value]) {
      g.beginPath();
      g.arc(x * k, y * k, 8.6 * k, 0, Math.PI * 2);
      g.fill();
    }
  }
}
