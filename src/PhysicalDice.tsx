import type { DiceMaterial } from "./sound-packs";
import { fxBudget, useSettings } from "./settings";
import type { DiceLook } from "./dice3d/face-paint";
import { Tooltip } from "./ui/Tooltip";
import { boardLightOf } from "./dice3d/board-light";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { arrayMove } from "@dnd-kit/sortable";
import type { Game } from "./engine";
import { beginDiceMotion, isDiceBusy, takeThrowDirection } from "./dice-motion";
import { createThrowHitGate, playSfx } from "./sound";
import { surfaceAt } from "./play/surface";
import { emitFx } from "./fx-bus";
import { getScoreFx, useScoreFx } from "./score-fx";
import type { DiceTableModule } from "./dice3d-loader";
import type { Launch, PreparedThrow, SimInput } from "./dice3d/physics";
import type { StageTone } from "./dice3d/table";
import { HAND_RELEASE_WAIT_MS, handClusterTargets, handReleaseLaunch, type HandSample } from "./dice3d/hand-throw";
import type { DebugRoll } from "./Dice";
import { scatterSpots } from "./dice3d/scatter";
import { hitLayout, hitSize } from "./dice3d/hit";
import { tr } from "./i18n/tm";

type Pose = { x: number; y: number; z: number; quat: [number, number, number, number] };
type Table = InstanceType<DiceTableModule["DiceTable"]>;
/** Height of the hold shelf below the tray, in die edges. */
const HOLD_UNITS = 1.45;
/** The invisible tap target of a die is never smaller than this (px): on the smallest trays the drawn die is 22 px (below WCAG 2.5.8's 24 px); the target is transparent, so the picture does not change. */
/** Smallest tray depth (die edges) that still gives the physics room to roll. */
const MIN_TRAY = 4.3;
const MOVE_MS = 260;
/** Delay between a throw's start and the preparation of the next one (worker answer lands mid-flight). */
const LOOKAHEAD_MS = 150;

type DebugWindow = Window & {
  __yachtlabDice?: { last: DebugRoll; history: DebugRoll[]; table?: () => unknown; renderNow?: () => void; bounds?: () => { W: number; trayH: number } | null; prep?: () => { ready: number; pending: number; scheduled: boolean } };
};
const record = (info: DebugRoll) => {
  const w = window as DebugWindow;
  w.__yachtlabDice ??= { last: info, history: [] };
  w.__yachtlabDice.last = info;
  w.__yachtlabDice.history.push(info);
  if (w.__yachtlabDice.history.length > 50) w.__yachtlabDice.history.shift();
};

/** Resting dice are valid anywhere the physics can leave them: the centre at least half an edge from a wall. */
const REST_EDGE = 0.5 - 1e-3;
const insideTray = (p: { x: number; z: number }, d: { W: number; trayH: number }) => p.x >= REST_EDGE && p.x <= d.W - REST_EDGE && p.z >= REST_EDGE && p.z <= d.trayH - REST_EDGE;

/**
 * 3D dice that stay where they land.
 *  - Tray: dice are thrown with real rigid-body physics and keep their final position and rotation.
 *  - Hold shelf: tapping a die moves it to its own slot below the tray; tapping it there puts it back.
 *    Held dice are not thrown again. The engine's `held` flags are the single source of truth.
 *  - The roll button lives outside this component, so the 3D canvas never covers it.
 * Values always come from the engine; the throw is pre-simulated to land on them (see dice3d/physics.ts).
 */
export function PhysicalDice({
  module: mod,
  quality,
  state,
  holdOrder = [],
  adaptive = false,
  interactive,
  focusDie,
  rollEvent,
  onToggle,
  onOrder,
  onShiftHold,
  onFailure,
  onReady,
  colors = null,
  upcoming,
  material = "plastic",
  soundEnabled = true,
  rateAt,
  hand = null,
  stage = null,
  noShelf = false,
  scatter,
}: {
  /**
   * GACHA-FUN-3 (draw stage): the light of the stage and the dice that made the hand. `lit` dice get a ring and the
   * others are dimmed; `tone` tints the table lights. Look only (no pose / face / physics change).
   */
  stage?: { tone?: StageTone | null; lit?: readonly number[] | null } | null;
  /** The draw's table has no hold shelf: the tray takes the whole height. */
  noShelf?: boolean;
  /** Mounted mid-turn: lay the dice where a settled throw would leave them (seeded, no overlap) instead of in a tidy row. Positions and turns only. */
  scatter?: number;
  /**
   * GACHA-FUN-2: the player throws these dice by hand (grab, move, release). While set, the dice wait in a pile and
   * follow the pointer; the release becomes the physics' launch. `onThrow` fires once the throw is prepared; the
   * caller then bumps `rollEvent` like for any other throw. Absent: the usual throw from where the dice lie.
   */
  hand?: { label: string; onReady?: () => void; onThrow: () => void } | null;
  /** Optional playback speed over a throw (0..1 of its frames → multiplier). Timing only: same frames. */
  rateAt?: (progress: number) => number;
  material?: DiceMaterial;
  soundEnabled?: boolean;
  /** Dice theme (online: the current turn's player). */
  colors?: DiceLook | null;
  /** The dice of the players after this one, prepared ahead of their turns (null: the plain dice). */
  upcoming?: readonly (DiceLook | null)[];
  module: DiceTableModule;
  quality: "3d" | "3d-high";
  state: Pick<Game, "dice" | "order" | "rolls">;
  /** Held dice in selection order: shelf slot i holds holdOrder[i] (first selected = leftmost). */
  holdOrder?: readonly number[];
  /** Alt + arrow on a held die (absent when the order is decided elsewhere, e.g. online). */
  onShiftHold?: (id: number, step: -1 | 1) => void;
  /** "자동" quality: lower the canvas resolution after repeatedly slow throws. */
  adaptive?: boolean;
  interactive: boolean;
  focusDie?: number;
  rollEvent: number;
  onToggle?: (id: number) => void;
  onOrder?: (ids: number[]) => void;
  onFailure: () => void;
  onReady?: () => void;
}) {
  const HOLD = noShelf ? 0 : HOLD_UNITS;
  const sound = soundEnabled ? playSfx : () => {};
  const root = useRef<HTMLDivElement>(null);
  const table = useRef<Table | null>(null);
  const tray = useRef(new Map<number, Pose>());
  const parked = useRef(new Map<number, Pose>());
  const [dims, setDims] = useState<{ w: number; h: number; size: number; W: number; trayH: number } | null>(null);
  const [flying, setFlyingState] = useState<ReadonlySet<number>>(new Set());
  /** Dice of the throw in flight right now (diagnostics read it between renders). */
  const flyingNow = useRef<ReadonlySet<number>>(new Set());
  const setFlying = (ids: ReadonlySet<number>) => {
    flyingNow.current = ids;
    setFlyingState(ids);
  };
  const [, setTick] = useState(0);
  const refresh = () => setTick((n) => n + 1);
  const handledRoll = useRef(rollEvent);
  const prevHeld = useRef(new Map(state.dice.map((d) => [d.id, d.held])));
  const prevOrder = useRef(holdOrder.join());
  const stateRef = useRef(state);
  stateRef.current = state;
  const holdRef = useRef(holdOrder);
  holdRef.current = holdOrder;
  const hitEls = useRef(new Map<number, HTMLElement>());
  const drawnPose = useRef(new Map<number, { x: number; z: number }>());
  const dimsRef = useRef<typeof dims>(null);
  dimsRef.current = dims;
  const handledFx = useRef(0);
  const activeFx = useRef<{ key: number; abort: () => void } | null>(null);
  /** The throw being drawn (if any): `finish` lands it at once on its final faces. */
  const throwRef = useRef<{ finish: () => void; reflow?: () => void } | null>(null);
  /** A throw replaced by the next roll before it came to rest (DICE-RECOVERY). */
  const unlanded = useRef<{ finish: () => void; reflow?: () => void } | null>(null);
  /** Counts throws started on this table: older turns' clears and callbacks compare against it. */
  const throwGen = useRef(0);
  const fxNow = useScoreFx();
  /** The release of a hand throw waiting to become the next throw (consumed by the roll effect). */
  const launchRef = useRef<{ launch: Record<number, Launch>; starts: Record<number, { x: number; z: number; quat: Pose["quat"] }>; direction: -1 | 1 } | null>(null);
  const handPointer = useRef<{ id: number; hist: HandSample[] } | null>(null);
  const handLive = useRef(false);

  // Size: dice scale with the board; the tray is at least ~4.7 die edges deep for clean physics.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth,
        h = el.clientHeight;
      // A short table (a phone with little room left under the score sheet) gets smaller dice, never none:
      // refusing to measure left the table unready and the roll button locked until the load timeout.
      // Dice keep a 34 px touch target whenever a tray of about 3 die edges fits; only a table shorter than
      // that (~150 px) shrinks them, down to 22 px.
      if (w < 120 || h < 72) return;
      const minSize = Math.min(34, Math.max(22, Math.floor(h / (3 + HOLD))));
      // Phones: the table is height-bound (~280 px under the score sheet), so a tray 3.9 die edges deep (instead of 4.3)
      // gives bigger dice; five dice still fit two rows deep.
      const minTray = w <= 520 ? 3.9 : MIN_TRAY;
      const size = Math.floor(Math.max(minSize, Math.min(112, w / 6.2, h / (minTray + HOLD))));
      setDims({ w, h, size, W: w / size, trayH: h / size - HOLD });
    };
    measure();
    // BOARD-SPACE-3: while the score sheet / board splitter is being dragged the table is measured at most every 70 ms (the canvas
    // is CSS-stretched in between, the table is laid out again at the end), so a drag does not re-lay-out the 3D table on every pointer event.
    let trailing = 0;
    let lastRun = 0;
    const throttled = () => {
      if (!document.documentElement.hasAttribute("data-bs-drag")) {
        window.clearTimeout(trailing);
        trailing = 0;
        lastRun = performance.now();
        return measure();
      }
      if (trailing) return;
      trailing = window.setTimeout(() => {
        trailing = 0;
        lastRun = performance.now();
        measure();
      }, Math.max(0, 70 - (performance.now() - lastRun)));
    };
    const ro = new ResizeObserver(throttled);
    ro.observe(el);
    return () => {
      window.clearTimeout(trailing);
      ro.disconnect();
    };
  }, []);

  const { reducedEffects } = useSettings();
  /** Set by the first layout: `onReady` is still to be told. */
  const announce = useRef(false);
  useEffect(() => {
    table.current?.setColors(colors && reducedEffects ? { ...colors, anim: undefined, trail: undefined, landing: undefined, fx: undefined, fxLevel: undefined } : colors, colors);
    // The table is ready once its dice have their look (bounded by the table): the first throw never starts with a stand-in.
    if (announce.current) {
      announce.current = false;
      table.current?.whenDressed(() => onReady?.());
    }
  }, [JSON.stringify(colors), reducedEffects, dims]);
  useEffect(() => {
    if (upcoming) table.current?.expect(upcoming as Parameters<Table["expect"]>[0]);
  }, [JSON.stringify(upcoming), dims]);

  useEffect(
    () => () => {
      table.current?.dispose();
      table.current = null;
    },
    [],
  );

  /** Shelf slot i (0 = leftmost). */
  const slotAt = (i: number) => {
    if (!dims) return { x: 0, z: 0 };
    const gap = Math.min(1.3, (dims.W - 0.4) / 5);
    return { x: dims.W / 2 + (i - 2) * gap, z: dims.trayH + HOLD / 2 };
  };
  /** A held die sits in the slot of its selection order. */
  const holdSlot = (id: number) => slotAt(Math.max(0, holdRef.current.indexOf(id)));
  const holdPose = (id: number, near?: Pose["quat"]): Pose => {
    const value = stateRef.current.dice.find((d) => d.id === id)!.value;
    const s = holdSlot(id);
    return { x: s.x, y: 0.5, z: s.z, quat: mod.uprightNear(value, near ?? mod.canonicalOrientation(value)) as Pose["quat"] };
  };
  /** Nearest floor spot near (x, z) that does not touch another resting die. */
  const freeSpot = (x: number, z: number, skip: number): { x: number; z: number } => {
    // the tray as it is now: a throw that lands after the screen changed size runs with older render values
    const dims = dimsRef.current;
    if (!dims) return { x, z };
    const others = [...tray.current.entries()].filter(([id]) => id !== skip).map(([, p]) => p);
    const ok = (px: number, pz: number) => px >= 0.65 && px <= dims.W - 0.65 && pz >= 0.65 && pz <= dims.trayH - 0.65 && others.every((o) => Math.hypot(o.x - px, o.z - pz) >= 1.15);
    if (ok(x, z)) return { x, z };
    for (let r = 0.4; r < 6; r += 0.3)
      for (let a = 0; a < 16; a++) {
        const px = x + Math.cos((a * Math.PI) / 8) * r,
          pz = z + Math.sin((a * Math.PI) / 8) * r;
        if (ok(px, pz)) return { x: px, z: pz };
      }
    return { x: Math.min(Math.max(x, 0.65), dims.W - 0.65), z: Math.min(Math.max(z, 0.65), dims.trayH - 0.65) };
  };
  const poses = () => {
    const map = new Map<number, Pose>();
    if (stateRef.current.rolls === 0) return map;
    for (const d of stateRef.current.dice) {
      const p = d.held ? holdPose(d.id, table.current?.pose(d.id)?.quat) : tray.current.get(d.id);
      if (p) map.set(d.id, p);
    }
    return map;
  };

  // Create / lay out the WebGL table.
  useLayoutEffect(() => {
    if (!dims || !root.current) return;
    const firstLayout = !table.current;
    if (!table.current) {
      try {
        table.current = new mod.DiceTable(root.current.querySelector<HTMLElement>(".dice-table-stage")!, quality, { adaptive });
      } catch {
        onFailure();
        return;
      }
      // Mounted mid-turn (lab / lobby): lay the current dice down neatly in the tray, or scattered like a settled throw.
      if (state.rolls > 0) {
        if (scatter !== undefined) {
          const free = state.dice.filter((d) => !d.held);
          const spots = scatterSpots(free.length, dims.W, dims.trayH, scatter);
          free.forEach((d, i) => tray.current.set(d.id, { x: spots[i].x, y: 0.5, z: spots[i].z, quat: mod.restingQuat(d.value, spots[i].yaw) as Pose["quat"] }));
        } else
          state.dice.forEach((d, i) => {
            if (d.held) return;
            const gap = Math.min(1.35, (dims.W - 1) / 5);
            tray.current.set(d.id, { x: dims.W / 2 + (state.order.indexOf(d.id) - 2) * gap, y: 0.5, z: dims.trayH / 2 + (i % 2 ? 0.25 : -0.25), quat: mod.uprightNear(d.value, mod.canonicalOrientation(d.value)) as Pose["quat"] });
          });
      }
    }
    // DICE-RECOVERY: a GPU context that does not come back (background tab, GPU reset) → 2.5D dice.
    table.current.onContextFailure = onFailure;
    // Hit targets follow what is drawn (also while a die slides), not just where it is going.
    table.current.onPose = (id, p) => {
      const d = dimsRef.current;
      if (!d) return;
      drawnPose.current.set(id, { x: p.x, z: p.z });
      // transform, not left/top: moving five buttons every frame must not dirty layout (A1.1)
      const hit = hitSize(d.size);
      const shown = [...hitEls.current].flatMap(([oid, el]) => { const at = drawnPose.current.get(oid); return at ? [{ el, at }] : []; });
      const spots = hitLayout(shown.map((s) => s.at), d.size, hit, d.w, d.h);
      shown.forEach(({ el }, i) => {
        const tf = `translate3d(${spots[i].x}px, ${spots[i].y}px, 0)`;
        if (el.style.transform !== tf) el.style.transform = tf;
      });
    };
    table.current.layout(dims.w, dims.h, dims.size);
    // A throw in flight was simulated for the previous tray: when the tray's size in die edges changed (the phone turned, a bar slid
    // away, the stage was resized) the dice would fly past the new edge and be pushed back inside when they stop. The remainder of the
    // throw is simulated again for the new tray, from where the dice are drawn now.
    throwRef.current?.reflow?.();
    for (const [id, p] of tray.current) {
      // DICE-STABILITY-2: a die that rests inside the tray stays exactly where it is; only one left past the
      // new edge (the tray shrank) is moved back in. Re-snapping every die to the 0.65 margin made dice
      // resting 0.5–0.65 from a wall jump whenever the table was measured again.
      if (insideTray(p, dims)) continue;
      tray.current.set(id, { ...p, ...freeSpot(Math.min(p.x, dims.W - 0.65), Math.min(p.z, dims.trayH - 0.65), id) });
    }
    table.current.setPoses(poses());
    if (firstLayout) announce.current = true;
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dims, quality]);

  // A new turn clears the tray — after the score effect, when the move was a scoring one.
  useEffect(() => {
    if (state.rolls !== 0) return;
    const t = table.current;
    // ADDENDUM-4 (P0): this clear belongs to the turn that just ended. It can run late — when the score
    // moment ends, or from this effect's cleanup once the next turn's first throw has already started
    // (layout effects run before passive cleanups). It must never touch a throw of a newer roll.
    const gen = throwGen.current;
    const clearAll = () => {
      if (throwGen.current !== gen) return;
      // a throw still in flight (no frames in a hidden tab) must not come back on the cleared table
      throwRef.current?.finish();
      unlanded.current = null;
      tray.current.clear();
      parked.current.clear();
      table.current?.setPoses(new Map());
      prevHeld.current = new Map(stateRef.current.dice.map((d) => [d.id, d.held]));
      refresh();
    };
    const fx = getScoreFx();
    const candidate = !!fx && fx.key !== handledFx.current && performance.now() - fx.at < 400 && fx.ids.length > 0 && !!t;
    if (candidate && fx && t) {
      // NEXT-2 §7: the record can arrive while its throw is still being drawn (server AI 0.7 s per step,
      // a fast player, a slow device) or after a throw this screen never drew (a batched view). The
      // celebration then lifts the record's dice on the record's faces: land the throw now, and turn any
      // die whose drawn top face is not the recorded one upright on the recorded face, where it lies.
      throwRef.current?.finish();
      if (dims) {
        const gap = Math.min(1.35, (dims.W - 1) / 5);
        const fixed = new Map<number, Pose>();
        let changed = false;
        stateRef.current.dice.forEach((d, i) => {
          const want = fx.values[d.id] ?? d.value;
          const p = t.pose(d.id);
          if (p && mod.topFace(p.quat).value === want) return void fixed.set(d.id, p);
          changed = true;
          const at = p ?? { x: dims.W / 2 + (i - 2) * gap, y: 0.5, z: dims.trayH / 2 + (i % 2 ? 0.25 : -0.25), quat: mod.canonicalOrientation(want) as Pose["quat"] };
          fixed.set(d.id, { x: at.x, y: 0.5, z: Math.min(at.z, dims.trayH - 0.65), quat: mod.uprightNear(want, at.quat) as Pose["quat"] });
        });
        if (changed) t.setPoses(fixed);
      }
    }
    const fresh = candidate && !!fx && !!t && fx.ids.every((id) => !!t.pose(id));
    if (!t || !fx || !fresh) {
      clearAll();
      return;
    }
    // Score effect: the dice that make the combination spring toward the camera. The roll button and
    // dice stay locked until it ends (the engine has already scored the move).
    handledFx.current = fx.key;
    const done = beginDiceMotion(fx.ms + 900);
    let fade = () => {};
    let stopped = false;
    const stop = t.celebrate({
      ids: fx.ids,
      ms: fx.ms,
      grand: fx.grand,
      compact: window.matchMedia("(max-width: 760px)").matches,
      onPeak: () => sound(fx.category === "large" ? "grand" : "combo", { pan: 0 }),
      onDone: () => {
        fade = t.fadeOut(170, () => {
          stopped = true; // ended by itself: a later cleanup has nothing left to abort
          clearAll();
          activeFx.current = null;
          done();
        });
      },
    });
    const abort = () => {
      if (stopped) return;
      stopped = true;
      stop();
      fade();
      clearAll();
      activeFx.current = null;
      done();
    };
    activeFx.current = { key: fx.key, abort };
    return abort;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.rolls]);

  // The effect is cancelled when the score event is cleared (rematch, leaving the game).
  useEffect(() => {
    if (activeFx.current && fxNow?.key !== activeFx.current.key) activeFx.current.abort();
  }, [fxNow]);

  /** Physics input for throwing every die that is not held, from where it is drawn now. */
  const throwInput = (direction: -1 | 1, seed: number, withLaunch = false, plan?: { all?: boolean; from?: ReadonlyMap<number, Pose> }) => {
    const t = table.current,
      d = dimsRef.current;
    if (!t || !d) return null;
    const moving = stateRef.current.dice.filter((x) => plan?.all || !x.held);
    const starts: Record<number, { x: number; z: number; quat: Pose["quat"] }> = {};
    const byHand = withLaunch ? launchRef.current : null;
    if (byHand) Object.assign(starts, byHand.starts);
    else for (const die of moving) {
      // Where the die is drawn right now (a slide that has not finished yet still counts).
      const p = plan?.from ? plan.from.get(die.id) : t.pose(die.id) ?? tray.current.get(die.id);
      if (p) starts[die.id] = { x: p.x, z: p.z, quat: p.quat };
    }
    return {
      width: d.W,
      height: d.trayH,
      direction: byHand?.direction ?? direction,
      seed,
      landing: "free" as const,
      // a hand throw waits for this at release: fewer retries (the engine's tip-over correction finishes any die left on an edge)
      maxAttempts: byHand ? 4 : 14,
      starts,
      ...(byHand ? { launch: byHand.launch } : {}),
      dice: moving.map((die) => ({ id: die.id, value: die.value, held: false, x: starts[die.id]?.x ?? d.W / 2, z: starts[die.id]?.z ?? d.trayH / 2 })),
    };
  };
  // While the dice are at rest, run the physics of the next throw ahead of time; the roll then only
  // applies the values the engine/server decided (no simulation delay between the tap and the throw).
  // A1.1: in a Web Worker as soon as the dice stop (fading particles no longer postpone it); the old
  // idle-time main-thread path remains for browsers without workers.
  // ENGINE-NEXT-2A: prepared throws are kept by key (a few at a time), so a late answer for older poses never
  // replaces a newer one and the throws that are known ahead of time can wait for their turn: the next throw of
  // the same dice (prepared while this one flies) and the first throw of a new turn (see `warmHome`).
  const preparedPool = useRef(new Map<string, PreparedThrow>());
  const pendingPrep = useRef(new Map<string, Promise<void>>());
  const storePrepared = (p: PreparedThrow) => {
    const pool = preparedPool.current;
    pool.delete(p.key);
    pool.set(p.key, p);
    while (pool.size > 6) pool.delete(pool.keys().next().value as string);
  };
  const takePrepared = (key: string) => {
    const p = preparedPool.current.get(key) ?? null;
    preparedPool.current.delete(key);
    return p;
  };
  /** Starts the physics of `input` (in the worker when there is one) unless it is ready or running already. */
  const prepareAhead = (input: SimInput, offThread: boolean): Promise<void> => {
    const key = mod.throwKey(input);
    if (preparedPool.current.has(key)) return Promise.resolve();
    const running = pendingPrep.current.get(key);
    if (running) return running;
    if (!offThread) {
      storePrepared(mod.prepareThrow(input));
      return Promise.resolve();
    }
    const job = mod.prepareOffThread(input).then((p) => {
      pendingPrep.current.delete(key);
      // stored even if the effect that asked has re-run: the throw takes it only when its key matches
      if (p) storePrepared(p);
    });
    pendingPrep.current.set(key, job);
    return job;
  };
  /**
   * The first throw of a turn starts from the same place every time (the dice lie together at the tray's centre),
   * so its only unknown is the direction (alternates with the roll count). Both are prepared one after the other
   * while the dice rest; a turn's first tap then finds its physics ready however quickly it comes.
   */
  const warmHome = () => {
    if (!mod.offThreadPhysics()) return;
    const homes = ([1, -1] as const).map((dir) => throwInput(dir, crypto.getRandomValues(new Uint32Array(1))[0], false, { all: true, from: new Map() }));
    if (homes.some((h) => !h)) return;
    void prepareAhead(homes[0]!, true).then(() => prepareAhead(homes[1]!, true));
  };
  const lastHeldKey = useRef("");
  /** Diagnostics: the preparation of the next throw is waiting for its turn (timer) — not started yet. */
  const prepScheduled = useRef(false);
  const heldKey = state.dice.map((d) => (d.held ? 1 : 0)).join("");
  // While the dice are at rest, run the physics of the next throw ahead of time; the roll then only
  // applies the values the engine/server decided (no simulation delay between the tap and the throw).
  // A1.1: in a Web Worker as soon as the dice stop (fading particles no longer postpone it); the old
  // idle-time main-thread path remains for browsers without workers.
  useEffect(() => {
    prepScheduled.current = false;
    if (!dims || flying.size || state.rolls >= 3 || state.dice.every((d) => d.held) || hand) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const offThread = mod.offThreadPhysics();
    const run = () => {
      // Only motion of the dice that will be thrown (or a score effect) changes the starting poses; particles do not,
      // and neither does a die that was just held on its way to the shelf.
      const thrown = stateRef.current.dice.filter((d) => !d.held).map((d) => d.id);
      if (isDiceBusy() || (table.current?.movingFor(thrown) ?? false) || (!offThread && (table.current?.animating ?? false))) {
        idle = 0;
        timer = window.setTimeout(schedule, offThread ? 60 : 400);
        return;
      }
      prepScheduled.current = false;
      const input = throwInput((rollEvent + 1) % 2 ? 1 : -1, crypto.getRandomValues(new Uint32Array(1))[0]);
      if (!input || !input.dice.length) return;
      void prepareAhead(input, offThread).then(warmHome);
    };
    let idle = 0;
    // Off-thread: right away (40 ms). Main thread: idle time, at most ~250 ms later.
    const schedule = () => {
      if (!offThread && w.requestIdleCallback) idle = w.requestIdleCallback(run, { timeout: 250 });
      else run();
    };
    const sliding = table.current?.moving ?? false;
    let timer = window.setTimeout(schedule, !offThread && (sliding || heldKey !== lastHeldKey.current) ? MOVE_MS + 60 : 40);
    lastHeldKey.current = heldKey;
    prepScheduled.current = true;
    return () => {
      window.clearTimeout(timer);
      if (idle) w.cancelIdleCallback?.(idle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dims, flying.size, state.rolls, heldKey, rollEvent, holdOrder.join(), !!hand]);

  // Throw: only the dice that are not held, starting from where they lie (or from the tray edge).
  useLayoutEffect(() => {
    if (rollEvent === handledRoll.current) return;
    handledRoll.current = rollEvent;
    const t = table.current;
    if (!t || !dims || state.rolls === 0) return;
    // A score celebration still on the table ends before the new throw (it must not clear these dice).
    activeFx.current?.abort();
    throwGen.current++;
    // DICE-RECOVERY: an earlier throw that never got a frame (hidden tab: no animation frames while
    // later results kept arriving) lands now, so every die has a resting pose before this throw.
    if (unlanded.current) {
      const prev = unlanded.current;
      unlanded.current = null;
      prev.finish();
      // dice held since that throw go straight to their shelf slots (their slide was never drawn)
      for (const d of state.dice) {
        const rest = tray.current.get(d.id);
        if (!d.held || !rest) continue;
        parked.current.set(d.id, rest);
        tray.current.delete(d.id);
      }
      t.setPoses(poses());
    }
    const moving = state.dice.filter((d) => !d.held);
    prevHeld.current = new Map(state.dice.map((d) => [d.id, d.held]));
    if (!moving.length) return;
    const thrownByHand = !!launchRef.current;
    const direction = takeThrowDirection(rollEvent);
    const input = throwInput(direction, (Math.imul(rollEvent, 2654435761) ^ crypto.getRandomValues(new Uint32Array(1))[0]) >>> 0, thrownByHand);
    launchRef.current = null;
    if (!input) return;
    const targets = Object.fromEntries(moving.map((d) => [d.id, d.value]));
    for (const d of moving) tray.current.delete(d.id);
    setFlying(new Set(moving.map((d) => d.id)));
    const surface = surfaceAt(root.current);
    const admitHit = createThrowHitGate();
    type Run = { cancel: () => void; land: () => void; lookahead: number; done: () => void; width: number; height: number };
    let run: Run | null = null;
    /** Simulates and plays one throw. `again`: the same throw simulated anew for a tray that changed size (no second throw sound). */
    const begin = (input: NonNullable<ReturnType<typeof throwInput>>, again: boolean): Run => {
      const effectStart = performance.now();
      // Physics prepared while the dice were at rest is reused when nothing relevant changed since.
      const inputKey = mod.throwKey(input);
      const ready = takePrepared(inputKey);
      // diagnostics: was the prepared physics usable, still being computed, or for other poses?
      const prep = ready ? "hit" : pendingPrep.current.has(inputKey) ? "pending" : preparedPool.current.size ? "stale" : "none";
      // not prepared in time: simulate now with at most one extra motion-quality run (DICE-PHYSICS-2)
      const result = mod.simulateThrow({ ...input, qualityTries: 1 }, ready);
      // ENGINE-NEXT-2A: the dice come to rest where this throw ends, so the next throw of the same dice is prepared
      // now, in the worker, while this one flies (shortly after its start, so its first frames are not disturbed).
      let lookahead = 0;
      if (mod.offThreadPhysics()) {
        const last = (result.frameCount - 1) * 7;
        const ends = new Map<number, Pose>(result.tracks.map((tr) => [tr.id, { x: tr.frames[last], y: 0.5, z: tr.frames[last + 2], quat: [tr.frames[last + 3], tr.frames[last + 4], tr.frames[last + 5], tr.frames[last + 6]] }]));
        lookahead = window.setTimeout(() => {
          const next = throwInput((rollEvent + 1) % 2 ? 1 : -1, crypto.getRandomValues(new Uint32Array(1))[0], false, { from: ends });
          if (next && next.dice.length) void prepareAhead(next, true);
        }, LOOKAHEAD_MS);
      }
      const rate = mod.playRate();
      const done = beginDiceMotion(((result.frameCount / result.fps) * 1000) / rate / (rateAt ? 0.35 : 1) + 2000);
      if (!again) {
        sound("throw", { material });
        // Theme layer (Lv.3): the effect wakes up with the throw; the physical sound above stays in front.
        const rollAccent = colors?.fxLevel === 3 && !reducedEffects ? mod.landSoundOf(colors.fx) : null;
        if (rollAccent && fxBudget() > 0) sound("diceFxRoll", { land: rollAccent, delay: 0.03, intensity: 0.8 });
      }
      let firstFrameAt = 0;
      const cancel = t.play(result, {
        rate,
        rateAt,
        onFrame: () => {
          if (!firstFrameAt) firstFrameAt = performance.now();
        },
        onRoll: (level) => sound("roll", { material, surface, intensity: level, pan: 0 }),
        onImpact: ({ strength, kind, x }) => {
          // Sound follows the rendered collision: louder and heavier for harder hits, dice knock drier.
          if (!admitHit(performance.now(), strength)) return;
          // a hand throw spans soft drops to hard throws: its loudness follows the real strength over a wider range
          const intensity = (thrownByHand ? Math.min(1, 0.06 + strength / 34) : Math.min(1, 0.1 + strength / 9)) * (kind === "wall" ? 0.65 : 1);
          sound(kind === "die" ? "clack" : "impact", { material, surface: kind === "floor" ? surface : undefined, intensity, pan: (x - 0.5) * 1.2 });
        },
        onDone: () => land(),
      });
      /** The throw comes to rest: final poses into the tray (also used to land it at once). */
      const land = () => {
        if (throwRef.current !== current) return;
        throwRef.current = null;
        {
          const last = (result.frameCount - 1) * 7;
          const pending: (() => void)[] = [];
          for (const tr of result.tracks) {
            const f = tr.frames;
            const pose: Pose = { x: f[last], y: 0.5, z: f[last + 2], quat: [f[last + 3], f[last + 4], f[last + 5], f[last + 6]] };
            // The screen may have changed size while the throw was in flight (address bar, keyboard): the throw
            // was simulated for the old tray, so a die can come to rest past the new tray's edge.
            const d = dimsRef.current;
            // The physics keeps a die's centre at least half an edge (0.5) from a wall, and a turned die can rest
            // anywhere from 0.5 to 0.71 away: that is a valid rest, not a reason to slide it (it hopped after stopping).
            const outside = !!d && !insideTray(pose, d);
            if (f[last + 1] > 0.62 || outside) {
              // Rare: a die came to rest on another one (or past the tray's edge). Slide it to free floor
              // inside the tray (top face unchanged).
              const spot = freeSpot(pose.x, pose.z, tr.id);
              const to = { ...pose, ...spot };
              tray.current.set(tr.id, to);
              pending.push(() => t.moveTo(tr.id, to, MOVE_MS)); // slides from where it is drawn now
            } else tray.current.set(tr.id, pose);
          }
          pending.forEach((go) => go());
          sound("settle", { material, surface, intensity: 0.35 });
          const land = colors?.fxLevel === 3 && !reducedEffects ? mod.landSoundOf(colors.fx) : null;
          if (land && fxBudget() > 0) sound("diceFx", { land, delay: 0.04 });
          setFlying(new Set());
          refresh();
          done();
          const times = [...t.frameTimes].slice(1).sort((a, b) => a - b);
          record({
            mode: "3d",
            token: rollEvent,
            targets,
            finals: Object.fromEntries(result.tracks.map((tr) => [tr.id, mod.finalValue(tr, result.frameCount)])),
            frames: result.frameCount,
            simMs: result.stats.simMs,
            startedAfterMs: firstFrameAt - effectStart,
            effectStartAt: effectStart,
            firstFrameAt,
            attempts: result.attempts,
            corrected: result.corrected,
            prepared: !!ready,
            prep,
            pixelRatio: t.pixelRatio,
            ok: result.ok,
            frameMs: times.length ? { avg: times.reduce((a, b) => a + b, 0) / times.length, p95: times[Math.floor(times.length * 0.95)] ?? 0, max: times.at(-1) ?? 0 } : undefined,
            endedAt: performance.now(),
          });
        }
      };
      return { cancel, land, lookahead, done, width: input.width, height: input.height };
    };
    const current = {
      finish: () => {
        run?.cancel();
        run?.land();
        // drawn at once where the throw would have come to rest (top faces = the thrown values)
        t.setPoses(new Map([...state.dice.filter((d) => d.held).map((d) => [d.id, t.pose(d.id)] as const), ...tray.current.entries()].filter((e): e is [number, Pose] => !!e[1])));
      },
      // The tray changed size while this throw was in flight (see the layout effect): simulate the rest of it again for the new tray,
      // starting from where each die is drawn now (a die past the new edge glides in over the first frames of the toss, it does not jump). Hand throws keep their own launch and are not re-planned.
      reflow: () => {
        const d = dimsRef.current;
        if (!run || !d || thrownByHand) return;
        if (Math.abs(d.W - run.width) < 0.02 && Math.abs(d.trayH - run.height) < 0.02) return;
        const from = new Map<number, Pose>();
        for (const die of moving) {
          const p = t.pose(die.id);
          if (p) from.set(die.id, p);
        }
        const next = throwInput(direction, crypto.getRandomValues(new Uint32Array(1))[0], false, { from });
        if (!next) return;
        // each die keeps the height it is at now: its toss blends from there (the throw does not start from the floor again)
        for (const [id, p] of from) if (next.starts[id]) (next.starts[id] as { y?: number }).y = p.y;
        run.cancel();
        window.clearTimeout(run.lookahead);
        run.done();
        run = begin(next, true);
      },
    };
    run = begin(input, false);
    throwRef.current = current;
    return () => {
      // still in flight when the next roll arrives: the next throw lands it first (see above)
      if (throwRef.current === current) unlanded.current = current;
      run?.cancel();
      window.clearTimeout(run?.lookahead);
      run?.done();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollEvent]);


  // GACHA-FUN-2: the hand. The dice wait in a pile, follow the pointer while grabbed and fly from the release.
  const handState = useRef<{ pos: Map<number, { x: number; y: number; z: number }>; quat: Map<number, Pose["quat"]>; pointer: { x: number; z: number } | null; frozen: boolean } | null>(null);
  const handRef = useRef(hand);
  handRef.current = hand;
  const handOn = !!hand;
  useEffect(() => {
    const t = table.current,
      d = dims;
    if (!handOn || !t || !d) return;
    const ids = stateRef.current.dice.filter((x) => !x.held).map((x) => x.id);
    const rest = handClusterTargets(ids.length, d.W, d.trayH, null);
    const st = { pos: new Map<number, { x: number; y: number; z: number }>(), quat: new Map<number, Pose["quat"]>(), pointer: null as { x: number; z: number } | null, frozen: false };
    const rand = () => {
      const u = Math.random(), v = Math.random() * 2 * Math.PI, w = Math.random() * 2 * Math.PI;
      return [Math.sqrt(1 - u) * Math.sin(v), Math.sqrt(1 - u) * Math.cos(v), Math.sqrt(u) * Math.sin(w), Math.sqrt(u) * Math.cos(w)] as Pose["quat"];
    };
    ids.forEach((id, i) => {
      const p = t.pose(id);
      st.pos.set(id, p ? { x: p.x, y: p.y, z: p.z } : { ...rest[i] });
      st.quat.set(id, p?.quat ?? rand());
      tray.current.delete(id);
    });
    handState.current = st;
    handLive.current = true;
    // The pile is drawn at once (it used to appear only after the first move: a fresh table showed no dice to grab).
    t.setPoses(new Map(ids.map((id) => [id, { ...st.pos.get(id)!, quat: st.quat.get(id)! } as Pose])));
    const base = new Map(st.quat);
    let last = performance.now(),
      raf = 0,
      spin = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (st.frozen) return;
      const goals = handClusterTargets(ids.length, d.W, d.trayH, st.pointer);
      const a = 1 - Math.exp(-(st.pointer ? 24 : 9) * dt);
      let moved = false;
      ids.forEach((id, i) => {
        const p = st.pos.get(id)!,
          g = goals[i];
        const dx = (g.x - p.x) * a,
          dy = (g.y - p.y) * a,
          dz = (g.z - p.z) * a;
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 2e-4) moved = true;
        p.x += dx;
        p.y += dy;
        p.z += dz;
      });
      // carried dice turn slowly in the hand (the faces in hand mean nothing: the throw relabels them)
      if (st.pointer) {
        spin += dt * 2.2;
        moved = true;
      }
      if (!moved) return;
      const map = new Map<number, Pose>();
      ids.forEach((id, i) => {
        const p = st.pos.get(id)!,
          b = base.get(id)!;
        const yaw = spin + i,
          sy = Math.sin(yaw / 2),
          cy = Math.cos(yaw / 2);
        // yaw about the vertical axis, then the die's own base turn
        const q: Pose["quat"] = [cy * b[0] + sy * b[2], cy * b[1] + sy * b[3], cy * b[2] - sy * b[0], cy * b[3] - sy * b[1]];
        st.quat.set(id, q);
        map.set(id, { x: p.x, y: p.y, z: p.z, quat: q });
      });
      t.setPoses(map);
    };
    raf = requestAnimationFrame(tick);
    const cancelGrab = () => {
      handPointer.current = null;
      st.pointer = null;
    };
    const onHide = () => { if (document.hidden) cancelGrab(); };
    window.addEventListener("blur", cancelGrab);
    document.addEventListener("visibilitychange", onHide);
    // Wake the physics worker now (module load + first run), so the release itself does not pay for it.
    if (mod.offThreadPhysics()) {
      const warm = handClusterTargets(ids.length, d.W, d.trayH, null);
      const launch = Object.fromEntries(ids.map((id, i) => [id, { x: warm[i].x, y: 1, z: warm[i].z, vx: 0, vy: 1, vz: -3 }]));
      void mod.prepareOffThread({ width: d.W, height: d.trayH, direction: 1, seed: 1, landing: "free", maxAttempts: 1, launch, dice: ids.map((id, i) => ({ id, value: 1, held: false, x: warm[i].x, z: warm[i].z })) });
    }
    handRef.current?.onReady?.();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("blur", cancelGrab);
      document.removeEventListener("visibilitychange", onHide);
      handLive.current = false;
      handPointer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handOn, dims?.W, dims?.trayH, dims?.size]);
  // GACHA-FUN-3: stage light and the dice that made the hand.
  const stageTone = stage?.tone ?? null;
  const litKey = stage?.lit ? stage.lit.join(",") : "";
  const hasLit = !!stage?.lit && stage.lit.length > 0;
  useEffect(() => {
    table.current?.setTone(stageTone);
    return () => table.current?.setTone(null);
  }, [stageTone?.color, stageTone?.power, !!dims]);
  // board light: the themed board around the table tints the dice's bounce / edge light (follows the board's class)
  useEffect(() => {
    const board = root.current?.closest<HTMLElement>(".board-themed");
    const t = table.current;
    if (!board || !t) { t?.setBoardLight(null); return; }
    const apply = () => t.setBoardLight(boardLightOf(board.className));
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(board, { attributes: true, attributeFilter: ["class"] });
    return () => { mo.disconnect(); t.setBoardLight(null); };
  }, [!!dims]);
  const [rings, setRings] = useState<{ id: number; x: number; y: number }[]>([]);
  useEffect(() => {
    const t = table.current,
      d = dims;
    if (!t || !d || !hasLit) {
      t?.setDimmed(null);
      setRings([]);
      return;
    }
    const lit = new Set(stage!.lit);
    const ids = stateRef.current.dice.map((x) => x.id);
    t.setDimmed(ids.filter((id) => !lit.has(id)));
    // where the dice rest now (the tray may still be sliding the last pixels: read the poses a frame later)
    const raf = requestAnimationFrame(() => {
      setRings(ids.filter((id) => lit.has(id)).flatMap((id) => { const p = t.pose(id); return p ? [{ id, x: p.x * d.size, y: p.z * d.size }] : []; }));
    });
    return () => {
      cancelAnimationFrame(raf);
      t.setDimmed(null);
      setRings([]);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [litKey, hasLit, dims?.size, dims?.W]);
  const toTray = (e: { clientX: number; clientY: number }) => {
    const box = root.current?.getBoundingClientRect(),
      d = dimsRef.current;
    return box && d ? { x: (e.clientX - box.left) / d.size, z: (e.clientY - box.top) / d.size } : null;
  };
  const grabDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = handState.current,
      at = toTray(e);
    if (!st || !at || st.frozen || handPointer.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the gesture still works while the pointer stays on the table */ }
    handPointer.current = { id: e.pointerId, hist: [{ t: performance.now(), ...at }] };
    st.pointer = at;
    sound("hold");
  };
  const grabMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = handState.current,
      hp = handPointer.current,
      at = toTray(e);
    if (!st || !hp || hp.id !== e.pointerId || !at) return;
    // coalesced samples keep a fast flick measurable on 60 Hz screens
    hp.hist.push({ t: performance.now(), ...at });
    if (hp.hist.length > 16) hp.hist.shift();
    st.pointer = at;
  };
  const grabCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = handState.current;
    if (handPointer.current?.id !== e.pointerId) return;
    handPointer.current = null;
    if (st) st.pointer = null;
  };
  const grabUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = handState.current,
      hp = handPointer.current,
      d = dimsRef.current;
    if (!st || !hp || hp.id !== e.pointerId || !d || st.frozen) return;
    const at = toTray(e);
    const now = performance.now();
    if (at) hp.hist.push({ t: now, ...at });
    handPointer.current = null;
    st.frozen = true;
    const dice = [...st.pos].map(([id, p]) => ({ id, ...p }));
    const { launch, direction } = handReleaseLaunch(dice, hp.hist, now, d.W, d.trayH);
    const starts: Record<number, { x: number; z: number; quat: Pose["quat"] }> = {};
    for (const die of dice) starts[die.id] = { x: die.x, z: die.z, quat: st.quat.get(die.id)! };
    launchRef.current = { launch, starts, direction };
    // The physics of this release is prepared off the main thread first, so the throw starts without a stall.
    let fired = false;
    const go = () => {
      if (fired) return;
      fired = true;
      window.clearTimeout(timer);
      handRef.current?.onThrow();
    };
    const timer = window.setTimeout(go, HAND_RELEASE_WAIT_MS);
    const input = throwInput(direction, crypto.getRandomValues(new Uint32Array(1))[0], true);
    if (!input || !input.dice.length) return go();
    if (mod.offThreadPhysics()) void prepareAhead(input, true).then(go);
    else {
      void prepareAhead(input, false);
      go();
    }
  };

  // Hold / release: the die travels between the tray and its shelf slot (yaw only, top face kept).
  useEffect(() => {
    const t = table.current;
    if (!t || !dims || state.rolls === 0 || flying.size) return;
    const cancels: (() => void)[] = [];
    for (const d of state.dice) {
      const was = prevHeld.current.get(d.id) ?? false;
      if (was === d.held) continue;
      const current = t.pose(d.id);
      if (d.held) {
        const from = tray.current.get(d.id) ?? parked.current.get(d.id) ?? current;
        if (from) parked.current.set(d.id, from);
        tray.current.delete(d.id);
        const to = holdPose(d.id, from?.quat);
        cancels.push(t.moveTo(d.id, to, MOVE_MS));
        sound("hold");
        emitFx({ type: "hold" });
      } else {
        const back = parked.current.get(d.id);
        const spot = freeSpot(back?.x ?? dims.W / 2, back?.z ?? dims.trayH / 2, d.id);
        const to: Pose = { x: spot.x, y: 0.5, z: spot.z, quat: back?.quat ?? holdPose(d.id).quat };
        tray.current.set(d.id, to);
        cancels.push(t.moveTo(d.id, to, MOVE_MS));
        sound("release");
        emitFx({ type: "release" });
      }
    }
    prevHeld.current = new Map(state.dice.map((d) => [d.id, d.held]));
    refresh();
    // A newer slide for the same die replaces the older one (see DiceTable.moveTo); nothing to cancel here.
    void cancels;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.dice.map((d) => (d.held ? 1 : 0)).join(""), flying.size]);

  // A change in the selection order (a die released, Alt + arrow, an online update) slides the
  // remaining held dice to their new shelf slots.
  useEffect(() => {
    const key = holdOrder.join();
    if (key === prevOrder.current) return;
    prevOrder.current = key;
    const t = table.current;
    if (!t || state.rolls === 0) return;
    const cancels: (() => void)[] = [];
    for (const d of state.dice) {
      if (!d.held) continue;
      const from = t.pose(d.id);
      if (from) cancels.push(t.moveTo(d.id, holdPose(d.id, from.quat), MOVE_MS));
    }
    refresh();
    void cancels;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holdOrder.join()]);

  // Test / diagnostics hook: what is actually drawn right now.
  useEffect(() => {
    const w = window as DebugWindow;
    w.__yachtlabDice ??= { last: { mode: "none", token: 0, targets: {} }, history: [] };
    w.__yachtlabDice.renderNow = () => table.current?.renderNow();
    w.__yachtlabDice.prep = () => ({ ready: preparedPool.current.size, pending: pendingPrep.current.size, scheduled: prepScheduled.current });
    w.__yachtlabDice.bounds = () => (dimsRef.current ? { W: dimsRef.current.W, trayH: dimsRef.current.trayH } : null);
    w.__yachtlabDice.table = () =>
      stateRef.current.dice.map((d) => {
        const p = table.current?.pose(d.id);
        // flying: part of the throw being drawn (its top face is not the result until it lands)
        return p ? { id: d.id, value: d.value, held: d.held, x: p.x, y: p.y, z: p.z, top: mod.topFace(p.quat).value, zone: p.z > (dims?.trayH ?? 0) ? "hold" : "tray", flying: flyingNow.current.has(d.id) } : { id: d.id, value: d.value, held: d.held, hidden: true };
      });
  });

  const visible = state.rolls > 0 && dims;
  const targets = visible
    ? state.dice.flatMap((d) => {
        const p = d.held ? holdPose(d.id) : tray.current.get(d.id);
        return p ? [{ id: d.id, d, cx: p.x * dims.size, cy: p.z * dims.size }] : [];
      })
    : [];
  const targetSpots = new Map(dims ? hitLayout(targets.map((t) => ({ x: t.cx / dims.size, z: t.cy / dims.size })), dims.size, hitSize(dims.size), dims.w, dims.h).map((spot, i) => [targets[i].id, spot]) : []);
  const busy = flying.size > 0;
  /** The die whose centre is nearest to a point (px within the table), if within reach. */
  const nearest = (clientX: number, clientY: number, reach: number) => {
    if (!root.current || !dims) return null;
    const box = root.current.getBoundingClientRect();
    const px = clientX - box.left,
      py = clientY - box.top;
    let best: number | null = null,
      dist = reach;
    for (const t of targets) {
      // Use where the die is drawn right now (it may still be sliding), not only where it is headed.
      const live = table.current?.pose(t.id);
      const cx = live ? live.x * dims.size : t.cx,
        cy = live ? live.z * dims.size : t.cy;
      const dd = Math.hypot(cx - px, cy - py);
      if (dd < dist) {
        dist = dd;
        best = t.id;
      }
    }
    return best;
  };
  /** Pick the die whose centre is nearest to the pointer, so overlapping dice stay selectable. */
  const pick = (event: MouseEvent<HTMLButtonElement>, id: number) => {
    event.stopPropagation();
    if (!interactive || busy) return;
    if (focusDie !== undefined && id !== focusDie) return;
    if (focusDie !== undefined || event.detail === 0 || !dims) return onToggle?.(id); // keyboard activation
    onToggle?.(nearest(event.clientX, event.clientY, Infinity) ?? id);
  };
  /** Taps in the small gaps around a die still reach it. */
  const pickGap = (event: MouseEvent<HTMLDivElement>) => {
    if (!interactive || busy || !dims) return;
    const id = nearest(event.clientX, event.clientY, dims.size * 0.75);
    if (id !== null && (focusDie === undefined || id === focusDie)) onToggle?.(id);
  };
  const keys = (event: KeyboardEvent<HTMLButtonElement>, id: number) => {
    if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    event.preventDefault();
    const step = event.key === "ArrowLeft" ? -1 : 1;
    // A held die moves along the shelf; a die in the tray changes the row order (2.5D view, keyboard users).
    if (holdRef.current.includes(id)) return onShiftHold?.(id, step);
    const index = state.order.indexOf(id),
      target = index + (event.key === "ArrowLeft" ? -1 : 1);
    if (target >= 0 && target < 5) onOrder?.(arrayMove(state.order, index, target));
  };
  return (
    <div ref={root} className="physical-dice" data-ready={!!dims} data-hold-order={holdOrder.join(",")} onClick={pickGap}>
      <div className="dice-tray-area" style={dims ? { height: dims.trayH * dims.size } : undefined} />
      <div className="dice-hold-area" style={dims ? { height: HOLD * dims.size } : undefined} aria-hidden="true">
        {dims &&
          [0, 1, 2, 3, 4].map((i) => {
            const s = slotAt(i);
            return <span key={i} className="hold-slot" style={{ left: s.x * dims.size - dims.size / 2, top: (s.z - dims.trayH) * dims.size - dims.size / 2, width: dims.size, height: dims.size }} />;
          })}
      </div>
      <div className="dice-table-stage" />
      {dims && rings.length > 0 && <div className="dice-rings" aria-hidden="true">{rings.map((r) => <span key={r.id} className="dice-ring" style={{ left: r.x, top: r.y, width: dims.size * 1.22, height: dims.size * 1.22 }} />)}</div>}
      {hand && dims && (
        <div className="dice-hand-layer" role="application" aria-label={hand.label} data-grab={handPointer.current ? "1" : undefined} style={{ height: dims.trayH * dims.size }}
          onPointerDown={grabDown} onPointerMove={grabMove} onPointerUp={grabUp} onPointerCancel={grabCancel} onLostPointerCapture={grabCancel} onClick={(e) => e.stopPropagation()} />
      )}
      {dims && !hand &&
        state.order.map((id) => {
          const d = state.dice.find((x) => x.id === id)!;
          const t = targets.find((x) => x.id === id);
          const moving = flying.has(id);
          return (
            <Tooltip key={id} text={stage ? null : tr("클릭: 고정/해제 (고정한 순서대로 아래 칸에 놓여요)")}>
            <button
              ref={(el) => {
                if (el) hitEls.current.set(id, el);
                else hitEls.current.delete(id);
              }}
              type="button"
              className={`die-button die-hit ${d.held ? "held" : ""} ${moving ? "dice-animating" : ""}`}
              data-die-id={id}
              data-key={id + 1}
              data-zone={d.held ? "hold" : "tray"}
              style={t ? { transform: `translate3d(${targetSpots.get(id)!.x}px, ${targetSpots.get(id)!.y}px, 0)`, width: hitSize(dims.size), height: hitSize(dims.size) } : { display: "none" }}
              disabled={!interactive || busy || !state.rolls || (focusDie !== undefined && id !== focusDie)}
              aria-pressed={d.held}
              aria-label={tr("주사위 {p0}, {value}, {p2}", { p0: id + 1, value: d.value, p2: d.held ? tr("고정됨") : tr("고정 안 됨") })}
              onClick={(e) => pick(e, id)}
              onKeyDown={(e) => keys(e, id)}
            />
            </Tooltip>
          );
        })}
    </div>
  );
}
