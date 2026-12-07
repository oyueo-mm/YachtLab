import { renderFrame, type Pose } from "./engine";
import { fxFor } from "./fx";
import { DUR, STILL_T, TL, sample, type Level } from "./timelines";

/** The emotes drawn in the original C style (ids and levels of the catalogue are unchanged). */
export const DIE_C_IDS = ["pensive", "hope_hands", "banzai", "sigh_puff", "teary", "tongue_out", "jaw_drop", "cold_sweat", "head_pop", "magma_die", "ghost_die", "yacht_row", "reversal_bolt", "champion_crown"] as const;
export type DieCId = (typeof DIE_C_IDS)[number];
/** DIE-DESIGN-3: the 12 new Die emotes of series 2 (same engine, same Lv.1~3 rule). */
export const DIE_C_SERIES2_IDS = ["burst_laugh", "wail", "protest", "blank", "side_eye", "smug_grin", "doze_off", "peek_out", "flip_back", "crash_flat", "dice_frenzy", "luck_burst"] as const;
import { DIE_C_SERIES3_IDS } from "./series3-ids";
export { DIE_C_SERIES3_IDS };
export const isDieC = (slug: string): boolean => (DIE_C_IDS as readonly string[]).includes(slug) || (DIE_C_SERIES2_IDS as readonly string[]).includes(slug) || (DIE_C_SERIES3_IDS as readonly string[]).includes(slug);

/** The default style is "mixed 12 fps": stepped frames, the outline wobbles every frame, fast moves smear and squash. */
export const FPS = 12;
export const popScale = (t: number) => { const u = Math.min(1, t / 0.18); if (u >= 1) return 1; const c1 = 1.9, c3 = c1 + 1; return 0.5 + 0.5 * (1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2)); };
export const durationOf = (slug: string, lvl: Level) => DUR[slug]?.[lvl] ?? 0;
export const levelOf = (n: number): Level => (n >= 3 ? 3 : n >= 2 ? 2 : 1);
export const hasTimeline = (slug: string) => !!TL[slug];

/** Face-centred crop for small sizes (quick bar, shop thumbnail): same drawing, tighter frame. */
export const FULL_VB = "2 -2 96 98";
export const COMPACT_VB = "12 6 76 76";
const LOW = new Set(["pensive", "sigh_puff", "teary", "ghost_die", "cold_sweat", "blank", "crash_flat", "doze_off", "cry", "sleepy"]);
/** Poses with raised arms or a tall body keep (almost) the whole frame so nothing is cut off. */
const TALL = new Set(["banzai", "yacht_row", "champion_crown", "jaw_drop", "reversal_bolt", "head_pop", "hope_hands", "luck_burst", "flip_back", "dice_frenzy", "burst_laugh", "wail", "protest", "party", "yay", "think", "wow", "gasp", "rage", "confident", "thumbs_up", "laugh", "fired_up", "cool", "clap"]);
export const viewBoxFor = (slug: string, compact: boolean) => (!compact ? FULL_VB : LOW.has(slug) ? "8 16 84 84" : TALL.has(slug) ? "6 -2 88 92" : COMPACT_VB);

/** One stepped frame of the animation. `e` = seconds since the start. Returns the inner SVG markup. */
export function frameInner(slug: string, lvl: Level, e: number, uid: number, opts: { still?: boolean } = {}): string {
  const dur = DUR[slug][lvl];
  const tt = opts.still ? Math.min(STILL_T[slug] ?? 0.5, dur) : Math.min(e, dur);
  const tq = Math.floor(tt * FPS) / FPS;
  const boil = opts.still ? 0 : (Math.floor(e * FPS) % 3) + 1;
  const pose: Pose = sample(slug, lvl, lvl === 1 && !opts.still ? tq : lvl === 1 ? dur : tq);
  let vel: [number, number] = [0, 0], trail: Pose[] | null = null;
  if (!opts.still) {
    const a = sample(slug, lvl, tq - 0.03).body, b = sample(slug, lvl, tq + 0.03).body;
    vel = [(b.x - a.x) / 0.06, (b.y - a.y) / 0.06];
    trail = [sample(slug, lvl, tq - 1 / FPS), sample(slug, lvl, tq - 2 / FPS)];
  }
  const fx = fxFor(slug, lvl);
  return renderFrame({ S: pose, t: lvl === 1 && opts.still ? dur : tq, lvl, uid, boil, ss: !opts.still, smear: !opts.still, vel, trail, gs: !opts.still && tq < 0.18 ? popScale(tq) : 1, fx: fx.front, behind: fx.behind });
}
export function frameSvg(slug: string, lvl: Level, e: number, uid: number, o: { compact?: boolean; still?: boolean } = {}): string {
  return `<svg viewBox="${viewBoxFor(slug, !!o.compact)}" width="100%" height="100%" overflow="visible" aria-hidden="true" focusable="false">${frameInner(slug, lvl, e, uid, { still: o.still })}</svg>`;
}
/** Frame index changes only at 12 fps; the player re-renders only then. */
export const frameIndex = (e: number) => Math.floor(e * FPS);
