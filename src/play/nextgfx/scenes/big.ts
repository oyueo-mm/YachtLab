import type { Big } from "../input";

/**
 * The big moments (straight, full house, small straight, upper bonus, yacht, win) as a decaying pulse every scene can read (ENGINE-NEXT-3).
 * `kind` picks the shape the theme gives it; `age` is seconds since it started; `k` runs 1 → 0 over `life` seconds.
 */
export const BIG_KIND: Record<Big, number> = { small: 1, straight: 2, bonus: 3, full: 4, yacht: 5, win: 6 };
export class BigPulse {
  kind = 0;
  age = 99;
  private life = 3.2;
  push(bigs: readonly Big[]) {
    for (const b of bigs) {
      // a lighter moment never cuts a heavier one that is still playing
      const k = BIG_KIND[b];
      if (this.age < this.life * 0.5 && k < this.kind) continue;
      this.kind = k;
      this.age = 0;
      this.life = b === "yacht" || b === "win" ? 4 : b === "small" ? 2 : 3;
    }
  }
  step(dt: number) { if (this.age < 99) this.age = Math.min(99, this.age + dt); }
  get k() { return this.kind ? Math.max(0, 1 - this.age / this.life) : 0; }
  get active() { return this.kind > 0 && this.age < this.life; }
}
