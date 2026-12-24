/**
 * A board won from the machine is shown as the place itself (admin lab): the capsule opens and the board's own live scene spreads over the whole result
 * screen. The scene is mounted under the sealed capsule and holds one still frame until the screen belongs to it, so the machine and the board never
 * animate at the same time; `iris` is driven by the reveal's clock.
 */
import type { NextGfx, QualityName } from "../../play/nextgfx/core";
import type { BoardPlace } from "../crane/reveal";
import { registerLiveCreatures } from "../../play/nextgfx/creatures/layer";
import { creatureVariant, setCreatureVariant } from "../../play/nextgfx/creatures/variant";
import { boardDice, restSpots, type BoardDice } from "./board-dice";
import { loadDiceTable } from "../../dice3d-loader";
import { emitFx } from "../../fx-bus";
import { fxTier } from "../../fx-quality";

const QUALITY: QualityName[] = ["high", "mid", "low"];
const DENSITY = [1.25, 1, 0.8];

/** Heaven's floor is nearly as pale as the dice: on this screen they stand in a wider dark line and a deeper shade than on the board that is played on. */
const PALE = { k: 0.8, tint: [0.2, 0.15, 0.22] as [number, number, number], line: [0.1, 0.06, 0.06] as [number, number, number], lineW: [0.02, 0.14] as [number, number], soft: [0.46, 0.39, 0.41] as [number, number, number], softW: [0.05, 0.4] as [number, number] };

/** The code of every scene, fetched ahead of the first reveal. */
let code: Promise<{ core: typeof import("../../play/nextgfx/core"); art: typeof import("../../play/nextgfx/art"); caps: typeof import("../../play/nextgfx/gl"); find: (id: string) => { factory: () => import("../../play/nextgfx/core").NextScene; world: boolean } | null }> | null = null;
export function loadPlaces() {
  void loadDiceTable();
  return (code ??= Promise.all([import("../../play/nextgfx/core"), import("../../play/nextgfx/art"), import("../../play/nextgfx/gl"), import("../../play/nextgfx/scenes"), import("../../play/nextgfx/scenes/world3d"), import("../../play/nextgfx/scenes/courts"), import("../../play/nextgfx/scenes/courts/scene"), import("../../play/nextgfx/creatures/live/layer")])
    .then(([core, art, caps, now, world, courts, court, live]) => {
      registerLiveCreatures((seed) => new live.LiveLayer(seed));
      return { core, art, caps, find: (id: string) => { const w = world.WORLD_BOARDS.find((b) => b.id === id + ".r3"), n = id === "board.heaven" ? { factory: () => new court.CourtScene("board.heaven.r7", "heaven", PALE) } : courts.COURT_BOARDS.find((b) => b.id === id + ".r7") ?? now.NEXT_BOARDS.find((b) => b.id === id); return w ? { factory: w.factory, world: true } : n ? { factory: n.factory, world: false } : null; } };
    })
    .catch((e) => { code = null; throw e; }));
}

export function boardPlace(canvas: HTMLCanvasElement, id: string, o: { low: boolean; reduced: boolean; rank: number }): BoardPlace {
  const box = document.createElement("div"); box.className = "crane-place"; box.dataset.testid = "crane-place"; box.setAttribute("aria-hidden", "true"); box.dataset.rank = String(o.rank); const theme = id.replace(/^board\.|_/g, ""); box.dataset.board = theme;
  const rim = document.createElement("div"); rim.className = "crane-place-rim"; rim.dataset.rank = String(o.rank);
  const edge = document.createElement("div"); edge.className = "crane-place-edge";
  const inlay = document.createElement("div"); inlay.className = "crane-place-inlay";
  const table = document.createElement("div"); table.className = "crane-place-dice"; box.append(table, edge, inlay);
  canvas.after(box, rim);
  let gfx: NextGfx | null = null, failed = false, gone = false, live = false, drag = -1, dice: BoardDice | null = null, throwAt = 0;
  const still = o.low || o.reduced;
  const fail = () => { failed = true; dice?.dispose(); dice = null; gfx?.dispose(); gfx = null; if (!live) box.remove(); rim.remove(); };
  void loadPlaces().then(({ core, art, caps, find }) => {
    if (gone) return; const board = find(id); if (!board || !caps.probeCaps().ok) return fail();
    const tier = o.low ? 2 : fxTier();
    // the 3D places come with their lit creatures; the layer picks its set while the scene starts, so the choice is put back right after
    const was = creatureVariant(); if (board.world) setCreatureVariant(3);
    try { gfx = new core.NextGfx({ tray: box, factory: board.factory, level: still ? 1 : 3, quality: QUALITY[tier], scale: DENSITY[tier] / Math.min(window.devicePixelRatio || 1, 2), art: art.loadArt, onLost: fail, clear: () => restSpots(box.clientWidth || 1, box.clientHeight || 1, theme) }); gfx.hold(true); }
    finally { setCreatureVariant(was); }
    // the dice wait off the screen; without them the place still stands
    void boardDice(table, theme, o.low, (px) => gfx?.setDie(px)).then((d) => { if (gone || failed) d?.dispose(); else { dice = d; if (still) d?.rest(); else if (live) d?.roll(); } }, () => {});
  }).catch(fail);
  // a finger drawn over the scene stirs it the way a rolling die does
  const stir = (e: PointerEvent) => { if (live && e.pointerId === drag) emitFx({ type: "trail", id: 900, x: e.clientX, y: e.clientY }); };
  const down = (e: PointerEvent) => { drag = e.pointerId; box.setPointerCapture?.(e.pointerId); if (live) emitFx({ type: "impact", x: e.clientX, y: e.clientY, strength: 9 }); };
  const up = () => { drag = -1; };
  box.addEventListener("pointerdown", down); box.addEventListener("pointermove", stir); box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  return {
    get ready() { return !!gfx && gfx.canvas.style.visibility !== "hidden"; },
    get failed() { return failed; },
    iris(u, x, y) {
      if (failed) return; const w = box.clientWidth, h = box.clientHeight;
      if (o.reduced) { box.style.clipPath = "none"; box.style.opacity = String(u); return; }
      const far = Math.hypot(Math.max(x, 1 - x) * w, Math.max(y, 1 - y) * h), r = far * u;
      box.style.clipPath = u >= 1 ? "none" : `circle(${r.toFixed(1)}px at ${(x * w).toFixed(1)}px ${(y * h).toFixed(1)}px)`;
      if (gfx) { gfx.canvas.style.transformOrigin = `${x * 100}% ${y * 100}%`; gfx.canvas.style.transform = u >= 1 ? "" : `scale(${(1 + 0.35 * (1 - u) * (1 - u)).toFixed(4)})`; }
      rim.style.opacity = String(u <= 0 || u >= 1 ? 0 : Math.min(1, (1 - u) * 1.6));
      rim.style.transform = `translate(${(x * w).toFixed(1)}px, ${(y * h).toFixed(1)}px) scale(${(r / 100).toFixed(4)})`;
    },
    enter() {
      if (live || failed) return; live = true; box.dataset.live = "1"; if (box.clientHeight < 480) box.dataset.short = "1"; rim.remove(); if (gfx) gfx.canvas.style.transform = "";
      if (still || !gfx) return; gfx.hold(false);
      // the capsule went off in the middle of it: the place answers once
      const b = box.getBoundingClientRect(); emitFx({ type: "impact", x: b.left + b.width / 2, y: b.top + b.height * 0.46, strength: 14 });
      throwAt = window.setTimeout(() => dice?.roll(), 450);
    },
    dispose() { gone = true; window.clearTimeout(throwAt); dice?.dispose(); dice = null; if (gfx) gfx.canvas.style.transform = ""; gfx?.dispose(); gfx = null; box.remove(); rim.remove(); },
  };
}
