import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { DiceArea } from "../DiceArea";
import { BoardFx, SynergyFx } from "../play/BoardFx";
import { boardTheme } from "../play/Looks";
import { emitFx } from "../fx-bus";
import { announceScore } from "../score-fx";
import { isDiceBusy } from "../dice-motion";
import { BonusPreview } from "../bonus-moment";
import { itemById, lookAt } from "../economy/live/catalog";
import { crossSynergyOf, synergyOf } from "../economy/live/collections";
import { diceMaterial } from "../sound-packs";
import { bakeBoardFloorNow, boardFloorPending } from "../play/board-art/bake";
import { boardStillUrl } from "../play/board-stills";
import { nextBoardFailed, nextBoardWanted } from "../play/next-board-rollout";
import { diceFx } from "../dice3d/dice-fx";
import type { DiceLook } from "../dice3d/dice-look";
import { playSfx, unlockAudio, type Sfx, type SfxOptions, type Surface } from "../sound";
import { diceRenderer, motionLevel, useSettings, type DiceRenderer } from "../settings";
import { tr } from "../i18n/tm";

/**
 * FX-1 preview interface (for the shop / item detail, owner 02; same pieces as the match screen, owner 01).
 *
 * One self-contained stage: the real dice table (`DiceArea` → 3D table or the 2.5D fallback), the real
 * board layers (`BoardFx` Lv.2/Lv.3, `SynergyFx`), and the real yacht / large-straight moments
 * (`YachtFlash` / `StraightFlash` inside DiceArea). Nothing here is a copy: what the preview shows is what a
 * match shows for the same items and levels. It never equips, saves or scores anything, and it does not
 * touch game RNG: preview throws pick their own faces (only `moment()` asks for specific faces).
 *
 *   const ref = useRef<FxPreviewHandle>(null);
 *   <FxPreview ref={ref} dice="dice.lava" diceLevel={3} board="board.volcano" boardLevel={2} />
 *   ref.current?.roll();            // a real throw
 *   ref.current?.moment("yacht");   // a throw that lands as a yacht → the match's yacht moment
 *   ref.current?.playSound("land"); // one sound of the current dice/board, through the live mix
 *
 * Settings are respected exactly as in a match: mute / effects volume, 효과 줄이기, 동작 줄이기,
 * 효과 품질 (adaptive tier), and the 3D / 2.5D choice. `renderer` can force "2.5d" for a comparison.
 */
export type FxMoment = "yacht" | "straight" | "small" | "full" | "bonus" | "win";
export type FxPreviewSound = "throw" | "impact" | "clack" | "roll" | "land" | "accent" | "board" | FxMoment;
/** Combinations whose record celebration the preview can replay (SHOP-PREVIEW-NEXT-1 adds small / full). */
export type FxScoreCategory = "small" | "full" | "large" | "yacht";
export type FxPreviewHandle = {
  /** A real throw of the dice that are not held (random faces). */
  roll: () => void;
  /** Special moment: yacht / large straight land from a real throw; win fires the board and sound. */
  moment: (kind: FxMoment) => void;
  /** Play one sound of the current combination (same voices, buses and limiter as a match). */
  playSound: (kind: FxPreviewSound) => void;
  /** Release every held die and return to a fresh first throw. */
  reset: () => void;
  /** Play the entrance show again from the start: every die (held ones too) is thrown anew. */
  replay: () => void;
  /**
   * The score celebration of a combination on the dice as they lie now (no throw): the dice spring up
   * as when the score is recorded in a match, and the board reacts (large straight / yacht).
   */
  scoreFx: (category: FxScoreCategory) => void;
};
export type FxPreviewProps = {
  dice?: string | null;
  diceLevel?: number;
  board?: string | null;
  boardLevel?: number;
  /** Throw once on open and when the dice / board / levels change (default true; never with reduced motion). */
  autoRoll?: boolean;
  renderer?: DiceRenderer;
  sound?: boolean;
  className?: string;
  label?: string;
  /** The admin lab compares against the Canvas2D board scene: never use the WebGL2 board here. */
  legacyBoard?: boolean;
  /** Admin lab only: a dice look that is not in the catalogue yet (prototype dice); replaces the look of `dice`. */
  diceLook?: DiceLook | null;
  onRolled?: (values: number[]) => void;
  ref?: Ref<FxPreviewHandle>;
};

const randomFaces = () => Array.from({ length: 5 }, () => 1 + Math.floor(Math.random() * 6));
const MOMENT_FACES: Record<Exclude<FxMoment, "win" | "bonus">, () => number[]> = {
  // FX-2: the full house moment plays when the dice land on it, as in a match (ComboMoments in DiceArea)
  full: () => {
    const triple = 1 + Math.floor(Math.random() * 6);
    const pair = 1 + ((triple + Math.floor(Math.random() * 5)) % 6);
    return [triple, pair, triple, pair, triple].sort(() => Math.random() - 0.5);
  },
  yacht: () => Array(5).fill(1 + Math.floor(Math.random() * 6)),
  // SHOP-PREVIEW-NEXT-1: four in a row + one stray face (never five in a row), shuffled
  small: () => {
    const start = 1 + Math.floor(Math.random() * 3);
    const run = [0, 1, 2, 3].map((i) => start + i);
    const stray = Math.random() < 0.5 ? run[0] : run[3];
    return [...run, stray].sort(() => Math.random() - 0.5);
  },
  straight: () => {
    const start = Math.random() < 0.5 ? 1 : 2;
    return [0, 1, 2, 3, 4].map((i) => start + i).sort(() => Math.random() - 0.5);
  },
};

/** Clamp a level to what the item supports (Lv.1 when the item has no upgrades). */
export const previewLevel = (id: string | null | undefined, level = 1) => Math.max(1, Math.min(level, itemById(id ?? undefined)?.maxLevel ?? 1));

export function FxPreview({ dice: diceId, diceLevel = 1, board: boardId, boardLevel = 1, autoRoll = true, renderer, sound = true, className = "", label = tr("미리보기 보드"), legacyBoard = false, diceLook, onRolled, ref }: FxPreviewProps) {
  const settings = useSettings();
  const host = useRef<HTMLElement | null>(null);
  const [dice, setDice] = useState(() => randomFaces().map((value, id) => ({ id, value, held: false })));
  const [rolls, setRolls] = useState(0);
  const [rollEvent, setRollEvent] = useState(0);
  const diceItem = diceId ? itemById(diceId) : undefined;
  const boardItem = boardId ? itemById(boardId) : undefined;
  const dLv = previewLevel(diceId, diceLevel);
  const bLv = previewLevel(boardId, boardLevel);
  const look = diceLook ?? (diceItem ? lookAt(diceItem, dLv).dice ?? null : null);
  const material = diceMaterial(diceId ?? undefined, look ?? undefined);
  const theme = boardTheme(boardItem, bLv, motionLevel(settings) === "full");
  const synergy = synergyOf(diceId ?? undefined, boardId ?? undefined) ?? crossSynergyOf(diceId ?? undefined, boardId ?? undefined);

  // ART-NEXT-GENERATION-1 §6: until the board's current still art is baked the tray shows a plain neutral colour (never an older gradient);
  // the bake starts at once (not at the next idle slot) and the art fades in; the live layer then moves the same picture.
  const [artPending, setArtPending] = useState(() => boardFloorPending(boardId));
  useEffect(() => {
    if (!boardFloorPending(boardId)) { setArtPending(false); return; }
    let live = true;
    setArtPending(true);
    void bakeBoardFloorNow(boardId).finally(() => live && setArtPending(false));
    return () => { live = false; };
  }, [boardId]);

  // The first frame of a redrawn board is its build-time still (the same picture the WebGL2 scene then moves), not the older CSS board. Only where the WebGL2
  // scene will really run (a software renderer or a failed board keeps its Canvas2D scene, which paints its own base).
  const [still, setStill] = useState<string | null>(null);
  useEffect(() => {
    setStill(null);
    if (legacyBoard || !boardId || !nextBoardWanted(boardId) || nextBoardFailed(boardId)) return;
    let live = true;
    void Promise.all([boardStillUrl(boardId), import("../play/next-board-mount").then((m) => m.nextBoardUnusable()).catch(() => "unavailable")]).then(([url, why]) => {
      if (live && url && !why) setStill(url);
    });
    return () => { live = false; };
  }, [boardId, legacyBoard]);

  const [bonusReplay, setBonusReplay] = useState(0);
  const throwWith = (faces?: number[], fresh = false) => {
    unlockAudio();
    setDice((prev) => {
      const next = faces ?? randomFaces();
      return prev.map((d, i) => (d.held && !faces && !fresh ? d : { ...d, value: next[i], held: false }));
    });
    setRolls((r) => (fresh || r >= 3 ? 1 : r + 1));
    setRollEvent((n) => n + 1);
  };
  const handle: FxPreviewHandle = {
    roll: () => throwWith(),
    moment: (kind) => {
      if (kind === "win") {
        unlockAudio();
        emitFx({ type: "win" });
        if (sound) playSfx("win");
        return;
      }
      if (kind === "bonus") {
        unlockAudio();
        setBonusReplay((n) => n + 1);
        return;
      }
      throwWith(MOMENT_FACES[kind](), true); // a fresh first throw: every press plays the moment again
    },
    playSound: (kind) => {
      unlockAudio();
      if (!sound) return;
      const surface = (host.current?.dataset.surface || undefined) as Surface | undefined;
      const land = look?.fxLevel === 3 ? diceFx(look.fx)?.sound ?? null : null;
      const map: Record<FxPreviewSound, [Sfx, SfxOptions] | null> = {
        throw: ["throw", { material }],
        impact: ["impact", { material, surface, intensity: 1 }],
        clack: ["clack", { material, intensity: 0.8 }],
        roll: ["roll", { material, surface, intensity: 0.8 }],
        land: ["settle", { material, surface, intensity: 0.5 }],
        accent: land ? ["diceFx", { land }] : null,
        board: ["boardFx", { land: "chime" }],
        yacht: ["yachtHit", {}],
        straight: ["straightHit", {}],
        small: ["smallHit", {}],
        full: ["fullHit", {}],
        bonus: ["bonusHit", {}],
        win: ["win", {}],
      };
      const entry = map[kind];
      if (entry) playSfx(entry[0], entry[1]);
    },
    scoreFx: (category) => {
      unlockAudio();
      const v = 1 + Math.floor(Math.random() * 6);
      const pair = 1 + ((v + Math.floor(Math.random() * 5)) % 6);
      const faces = category === "large" ? [1, 2, 3, 4, 5] : category === "small" ? MOMENT_FACES.small() : category === "full" ? [v, v, v, pair, pair] : Array(5).fill(v);
      const example = faces.map((value, id) => ({ id, value, held: false }));
      setDice(example);
      setRolls(1);
      announceScore(example, category);
      emitFx({ type: category === "large" ? "straight" : category });
    },
    reset: () => {
      setDice((prev) => prev.map((d) => ({ ...d, held: false })));
      setRolls(0);
    },
    replay: () => throwWith(undefined, true),
  };
  useImperativeHandle(ref, () => handle);
  useEffect(() => {
    if (rollEvent) onRolled?.(dice.map((d) => d.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollEvent]);

  // Entrance show: once the table can actually throw (the 3D table may still be loading), the stage throws
  // once by itself. A new die or board remounts the table, so it gets its own entrance. Changing only a
  // level throws again at once so levels can be compared directly. Never with reduced motion.
  const auto = () => autoRoll && motionLevel() === "full";
  const latest = useRef({ auto, throwWith });
  latest.current = { auto, throwWith };
  const tableKey = (diceId ?? "") + "|" + (boardId ?? "");
  const entrance = useRef<string | null>(tableKey);
  const seenKey = useRef(tableKey);
  if (seenKey.current !== tableKey) {
    seenKey.current = tableKey;
    entrance.current = tableKey;
  }
  const onTableReady = useCallback(() => {
    if (entrance.current === null) return;
    entrance.current = null;
    if (latest.current.auto()) latest.current.throwWith(undefined, true);
  }, []);
  const firstLevel = useRef(true);
  useEffect(() => {
    if (firstLevel.current) {
      firstLevel.current = false;
      return;
    }
    if (entrance.current === null && auto()) throwWith(undefined, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dLv, bLv]);

  const state = { dice, order: [0, 1, 2, 3, 4], rolls: Math.max(1, rolls) };
  return (
    <section ref={host} className={"game-board throw-tray stage-board fx-preview " + className + theme.className + (still ? " has-board-still" : "")} style={still ? { ...theme.style, ["--board-still" as string]: `url("${still}")` } : theme.style} aria-label={label} data-fx-preview="" data-art-pending={artPending ? "" : undefined} data-dice={diceId ?? ""} data-board={boardId ?? ""}>
      <DiceArea key={tableKey} state={state} onRendererReady={onTableReady} forceRenderer={renderer ?? diceRenderer(settings)} colors={look} material={material} soundEnabled={sound} interactive animate rollEvent={rollEvent} onToggle={(id) => setDice((prev) => prev.map((d) => (d.id === id ? { ...d, held: !d.held } : d)))} />
      {boardItem && <BoardFx itemId={boardItem.id} level={bLv} host={host} sound={sound} legacy={legacyBoard} />}
      <BonusPreview replay={bonusReplay} sound={sound} />
      {synergy && diceItem && boardItem && <SynergyFx dice={diceItem.id} board={boardItem.id} level={Math.min(dLv, bLv)} host={host} sound={sound} />}
    </section>
  );
}
