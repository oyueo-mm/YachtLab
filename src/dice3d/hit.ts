/**
 * The invisible tap target of a die is never smaller than `DIE_HIT_MIN` px. A die that rests against a wall has its centre only
 * half a die edge from it — on the smallest trays (die 22 px) that is less than half the target, so the table's `overflow: hidden`
 * cut the target to 24×23. The target is moved in until it lies wholly inside the table (the drawn die does not move).
 */
export const DIE_HIT_MIN = 24;

export const hitSize = (dieSize: number) => Math.max(dieSize, DIE_HIT_MIN);

/** Left (or top) offset of a target centred on `center` along an axis of length `extent`, kept wholly inside [0, extent]. */
export function hitOffset(center: number, hit: number, extent: number): number {
  return Math.min(Math.max(center - hit / 2, 0), Math.max(0, extent - hit));
}
