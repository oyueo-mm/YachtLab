import { useEffect, useRef, useState } from "react";
import { FxCanvas } from "../dice3d/fx-canvas";
import { boardFx, type BoardFxProfile, type BoardReaction } from "../board-fx";
import { onFx, type FxEvent } from "../fx-bus";
import { fxBudget, useSettings } from "../settings";
import { playSfx } from "../sound";
import { rectCache } from "./rect-cache";
import { ICE_CRACK_MIN } from "./ice-crack";
import { attachToTray } from "./tray-attach";
import { createScene, SCENE_IDS, strengthOf, type Scene } from "./board-scene";
import { hasCreatures } from "./creature-scene";
import { isArtBoard } from "./board-art/index";
import { hasNextScene } from "./board-scene-def";
import { attachFallbackFloor, fallbackFloorUrl, fallbackHidesScene } from "./board-fallback-floor";
import { addFxLoad, fxTierParams, onFxTier } from "../fx-quality";
import { TrayCanvas, type TrayPainter } from "./tray-canvas";
import { hasCelestialOverlay, mountCelestialOverlay } from "./celestial-overlay";
import { clearNextBoardFailure, isTransientBoardFailure, markNextBoardFailed, nextBoardFailed, nextBoardWanted } from "./next-board-rollout";

/**
 * Living board layer (A1, 2026-11-27). ONE canvas inside the tray surface, under the dice canvas and
 * the dice buttons, so it can never hide a pip: the board's scene (src/play/board-scene.ts — Lv.2
 * environment, Lv.3 reactions at the real collision point and strength) plus the shared particles of
 * the big moments (BOARD_FX grand / win / hold) drawn into the same context.
 *
 * Cost control: ~30 fps while only the environment moves (25 fps on reduced budgets), full rate only
 * while a reaction runs; stopped (no rAF) when the tab is hidden or the board is off screen; canvas
 * resolution ≤ 1.25 × CSS px (soft, low-contrast art does not need device pixels); not mounted at all
 * for reduced motion (budget 0) or Lv.1.
 */
/** Runs `fn` after the next paint (rAF → task), so the work does not delay the frame that shows the screen. */
const afterPaint = (fn: () => void) => requestAnimationFrame(() => setTimeout(fn, 0));

export default function BoardFxLayer({ itemId, level, host, sound = true, legacy = false }: { itemId?: string | null; level: number; host: React.RefObject<HTMLElement | null>; sound?: boolean; legacy?: boolean }) {
  const settings = useSettings();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  // ENGINE-NEXT-3: boards rebuilt on the WebGL2 base (src/play/nextgfx) replace the Canvas2D scene of this layer; the Canvas2D scene is
  // the fallback (no WebGL2, software renderer, shader error, lost context) and keeps the shared particles, rings and sounds either way.
  const [, retry] = useState(0);
  // OWNER-FEEDBACK-1216 §3: a context the browser took away (too many contexts, a rotation, a visit to another app) is not the device's limit: the layer
  // tries the WebGL2 scene again, twice, instead of leaving the board on the static fallback for the rest of the session.
  const retries = useRef(0);
  const retryTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(retryTimer.current), []);
  const next = !legacy && nextBoardWanted(itemId) && !nextBoardFailed(itemId);
  // ART-RESET-1: a board with a WebGL2 scene shows that scene from Lv.1 (still), like the redrawn art boards; the level only adds movement and reactions.
  const art = isArtBoard(itemId) || hasCreatures(itemId ?? "") || (next && hasNextScene(itemId));
  const profile = level >= 2 || art ? boardFx(itemId) : null;
  const budget = profile ? fxBudget(settings) : 0;
  // no motion budget: a board with a base scene shows its Lv.1 still life
  const shown = Math.min(3, budget <= 0 ? 1 : level);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const live = useRef<{ setLevel(l: number): void } | null>(null);
  // the Canvas2D scene (fallback) is built for one level; the WebGL2 scene and its Canvas2D particle layer follow level changes in place
  const buildLevel = next ? 0 : shown;
  useEffect(() => {
    const section = host.current;
    if (!profile || !itemId || !section || (budget <= 0 && !art)) return;
    section.dataset.boardFx = `lv${shownRef.current}`;
    const detach = attachToTray(section, (tray) => {
      if (!next) {
        const canvas2d = (scene: boolean) => new BoardLayer(tray, itemId, profile, shownRef.current, Math.max(budget, 0.5), () => soundRef.current, scene);
        // the still of the new picture carries the scenery; without one, the Canvas2D scene stands on its own floor as before
        if (!legacy && fallbackHidesScene(itemId)) {
          let layer = canvas2d(false), left = false;
          void fallbackFloorUrl(itemId, "tall").then((url) => { if (left || url) return; layer.dispose(); layer = canvas2d(true); });
          return { dispose() { left = true; layer.dispose(); } };
        }
        const own = canvas2d(true);
        // CELESTIAL-INFERNAL-3: heaven and hell keep their living parts on the Canvas2D path too (over the build-time still floor, D-1430)
        if (legacy || shownRef.current < 2 || !hasCelestialOverlay(itemId)) return own;
        let gone = false;
        let overlay: { dispose(): void } | null = null;
        void mountCelestialOverlay(tray, itemId, shownRef.current).then((o) => { if (gone) o?.dispose(); else overlay = o; }, () => undefined);
        return { dispose() { gone = true; overlay?.dispose(); own.dispose(); } };
      }
      // WebGL2 board: decide first (is it usable here?), so a device that cannot run it never flashes an empty tray before the Canvas2D scene
      let layer: BoardLayer | null = null;
      let gl: { dispose(): void; setLevel(l: number): void } | null = null;
      let dead = false;
      const fail = (why: string) => {
        if (dead) return;
        markNextBoardFailed(itemId, why);
        section.dataset.boardGl = "fallback";
        section.dataset.boardGlWhy = why.slice(0, 80);
        if (isTransientBoardFailure(why) && retries.current < 2) {
          retries.current++;
          window.clearTimeout(retryTimer.current);
          // the Canvas2D scene covers the wait; after a moment the failure is cleared and the effect builds the WebGL2 scene again
          retryTimer.current = window.setTimeout(() => { clearNextBoardFailure(itemId); retry((n) => n + 1); }, 1500 * retries.current);
        }
        retry((n) => n + 1);
      };
      import("./next-board-mount").then((m) => {
        if (dead) return;
        try {
          const why = m.nextBoardUnusable();
          if (why) return fail(why);
          // the Canvas2D layer keeps the shared particles, rings and sounds of the big moments, without its own scene; the GL canvas sits under it
          layer = new BoardLayer(tray, itemId, profile, shownRef.current, Math.max(budget, 0.5), () => soundRef.current, false);
          live.current = { setLevel: (l) => { layer?.setLevel(l); gl?.setLevel(l); } };
          // the UI paints first: the context takeover and the scene setup start after the frame that shows the screen, not inside it
          afterPaint(() => {
            if (dead) return;
            try {
              gl = m.mountNextBoard(tray, itemId, shownRef.current, fail);
              if (!gl) fail("no-scene");
              else {
                gl.setLevel(shownRef.current);
                section.dataset.boardGl = "live";
                retries.current = 0;
                delete section.dataset.boardGlWhy;
              }
            } catch (e) {
              fail(e instanceof Error ? e.message : String(e));
            }
          });
        } catch (e) {
          fail(e instanceof Error ? e.message : String(e));
        }
      }, (e) => fail(String(e)));
      return { dispose() { dead = true; live.current = null; gl?.dispose(); layer?.dispose(); } };
    });
    return () => {
      detach();
      live.current = null;
      delete section.dataset.boardFx;
      delete section.dataset.boardGl;
      delete section.dataset.boardGlWhy;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, buildLevel, budget <= 0, host, profile, next]);
  // D-1430: while the WebGL2 scene is not in use (no WebGL2, software renderer, failure, "off"), a board that has one keeps its base artwork: the floor is the
  // build-time still of that scene, not the older Canvas2D floor. Only effects are simplified.
  const fallbackFloor = !legacy && !next && hasNextScene(itemId);
  useEffect(() => {
    const section = host.current;
    if (!fallbackFloor || !itemId || !section) return;
    return attachFallbackFloor(section, itemId);
  }, [fallbackFloor, itemId, host]);
  // a level change keeps the scene and the renderer (no teardown, no flash): only the level in force moves
  useEffect(() => {
    const section = host.current;
    if (section && live.current) section.dataset.boardFx = `lv${shown}`;
    live.current?.setLevel(shown);
  }, [shown, host]);
  return null;
}

export class BoardLayer implements TrayPainter {
  /** The scene is a living environment: it draws every frame (at the environment rate when nothing reacts). */
  readonly ambient: boolean;
  private fx: FxCanvas;
  private scene: Scene | null;
  private off: () => void;
  private w = 1;
  private h = 1;
  private rect: ReturnType<typeof rectCache>;
  private lease: ReturnType<typeof TrayCanvas.acquire>;
  private host: TrayCanvas;

  private offLoad: () => void;
  private sceneOn: boolean;

  constructor(private tray: HTMLElement, private itemId: string, private p: BoardFxProfile, private level: number, private budget: number, private soundOn: () => boolean, withScene = true) {
    this.sceneOn = withScene;
    // a board without a Canvas2D scene of its own (heaven, hell: their living layer is celestial-overlay.ts) has nothing to draw every frame
    this.ambient = withScene && ((level >= 2 && SCENE_IDS.includes(itemId)) || hasCreatures(itemId));
    this.rect = rectCache(tray);
    this.fx = new FxCanvas(null);
    this.fx.budget = budget;
    this.scene = withScene ? createScene(itemId, budget) : null;
    if (this.scene) {
      this.scene.level = level;
      // scenes that show "the bed is stirred" with a CSS layer flip this flag on the tray for a moment
      this.scene.onStir = () => this.stir();
    }
    this.lease = TrayCanvas.acquire(tray, this, 0, { className: "board-fx-ambient", budget });
    this.host = this.lease.host;
    this.host.canvas.dataset.level = String(level);
    const offFx = onFx((e) => this.react(e));
    // adaptive quality: particles and halos follow the tier (changes come at a throw start); the canvas
    // resolution is the host's
    const offTier = onFxTier(() => this.applyTier());
    this.offLoad = addFxLoad(level >= 3 ? 2 : 1);
    this.off = () => (offFx(), offTier(), this.offLoad());
    this.applyTier();
    this.host.wake();
  }

  /** Level change in place (the GL scene keeps running; the shared particles and reactions follow the new level). */
  setLevel(level: number) {
    if (level === this.level) return;
    this.level = level;
    this.host.canvas.dataset.level = String(level);
    if (this.scene) this.scene.level = level;
    this.offLoad();
    this.offLoad = addFxLoad(level >= 3 ? 2 : 1);
    this.host.wake();
  }

  private stirTimer = 0;
  private stir() {
    this.tray.dataset.stir = "1";
    window.clearTimeout(this.stirTimer);
    this.stirTimer = window.setTimeout(() => delete this.tray.dataset.stir, 1250);
  }

  private applyTier() {
    const q = fxTierParams();
    this.fx.budget = this.budget * q.particles;
    this.fx.glow = q.glow;
    if (this.scene) this.scene.quality = q;
  }

  layout(w: number, h: number) {
    this.rect?.reset();
    this.w = w;
    this.h = h;
    this.fx.layout(w, h);
    // art boards that bake a strip into the CSS floor (volcano river) size it with the scene's scale
    this.tray.style.setProperty("--art-k", String(Math.max(0.5, Math.min(w / 640, h / 400))));
    this.scene?.layout(w, h);
  }

  private local(e: FxEvent) {
    const r = this.rect.get();
    if (e.x === undefined || e.y === undefined) return { x: this.w / 2, y: this.h / 2 };
    return { x: e.x - r.left, y: e.y - r.top };
  }

  private play(reaction: BoardReaction | undefined, x: number, y: number, withSound = true) {
    if (!reaction) return;
    reaction.burst?.forEach((b) => this.fx.emit(b, x, y));
    reaction.ring?.forEach((r) => this.fx.ring(r, x, y));
    reaction.lines?.forEach((l) => this.fx.line(l, x, y));
    if (withSound && reaction.sound && this.soundOn()) playSfx("boardFx", { land: reaction.sound, intensity: 0.6 });
  }

  private react(e: FxEvent) {
    if (this.level < 2) return;
    if (e.type === "roll") this.host.hold();
    // Lv.2 listens only to its own clock — except a scene that lets the dice stir its environment
    // (volcano: rolls and collisions heat the lava, no Lv.3 reactions); trails are for the synergy layer.
    if (e.type === "trail" || !this.host.isVisible || document.hidden) return;
    if (this.level < 3) {
      if (!this.scene?.lv2Hits || (e.type !== "roll" && e.type !== "impact" && e.type !== "land")) return;
      if (e.type === "roll") this.scene.roll?.();
      else {
        const { x, y } = this.local(e);
        if (x >= -10 && y >= -10 && x <= this.w + 10 && y <= this.h + 10) this.scene.hit(x, y, strengthOf(e.strength) * 0.8, e.type);
      }
      this.host.wake();
      return;
    }
    const { x, y } = this.local(e);
    const inside = x >= -10 && y >= -10 && x <= this.w + 10 && y <= this.h + 10;
    switch (e.type) {
      case "roll":
        this.scene?.roll?.();
        break;
      case "impact":
        if (inside) {
          this.scene?.hit(x, y, strengthOf(e.strength), "impact");
          // ice: the crack's sound runs on the same plan as the picture (Canvas2D scene and WebGL2 scene both use strengthOf of the same hit)
          if (this.itemId === "board.ice" && strengthOf(e.strength) > ICE_CRACK_MIN && this.soundOn()) playSfx("iceCrack", { intensity: strengthOf(e.strength) / 1.3 });
        }
        break;
      case "land": {
        if (!inside) return;
        this.scene?.hit(x, y, Math.max(0.55, strengthOf(e.strength)), "land");
        // a quiet board: its accent sound once per throw at most
        const s = this.p.react.land?.sound;
        if (s && this.soundOn() && !this.landSounded()) playSfx("boardFx", { land: s, intensity: 0.6 });
        break;
      }
      case "hold":
        if (this.scene?.hold && e.x !== undefined) this.scene.hold(this.local(e).x, this.local(e).y);
        this.play(this.p.react.hold, this.w / 2, this.h - 8);
        break;
      case "release":
        break;
      case "bonus": {
        this.scene?.big?.("bonus");
        const g = this.p.react.bonus ?? this.p.react.grand;
        setTimeout(() => this.play(g, this.w / 2, this.h * 0.2), 600);
        break;
      }
      case "full": {
        // Lighter than the straight / yacht moment: the board's grand reaction at a third of its particles.
        this.scene?.big?.("full");
        const g = this.p.react.full ?? this.p.react.grand;
        this.play(this.p.react.full ? g : { ...g, burst: g.burst?.map((b) => ({ ...b, n: Math.max(2, Math.round(b.n / 3)) })), ring: g.ring?.slice(0, 1), sound: undefined }, this.w / 2, this.h / 2);
        break;
      }
      case "small":
        // the lightest combo (FX-2): the board's own short sweep only, no grand particles or sound
        this.scene?.big?.("small");
        break;
      case "straight":
      case "yacht":
        this.scene?.big?.(e.type);
        this.play(this.p.react.grand, this.w / 2, this.h / 2);
        break;
      case "win": {
        this.scene?.big?.("win");
        const react = this.p.react.win;
        this.play(react, this.w / 2, this.h / 2);
        setTimeout(() => this.play(react, this.w * 0.25, this.h * 0.4, false), 250);
        setTimeout(() => this.play(react, this.w * 0.75, this.h * 0.4, false), 450);
      }
    }
    this.host.wake();
  }
  private lastLandSound = 0;
  private landSounded() {
    const now = performance.now();
    if (now - this.lastLandSound < 600) return true;
    this.lastLandSound = now;
    return false;
  }

  get envMs() {
    return this.scene?.envMs ?? 0;
  }

  busy() {
    return ((this.scene?.busy() ?? false) && !this.scene?.calmReactions) || this.fx.busy;
  }

  paint(g: CanvasRenderingContext2D, now: number, dt: number, t: number) {
    if (this.scene) {
      this.scene.clock = performance.now();
      this.scene.ambient(g, t, dt);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    if (this.fx.busy) this.fx.drawInto(g, now);
  }

  dispose() {
    window.clearTimeout(this.stirTimer);
    delete this.tray.dataset.stir;
    this.tray.style.removeProperty("--art-k");
    this.off();
    this.rect.dispose();
    this.fx.dispose();
    this.lease.release();
  }
}
