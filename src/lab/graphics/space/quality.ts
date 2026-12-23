import type { QualityName } from "../../../play/nextgfx/core";

/** How much of the space is drawn. The floor, the dice and their shadows always run at full rate and resolution; only the world behind them steps down.
 * The world drifts slowly, so every second frame (30 a second) is enough even at the top. */
export type SpaceStep = { scale: number; samples: number; every: number; bloom: boolean; puffs: number; life: number };
export const STEPS: SpaceStep[] = [
  { scale: 1, samples: 4, every: 2, bloom: true, puffs: 1, life: 1 },
  { scale: 0.85, samples: 4, every: 2, bloom: true, puffs: 1, life: 1 },
  { scale: 0.75, samples: 2, every: 2, bloom: true, puffs: 0.85, life: 0.7 },
  { scale: 0.6, samples: 0, every: 2, bloom: true, puffs: 0.7, life: 0.5 },
  { scale: 0.5, samples: 0, every: 3, bloom: false, puffs: 0.5, life: 0.35 },
];
/** Best step a quality setting may use (the player's 효과 품질 is a ceiling, the governor only goes below it). */
export const CEILING: Record<QualityName, number> = { high: 0, mid: 2, low: 4 };

const WINDOW = 45;
/**
 * Picks the step from the page's own frame intervals. Steps down after one slow window (median over 20 ms, or a tenth of the frames over 34 ms), steps up
 * only after eight calm windows, and gives a step up once more at most: a phone that warms up settles on the lower step instead of hunting.
 */
export class Governor {
  step: number;
  private dts: number[] = [];
  private calm = 0;
  private ups = 0;
  private skip = 20;
  constructor(private ceiling: number, private auto = true) { this.step = ceiling; }
  setCeiling(c: number) { this.ceiling = c; this.step = c; this.reset(); this.ups = 0; }
  private reset() { this.dts = []; this.calm = 0; this.skip = 20; }
  /** Feeds one frame interval (ms); returns true when the step changed. */
  push(ms: number): boolean {
    if (!this.auto || ms > 400) return false; // a hidden tab or a breakpoint is not a slow frame
    if (this.skip > 0) { this.skip--; return false; }
    this.dts.push(ms);
    if (this.dts.length < WINDOW) return false;
    const s = [...this.dts].sort((a, b) => a - b), mid = s[WINDOW >> 1], slow = s.filter((v) => v > 34).length;
    this.dts = [];
    if ((mid > 20 || slow > WINDOW / 10) && this.step < STEPS.length - 1) {
      this.step += mid > 40 && this.step < STEPS.length - 2 ? 2 : 1;
      this.reset();
      return true;
    }
    if (mid < 18 && slow === 0 && this.step > this.ceiling && this.ups < 2) {
      if (++this.calm >= 8) { this.step--; this.ups++; this.reset(); return true; }
    } else this.calm = 0;
    return false;
  }
}
